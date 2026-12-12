import os
import re
import time
import math
import shutil
import hashlib
import tempfile
import logging
import requests
import yt_dlp
from typing import Dict, Any, List, Tuple, Optional

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

# Detect headless cloud hosting environments (Render, Railway, Fly, Heroku)
IS_CLOUD = bool(
    os.environ.get("RENDER")
    or os.environ.get("RENDER_SERVICE_ID")
    or os.environ.get("RAILWAY_ENVIRONMENT")
    or os.environ.get("FLY_APP_NAME")
    or os.environ.get("DYNO")
)

# Try static_ffmpeg for portable ffmpeg binary execution
try:
    import static_ffmpeg
    static_ffmpeg.add_paths()
    logger.info("static_ffmpeg loaded successfully")
except Exception as e:
    logger.warning(f"Could not initialize static_ffmpeg: {e}")

DOWNLOADS_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "downloads"))
os.makedirs(DOWNLOADS_DIR, exist_ok=True)

# Global cookie browser setting (can be changed via API)
# Options: None (use cookies.txt if exists), 'chrome', 'firefox', 'edge', 'brave', 'opera', 'chromium', 'vivaldi'
COOKIE_BROWSER = None

# In-memory TTL cache for metadata extraction so repeated lookups are instant
_INFO_CACHE: Dict[Tuple[str, str], Tuple[float, Dict[str, Any]]] = {}
_INFO_CACHE_TTL = 300.0  # 5 minutes
_INFO_CACHE_MAX = 64


def set_cookie_browser(browser: Optional[str]):
    global COOKIE_BROWSER
    if IS_CLOUD and browser:
        raise ValueError(
            "Browser cookie extraction is unavailable on cloud servers. "
            "Use server cookies.txt or provide session cookies."
        )
    COOKIE_BROWSER = browser
    _INFO_CACHE.clear()
    logger.info(f"Cookie browser source set to: {browser}")


def get_cookie_browser():
    if IS_CLOUD:
        return None
    return COOKIE_BROWSER


def _has_server_cookies_file() -> Optional[str]:
    # 1. Render / cloud environment variable YOUTUBE_COOKIES_TXT
    env_cookies = os.environ.get("YOUTUBE_COOKIES_TXT", "").strip()
    if len(env_cookies) > 100:
        env_cookie_path = os.path.join(tempfile.gettempdir(), "mediavault_env_cookies.txt")
        with open(env_cookie_path, "w", encoding="utf-8") as f:
            f.write(env_cookies + "\n")
        return env_cookie_path

    # 2. Render Secret Files (/etc/secrets/cookies.txt) or local backend directory
    backend_dir = os.path.dirname(__file__)
    candidate_files = [
        "/etc/secrets/cookies.txt",
        os.path.join(backend_dir, "cookies.txt"),
        os.path.join(backend_dir, "cookies"),
        os.path.join(backend_dir, "youtube.com_cookies.txt"),
        os.path.join(backend_dir, "www.youtube.com_cookies.txt"),
    ]
    for cf in candidate_files:
        if os.path.exists(cf) and os.path.getsize(cf) > 100:
            return cf
    return None


def fetch_youtube_oembed(url: str) -> Optional[Dict[str, Any]]:
    """Fetch instant video title, creator, and thumbnail via YouTube oEmbed (never requires cookies)."""
    lower = url.lower()
    if "youtube.com" not in lower and "youtu.be" not in lower:
        return None
    try:
        r = requests.get(
            "https://www.youtube.com/oembed",
            params={"url": url, "format": "json"},
            timeout=4,
        )
        if r.status_code == 200:
            d = r.json()
            return {
                "title": d.get("title"),
                "uploader": d.get("author_name"),
                "thumbnail": d.get("thumbnail_url"),
            }
    except Exception:
        pass

    m = re.search(r"(?:v=|youtu\.be/|/shorts/)([A-Za-z0-9_-]{11})", url)
    if m:
        vid = m.group(1)
        return {
            "title": None,
            "uploader": None,
            "thumbnail": f"https://i.ytimg.com/vi/{vid}/hqdefault.jpg",
        }
    return None


def _is_auth_or_bot_error(err_str: str) -> bool:
    err_lower = err_str.lower()
    return (
        "sign in" in err_lower
        or "not a bot" in err_lower
        or ("cookie" in err_lower and ("invalid" in err_lower or "expired" in err_lower or "could not" in err_lower))
    )


def _write_temp_cookies_file(cookies_txt: Optional[str]) -> Optional[str]:
    if not cookies_txt or not cookies_txt.strip():
        return None
    fd, path = tempfile.mkstemp(prefix="mv_cookies_", suffix=".txt")
    with os.fdopen(fd, "w", encoding="utf-8") as f:
        f.write(cookies_txt.strip() + "\n")
    return path


def format_bytes(size: float) -> str:
    if not size or size <= 0:
        return "0 B"
    size_name = ("B", "KB", "MB", "GB", "TB")
    i = int(math.floor(math.log(size, 1024)))
    p = math.pow(1024, i)
    s = round(size / p, 2)
    return f"{s} {size_name[i]}"


def get_yt_dlp_options(quiet=True, cookie_file_override: Optional[str] = None) -> dict:
    opts = {
        'quiet': quiet,
        'no_warnings': quiet,
        'extract_flat': False,
        'skip_download': False,
        'ignoreerrors': False,
        'nocheckcertificate': True,
        'geo_bypass': True,
    }

    if shutil.which("node"):
        opts['js_runtimes'] = {'node': {}}

    proxy_url = os.environ.get("YTDLP_PROXY", "").strip()
    if proxy_url:
        opts['proxy'] = proxy_url

    # Priority 1: Per-request client-supplied cookies.txt
    if cookie_file_override and os.path.exists(cookie_file_override):
        opts['cookiefile'] = cookie_file_override
        logger.info("Using per-request client session cookies")
        return opts

    # Priority 2: Local browser cookies (only when NOT running in headless cloud)
    global COOKIE_BROWSER
    if COOKIE_BROWSER and not IS_CLOUD:
        opts['cookiesfrombrowser'] = (COOKIE_BROWSER,)
        logger.info(f"Using cookies from browser: {COOKIE_BROWSER}")
    else:
        # Priority 3: Server-side cookies.txt
        found_cookies = _has_server_cookies_file()
        if found_cookies:
            opts['cookiefile'] = found_cookies
            logger.info(f"Using cookies from file: {found_cookies}")
        else:
            logger.warning("No cookies configured. YouTube downloads may fail bot detection.")

    return opts


def _estimate_format_bytes(fmt: Dict[str, Any], duration: float) -> int:
    size = fmt.get('filesize') or fmt.get('filesize_approx')
    if size and size > 0:
        return int(size)
    tbr = fmt.get('tbr') or 0
    if tbr > 0 and duration and duration > 0:
        return int((tbr * 1000 / 8) * duration)
    return 0


def _height_to_label(h: int) -> str:
    if h >= 2160:
        return "4K (2160p)"
    if h >= 1440:
        return "1440p"
    if h >= 1080:
        return "1080p"
    if h >= 720:
        return "720p"
    if h >= 480:
        return "480p"
    if h >= 360:
        return "360p"
    return f"{h}p"


def _codec_family(vcodec: Optional[str]) -> str:
    vc = (vcodec or "").lower()
    if vc.startswith("avc") or "h264" in vc:
        return "H.264"
    if vc.startswith("vp9") or vc.startswith("vp09"):
        return "VP9"
    if vc.startswith("av01"):
        return "AV1"
    if vc.startswith("hev") or vc.startswith("hvc"):
        return "HEVC"
    return (vcodec or "Video").split(".")[0].upper()


def _build_video_streams(
    formats: List[Dict[str, Any]],
    duration: float,
    best_audio_bytes: int,
) -> List[Dict[str, Any]]:
    """Build a deduplicated list of selectable (resolution, container, codec) streams."""
    best_by_combo: Dict[Tuple[int, str, str], Dict[str, Any]] = {}

    for f in formats:
        h = f.get("height")
        vcodec = f.get("vcodec")
        ext = (f.get("ext") or "mp4").lower()
        fmt_id = str(f.get("format_id") or "").strip()
        if not fmt_id or not h or not isinstance(h, int) or h < 360:
            continue
        if not vcodec or vcodec == "none":
            continue

        codec = _codec_family(vcodec)
        est_v = _estimate_format_bytes(f, duration)
        combo_key = (h, ext, codec)
        prev = best_by_combo.get(combo_key)
        # Prefer candidate with real filesize/bitrate data
        score = (1 if est_v > 0 else 0, est_v, f.get("tbr") or 0)
        if not prev or score > prev["_score"]:
            needs_audio = f.get("acodec") in (None, "none")
            total_est = (est_v + (best_audio_bytes if needs_audio else 0)) if est_v > 0 else 0
            fps = f.get("fps")
            best_by_combo[combo_key] = {
                "_score": score,
                "key": f"fmt:{fmt_id}:{ext}",
                "format_id": fmt_id,
                "height": h,
                "resolution": _height_to_label(h),
                "ext": ext,
                "codec": codec,
                "fps": int(round(fps)) if isinstance(fps, (int, float)) and fps > 30 else None,
                "size_bytes": total_est,
                "recommended": False,
            }

    codec_rank = {"H.264": 0, "VP9": 1, "HEVC": 2, "AV1": 3}
    ext_rank = {"mp4": 0, "webm": 1}

    streams = list(best_by_combo.values())
    streams.sort(
        key=lambda s: (
            -s["height"],
            ext_rank.get(s["ext"], 9),
            codec_rank.get(s["codec"], 9),
        )
    )

    for s in streams:
        s.pop("_score", None)

    # Highlight the best universally playable H.264 MP4 stream as Recommended
    recommended = next(
        (s for s in streams if s["ext"] == "mp4" and s["codec"] == "H.264"),
        None,
    )
    if not recommended:
        recommended = next(
            (s for s in streams if s["ext"] == "mp4" and s["codec"] != "AV1"),
            streams[0] if streams else None,
        )
    if recommended:
        recommended["recommended"] = True

    return streams


def embed_id3_metadata(filepath: str, title: str, artist: str, thumbnail_url: str = None):
    """Embed ID3v2 tags (Title, Artist, Album, Cover Art) into exported MP3 file using Mutagen + Pillow."""
    if not filepath.endswith('.mp3') or not os.path.exists(filepath):
        return

    try:
        from mutagen.id3 import ID3, TIT2, TPE1, TALB, APIC, ID3NoHeaderError
        from PIL import Image
        import io

        try:
            audio = ID3(filepath)
        except ID3NoHeaderError:
            audio = ID3()

        if title:
            audio.add(TIT2(encoding=3, text=title))
        if artist:
            audio.add(TPE1(encoding=3, text=artist))
            audio.add(TALB(encoding=3, text=f"{artist} Collection"))

        if thumbnail_url:
            try:
                img_res = requests.get(thumbnail_url, timeout=8)
                if img_res.status_code == 200:
                    image = Image.open(io.BytesIO(img_res.content)).convert("RGB")
                    output_bytes = io.BytesIO()
                    image.save(output_bytes, format="JPEG", quality=90)
                    jpeg_data = output_bytes.getvalue()

                    audio.add(APIC(
                        encoding=3,
                        mime='image/jpeg',
                        type=3,  # 3 = Front cover
                        desc=u'Cover',
                        data=jpeg_data
                    ))
            except Exception as img_err:
                logger.warning(f"Could not convert/embed thumbnail for ID3 tagging: {img_err}")

        audio.save(filepath, v2_version=3)
        logger.info(f"ID3 tags embedded successfully: {filepath}")
    except Exception as tag_err:
        logger.warning(f"Failed to embed ID3 tags: {tag_err}")


class MediaExtractionError(ValueError):
    def __init__(self, message: str, preview: Optional[Dict[str, Any]] = None):
        super().__init__(message)
        self.preview = preview


def _extract_info_with_fallback(
    url: str,
    opts: Dict[str, Any],
    download: bool,
    allow_cookieless_fallback: bool,
) -> Tuple[Dict[str, Any], Any]:
    """Run yt-dlp extraction and fall back to cookieless & alternate clients if bot/auth blocked."""
    try:
        ytdl = yt_dlp.YoutubeDL(opts)
        info = ytdl.extract_info(url, download=download)
        return info, ytdl
    except yt_dlp.utils.DownloadError as first_err:
        if not (allow_cookieless_fallback and _is_auth_or_bot_error(str(first_err))):
            raise

        base_cookieless = {
            k: v for k, v in opts.items()
            if k not in ('cookiefile', 'cookiesfrombrowser')
        }
        has_server_cookie = ('cookiefile' in opts) or ('cookiesfrombrowser' in opts)

        if has_server_cookie:
            logger.warning("Server cookie extraction failed bot/auth check; retrying cookieless...")
            try:
                ytdl2 = yt_dlp.YoutubeDL(base_cookieless)
                info2 = ytdl2.extract_info(url, download=download)
                return info2, ytdl2
            except yt_dlp.utils.DownloadError:
                pass

        lower_url = url.lower()
        if 'youtube.com' in lower_url or 'youtu.be' in lower_url:
            logger.warning("Retrying YouTube extraction with alternate clients (android_vr, tv)...")
            alt_opts = dict(base_cookieless)
            yt_args = dict((alt_opts.get('extractor_args') or {}).get('youtube') or {})
            yt_args['player_client'] = ['android_vr', 'tv']
            alt_opts['extractor_args'] = {**(alt_opts.get('extractor_args') or {}), 'youtube': yt_args}
            try:
                ytdl3 = yt_dlp.YoutubeDL(alt_opts)
                info3 = ytdl3.extract_info(url, download=download)
                return info3, ytdl3
            except yt_dlp.utils.DownloadError:
                pass

        raise first_err


def _classify_ytdlp_error(err_str: str) -> str:
    err_lower = err_str.lower()
    if 'could not find' in err_lower and 'cookie' in err_lower:
        return (
            "Browser cookie database could not be found on the server. "
            "Browser profiles only work when running the backend locally — switch Auth to cookies.txt in Settings."
        )
    if 'could not copy' in err_lower and 'cookie' in err_lower:
        return (
            "Cannot read the local browser cookie database while the browser is open. "
            "Close the browser or export cookies.txt via 'Get cookies.txt LOCALLY' and use cookies.txt in Settings."
        )
    if 'this video is unavailable' in err_lower or 'video unavailable' in err_lower:
        return "YouTube reports this video is unavailable, deleted, or restricted."
    if 'private video' in err_lower:
        return "This is a private video. You must provide cookies from an account with access."
    if 'sign in to confirm' in err_lower or 'not a bot' in err_lower or 'sign in' in err_lower:
        if IS_CLOUD:
            return (
                "YouTube blocked this cloud request (bot protection or expired server cookies.txt). "
                "Open Auth Settings to upload/paste your own cookies.txt for this session, or run MediaVault locally."
            )
        return (
            "YouTube requires authentication for this request. "
            "Open Auth Settings to select a browser profile or upload a fresh cookies.txt file."
        )
    if 'not available' in err_lower:
        return "This video is not available in the server region or has been removed."
    if 'ffmpeg' in err_lower:
        return "FFmpeg error during audio/video processing. Try another quality or format."
    return err_str[:300]


def fetch_media_info(url: str, cookies_txt: Optional[str] = None) -> Dict[str, Any]:
    """Fetch video or playlist metadata without downloading, with fast YouTube skip & TTL caching."""
    clean_url = url.strip()
    cookie_sig = (
        f"req:{hashlib.sha256(cookies_txt.encode('utf-8')).hexdigest()[:12]}"
        if cookies_txt and cookies_txt.strip()
        else (get_cookie_browser() or 'file')
    )
    cache_key = (clean_url, cookie_sig)
    now = time.monotonic()

    cached = _INFO_CACHE.get(cache_key)
    if cached and (now - cached[0]) < _INFO_CACHE_TTL:
        logger.info(f"Info cache hit for {clean_url}")
        return cached[1]

    temp_cookie_path = _write_temp_cookies_file(cookies_txt)
    opts = get_yt_dlp_options(quiet=True, cookie_file_override=temp_cookie_path)
    # 'in_playlist' resolves watch?v=...&list=... URLs into full flat playlist entries instead of a 0-track stub
    opts['extract_flat'] = 'in_playlist'
    opts['skip_download'] = True
    opts['socket_timeout'] = 12

    lower_url = clean_url.lower()
    if 'youtube.com' in lower_url or 'youtu.be' in lower_url:
        # Skipping HLS/DASH manifests & translated subs cuts single-video fetch time nearly in half
        opts['extractor_args'] = {'youtube': {'skip': ['hls', 'dash', 'translated_subs']}}

    try:
        info, _ = _extract_info_with_fallback(
            clean_url,
            opts,
            download=False,
            allow_cookieless_fallback=not bool(cookies_txt and cookies_txt.strip()),
        )
        # Follow redirect stub if yt-dlp returned a playlist pointer (_type == 'url')
        if info and info.get('_type') == 'url' and info.get('url'):
            info, _ = _extract_info_with_fallback(
                info['url'],
                opts,
                download=False,
                allow_cookieless_fallback=not bool(cookies_txt and cookies_txt.strip()),
            )
        if not info:
            raise ValueError("Unable to extract info from URL")

        is_playlist = (
            info.get('_type') == 'playlist'
            or 'entries' in info
            or 'playlist' in lower_url
            or 'list=' in lower_url
        )

        if is_playlist:
            entries = []
            raw_entries = list(info.get('entries') or [])
            for idx, entry in enumerate(raw_entries):
                if not entry:
                    continue
                v_id = entry.get('id') or entry.get('url')
                title = entry.get('title') or f"Video #{idx + 1}"
                v_url = (
                    entry.get('webpage_url')
                    or entry.get('url')
                    or (f"https://www.youtube.com/watch?v={v_id}" if v_id else clean_url)
                )

                thumb = entry.get('thumbnail')
                if not thumb and entry.get('thumbnails'):
                    thumb = entry.get('thumbnails')[0].get('url')
                if not thumb and v_id:
                    thumb = f"https://i.ytimg.com/vi/{v_id}/hqdefault.jpg"

                entries.append({
                    "index": idx + 1,
                    "id": v_id,
                    "title": title,
                    "url": v_url,
                    "duration": entry.get('duration', 0),
                    "uploader": entry.get('uploader') or entry.get('channel') or info.get('uploader') or "Unknown Channel",
                    "thumbnail": thumb
                })

            result = {
                "type": "playlist",
                "title": info.get('title', 'YouTube Playlist'),
                "uploader": info.get('uploader') or info.get('channel') or "Unknown Channel",
                "item_count": len(entries),
                "entries": entries,
                "thumbnail": entries[0]['thumbnail'] if entries else None
            }
        else:
            formats = info.get('formats', [])
            duration = info.get('duration') or 0

            # Find best audio stream size to estimate merged MP4 sizes accurately
            best_audio_bytes = 0
            for f in formats:
                if f.get('vcodec') == 'none' and f.get('acodec') not in (None, 'none'):
                    est = _estimate_format_bytes(f, duration)
                    if est > best_audio_bytes:
                        best_audio_bytes = est

            # Collect available video quality tiers + estimated size per tier
            video_tier_formats: Dict[str, List[Dict[str, Any]]] = {}
            for f in formats:
                h = f.get('height')
                if h and isinstance(h, int) and h >= 360 and f.get('vcodec') not in (None, 'none'):
                    label = _height_to_label(h)
                    video_tier_formats.setdefault(label, []).append(f)

            sorted_qualities = sorted(
                video_tier_formats.keys(),
                key=lambda x: int(''.join(filter(str.isdigit, x)) or 0),
                reverse=True
            )

            video_quality_sizes: Dict[str, int] = {}
            for label in sorted_qualities:
                candidates = video_tier_formats[label]
                # Match download preference: H.264 (avc1) -> non-AV1 (VP9) -> any MP4 -> fallback
                avc_candidates = [c for c in candidates if (c.get('vcodec') or '').startswith('avc')]
                non_av1_candidates = [c for c in candidates if not (c.get('vcodec') or '').startswith('av01')]
                mp4_candidates = [c for c in candidates if c.get('ext') == 'mp4']
                pool = avc_candidates or non_av1_candidates or mp4_candidates or candidates
                best_fmt = max(pool, key=lambda c: _estimate_format_bytes(c, duration))
                v_bytes = _estimate_format_bytes(best_fmt, duration)
                if v_bytes > 0:
                    needs_audio = best_fmt.get('acodec') in (None, 'none')
                    video_quality_sizes[label] = v_bytes + (best_audio_bytes if needs_audio else 0)

            if not sorted_qualities:
                sorted_qualities = ["Best Quality", "720p", "360p"]
            else:
                top_label = sorted_qualities[0]
                sorted_qualities.insert(0, "Best Quality")
                if top_label in video_quality_sizes:
                    video_quality_sizes["Best Quality"] = video_quality_sizes[top_label]

            video_streams = _build_video_streams(formats, duration, best_audio_bytes)

            audio_qualities = ["320 kbps (High)", "256 kbps (Medium)", "128 kbps (Standard)"]
            audio_quality_sizes: Dict[str, int] = {}
            if duration > 0:
                audio_quality_sizes["320 kbps (High)"] = int((320 * 1000 / 8) * duration)
                audio_quality_sizes["256 kbps (Medium)"] = int((256 * 1000 / 8) * duration)
                audio_quality_sizes["128 kbps (Standard)"] = int((128 * 1000 / 8) * duration)
                audio_quality_sizes["M4A (AAC High)"] = best_audio_bytes or int((160 * 1000 / 8) * duration)
                audio_quality_sizes["WAV (Lossless)"] = int(176400 * duration)

            thumbnails = info.get('thumbnails', [])
            thumbnail = info.get('thumbnail')
            if not thumbnail and thumbnails:
                thumbnail = thumbnails[-1].get('url')

            result = {
                "type": "single",
                "title": info.get('title', 'Video'),
                "uploader": info.get('uploader') or info.get('channel') or "Unknown Uploader",
                "duration": duration,
                "view_count": info.get('view_count', 0),
                "thumbnail": thumbnail,
                "video_qualities": sorted_qualities,
                "video_streams": video_streams,
                "audio_qualities": audio_qualities,
                "video_quality_sizes": video_quality_sizes,
                "audio_quality_sizes": audio_quality_sizes,
                "url": info.get('webpage_url', clean_url)
            }

        if result.get("type") != "playlist" or result.get("item_count", 0) > 0:
            if len(_INFO_CACHE) >= _INFO_CACHE_MAX:
                oldest_key = min(_INFO_CACHE.keys(), key=lambda k: _INFO_CACHE[k][0])
                _INFO_CACHE.pop(oldest_key, None)
            _INFO_CACHE[cache_key] = (now, result)
        return result

    except yt_dlp.utils.DownloadError as e:
        err_str = str(e)
        preview = fetch_youtube_oembed(clean_url) if _is_auth_or_bot_error(err_str) else None
        raise MediaExtractionError(_classify_ytdlp_error(err_str), preview=preview)
    finally:
        if temp_cookie_path and os.path.exists(temp_cookie_path):
            try:
                os.remove(temp_cookie_path)
            except Exception:
                pass


def download_media_job(
    job_id: str,
    url: str,
    format_type: str,
    quality: str,
    job_manager,
    cookies_txt: Optional[str] = None,
) -> str:
    """Download single media item with accurate monotonic multi-stream & FFmpeg telemetry."""
    output_template = os.path.join(DOWNLOADS_DIR, "%(title)s [%(id)s].%(ext)s")

    stream_state: Dict[str, Any] = {
        "seen_files": [],
        "finished_files": set(),
        "completed_bytes": 0,
        "expected_total": 0,
        "last_percent": 1.0,
    }

    def progress_hook(d):
        status = d.get('status')
        fname = d.get('filename') or d.get('tmpfilename') or '_default'

        if status == 'downloading':
            if fname not in stream_state["seen_files"]:
                stream_state["seen_files"].append(fname)

            info_dict = d.get('info_dict') or {}
            if stream_state["expected_total"] == 0 and info_dict.get('requested_formats'):
                est_sum = sum(
                    (f.get('filesize') or f.get('filesize_approx') or 0)
                    for f in info_dict['requested_formats']
                )
                if est_sum > 0:
                    stream_state["expected_total"] = est_sum

            vcodec = info_dict.get('vcodec')
            acodec = info_dict.get('acodec')
            if format_type == 'audio':
                stage = "Downloading source audio"
            elif vcodec not in (None, 'none') and acodec in (None, 'none'):
                stage = "Downloading video stream (1/2)"
            elif acodec not in (None, 'none') and vcodec in (None, 'none'):
                stage = "Downloading audio stream (2/2)"
            else:
                stage = "Downloading media stream"

            current_total = d.get('total_bytes') or d.get('total_bytes_estimate') or 0
            current_dl = d.get('downloaded_bytes') or 0

            downloaded_all = stream_state["completed_bytes"] + current_dl
            total_all = max(
                stream_state["expected_total"],
                stream_state["completed_bytes"] + current_total,
            )

            max_dl_pct = 75.0 if format_type == 'audio' else 93.0
            if total_all > 0:
                scaled = round((downloaded_all / total_all) * max_dl_pct, 1)
                percent = max(stream_state["last_percent"], min(max_dl_pct, scaled))
            else:
                percent = stream_state["last_percent"]

            stream_state["last_percent"] = percent

            speed = d.get('speed') or 0
            eta = d.get('eta')
            eta_str = f"{int(eta)}s" if isinstance(eta, (int, float)) and eta >= 0 else "Calculating..."

            job_manager.update_job(job_id, {
                "status": "downloading",
                "stage": stage,
                "title": info_dict.get('title') or "Downloading...",
                "progress": percent,
                "downloaded_bytes": downloaded_all,
                "total_bytes": total_all,
                "speed": f"{format_bytes(speed)}/s" if speed else "Calculating...",
                "eta": eta_str,
            })

        elif status == 'finished':
            if fname not in stream_state["finished_files"]:
                stream_state["finished_files"].add(fname)
                finished_size = d.get('total_bytes') or d.get('downloaded_bytes') or 0
                stream_state["completed_bytes"] += finished_size

            next_pct = max(stream_state["last_percent"], 75.0 if format_type == 'audio' else 94.0)
            stream_state["last_percent"] = next_pct

            job_manager.update_job(job_id, {
                "status": "processing",
                "stage": "Stream downloaded — preparing FFmpeg...",
                "progress": next_pct,
                "downloaded_bytes": stream_state["completed_bytes"],
                "total_bytes": max(stream_state["expected_total"], stream_state["completed_bytes"]),
                "speed": "FFmpeg",
                "eta": "Finalizing...",
            }, force=True)

        elif status == 'error':
            logger.error(f"yt-dlp progress hook error for job {job_id}: {d.get('error', 'Unknown error')}")

    def postprocessor_hook(d):
        if d.get('status') == 'started':
            pp = d.get('postprocessor', '')
            if 'ExtractAudio' in pp:
                stage = "Encoding audio with FFmpeg..."
                pct = max(stream_state["last_percent"], 82.0)
            elif 'Merger' in pp or 'Remux' in pp:
                stage = "Merging video & audio (FFmpeg)..."
                pct = max(stream_state["last_percent"], 96.0)
            else:
                stage = "Processing file metadata..."
                pct = max(stream_state["last_percent"], 97.0)
            stream_state["last_percent"] = pct
            job_manager.update_job(job_id, {
                "status": "processing",
                "stage": stage,
                "progress": pct,
                "speed": "FFmpeg",
                "eta": "A few seconds",
            }, force=True)

    temp_cookie_path = _write_temp_cookies_file(cookies_txt)
    base_opts = get_yt_dlp_options(quiet=True, cookie_file_override=temp_cookie_path)
    ydl_opts = {
        **base_opts,
        'outtmpl': output_template,
        'progress_hooks': [progress_hook],
        'postprocessor_hooks': [postprocessor_hook],
        'progress_delta': 0.12,
        'concurrent_fragment_downloads': 8,
        'buffersize': 65536,
        'postprocessor_args': {'ffmpeg': ['-threads', '0']},
        'quiet': True,
        'no_warnings': True,
        'nocheckcertificate': True,
        'overwrites': True,
        'noplaylist': True,
        'windowsfilenames': True,
        'nopart': True,  # Avoid .part rename locks on Windows
    }

    target_container = 'mp4'
    if format_type == 'audio':
        bitrate = "320"
        if "256" in quality:
            bitrate = "256"
        elif "128" in quality:
            bitrate = "128"

        target_ext = 'mp3'
        if 'm4a' in quality.lower():
            target_ext = 'm4a'
        elif 'wav' in quality.lower():
            target_ext = 'wav'

        postprocessors = [
            {
                'key': 'FFmpegExtractAudio',
                'preferredcodec': target_ext,
                'preferredquality': bitrate,
            }
        ]
        # Only run FFmpegMetadata for non-MP3; embed_id3_metadata handles MP3 ID3v2 + cover art in one pass
        if target_ext != 'mp3':
            postprocessors.append({
                'key': 'FFmpegMetadata',
                'add_metadata': True,
            })

        ydl_opts.update({
            'format': 'bestaudio/best',
            'postprocessors': postprocessors,
        })
    elif quality.startswith("fmt:"):
        parts = quality.split(":")
        fmt_id = parts[1].strip() if len(parts) > 1 else ""
        if not re.fullmatch(r"[A-Za-z0-9_+-]+", fmt_id):
            raise ValueError("Invalid format ID selected")

        req_ext = parts[2].strip().lower() if len(parts) > 2 else "mp4"
        target_container = req_ext if req_ext in ("mp4", "webm", "mkv") else "mp4"

        if target_container == "webm":
            ydl_opts['format'] = f'{fmt_id}+bestaudio[ext=webm]/{fmt_id}+bestaudio/{fmt_id}'
        else:
            ydl_opts['format'] = f'{fmt_id}+bestaudio[ext=m4a]/{fmt_id}+bestaudio/{fmt_id}'
        ydl_opts['merge_output_format'] = target_container
    else:
        height_limit = None
        if "2160" in quality or "4K" in quality:
            height_limit = 2160
        elif "1440" in quality:
            height_limit = 1440
        elif "1080" in quality:
            height_limit = 1080
        elif "720" in quality:
            height_limit = 720
        elif "480" in quality:
            height_limit = 480
        elif "360" in quality:
            height_limit = 360

        # Prefer universally playable H.264 (avc1) first, then VP9; avoid AV1 (av01) which breaks older VLC/players
        ydl_opts['format_sort'] = ['res', 'vcodec:h264', 'vcodec:vp9', 'ext:mp4:m4a']
        if height_limit:
            ydl_opts['format'] = (
                f'bestvideo[height<={height_limit}][vcodec!^=av01]+bestaudio[ext=m4a]/'
                f'bestvideo[height<={height_limit}][vcodec!^=av01]+bestaudio/'
                f'bestvideo[height<={height_limit}][ext=mp4]+bestaudio[ext=m4a]/'
                f'bestvideo[height<={height_limit}]+bestaudio/'
                f'best[height<={height_limit}]/best'
            )
        else:
            ydl_opts['format'] = (
                'bestvideo[vcodec!^=av01]+bestaudio[ext=m4a]/'
                'bestvideo[vcodec!^=av01]+bestaudio/'
                'bestvideo[ext=mp4]+bestaudio[ext=m4a]/'
                'bestvideo+bestaudio/best'
            )

        ydl_opts['merge_output_format'] = 'mp4'

    job_manager.update_job(job_id, {
        "status": "downloading",
        "stage": "Negotiating media streams...",
        "progress": 1.0,
    }, force=True)

    try:
        info, ytdl = _extract_info_with_fallback(
            url,
            ydl_opts,
            download=True,
            allow_cookieless_fallback=not bool(cookies_txt and cookies_txt.strip()),
        )

        if info is None:
            raise ValueError("yt-dlp returned no info — download may have been blocked or URL is invalid.")

        filename = ytdl.prepare_filename(info)

        if format_type == 'audio':
            ext = 'mp3'
            if 'm4a' in quality.lower():
                ext = 'm4a'
            elif 'wav' in quality.lower():
                ext = 'wav'
            filename = os.path.splitext(filename)[0] + f".{ext}"

            if ext == 'mp3':
                job_manager.update_job(job_id, {
                    "status": "processing",
                    "stage": "Embedding ID3 tags & cover art...",
                    "progress": max(stream_state["last_percent"], 96.0),
                    "speed": "ID3 Tagging",
                    "eta": "Almost done",
                }, force=True)

                title = info.get('title')
                artist = info.get('uploader') or info.get('channel')
                thumbnails = info.get('thumbnails', [])
                thumb = info.get('thumbnail') or (thumbnails[-1].get('url') if thumbnails else None)
                embed_id3_metadata(filename, title, artist, thumb)

        elif format_type == 'video':
            base_name = os.path.splitext(filename)[0]
            candidate_exts = [target_container, 'mp4', 'webm', 'mkv']
            matched = next((base_name + f'.{ce}' for ce in candidate_exts if os.path.exists(base_name + f'.{ce}')), None)
            if matched:
                filename = matched
            elif not os.path.exists(filename):
                for f in os.listdir(DOWNLOADS_DIR):
                    if f.startswith(os.path.basename(base_name)[:30]):
                        filename = os.path.join(DOWNLOADS_DIR, f)
                        break

        basename = os.path.basename(filename)
        final_size = os.path.getsize(filename) if os.path.exists(filename) else stream_state["completed_bytes"]

        job_manager.update_job(job_id, {
            "status": "completed",
            "stage": "Completed",
            "progress": 100.0,
            "downloaded_bytes": final_size,
            "total_bytes": final_size,
            "speed": "Done",
            "eta": "0s",
            "title": info.get('title', basename),
            "thumbnail": info.get('thumbnail'),
            "filename": basename,
            "filepath": filename,
        }, force=True)
        logger.info(f"Job {job_id} completed: {filename}")
        return filename

    except yt_dlp.utils.DownloadError as e:
        err_str = str(e)
        logger.error(f"yt-dlp DownloadError for job {job_id}: {err_str}")
        friendly_error = _classify_ytdlp_error(err_str)

        job_manager.update_job(job_id, {
            "status": "error",
            "stage": "Error",
            "error": friendly_error,
        }, force=True)
        raise ValueError(friendly_error)

    except Exception as err:
        logger.error(f"Download job {job_id} failed: {err}")
        if url.startswith('http://') or url.startswith('https://'):
            try:
                return download_direct_file(job_id, url, job_manager)
            except Exception as direct_err:
                logger.error(f"Direct download fallback also failed: {direct_err}")

        job_manager.update_job(job_id, {
            "status": "error",
            "stage": "Error",
            "error": str(err)[:300],
        }, force=True)
        raise err
    finally:
        if temp_cookie_path and os.path.exists(temp_cookie_path):
            try:
                os.remove(temp_cookie_path)
            except Exception:
                pass


def download_direct_file(job_id: str, url: str, job_manager) -> str:
    """Fallback handler for downloading direct file URLs (e.g. .mp4, .mp3, .pdf, .zip)."""
    response = requests.get(url, stream=True, timeout=30)
    response.raise_for_status()

    cd = response.headers.get('content-disposition')
    if cd and 'filename=' in cd:
        filename = cd.split('filename=')[-1].strip(' "\'').rstrip(';')
    else:
        filename = url.split('/')[-1].split('?')[0] or "downloaded_file"

    if not os.path.splitext(filename)[1]:
        ct = response.headers.get('content-type', '')
        if 'video' in ct:
            filename += '.mp4'
        elif 'audio' in ct:
            filename += '.mp3'
        elif 'pdf' in ct:
            filename += '.pdf'
        else:
            filename += '.bin'

    filepath = os.path.join(DOWNLOADS_DIR, filename)
    total_size = int(response.headers.get('content-length', 0))

    downloaded = 0
    started = time.monotonic()

    with open(filepath, 'wb') as f:
        for chunk in response.iter_content(chunk_size=65536):
            if chunk:
                f.write(chunk)
                downloaded += len(chunk)
                elapsed = max(0.05, time.monotonic() - started)
                speed_bps = downloaded / elapsed
                if total_size > 0:
                    percent = round((downloaded / total_size * 100), 1)
                    eta_sec = int(max(0, (total_size - downloaded) / max(1, speed_bps)))
                    job_manager.update_job(job_id, {
                        "status": "downloading",
                        "stage": "Downloading direct file",
                        "progress": percent,
                        "downloaded_bytes": downloaded,
                        "total_bytes": total_size,
                        "speed": f"{format_bytes(speed_bps)}/s",
                        "eta": f"{eta_sec}s",
                    })

    basename = os.path.basename(filepath)
    final_size = os.path.getsize(filepath) if os.path.exists(filepath) else downloaded
    job_manager.update_job(job_id, {
        "status": "completed",
        "stage": "Completed",
        "progress": 100.0,
        "downloaded_bytes": final_size,
        "total_bytes": final_size,
        "speed": "Done",
        "eta": "0s",
        "title": basename,
        "filename": basename,
        "filepath": filepath,
    }, force=True)
    return filepath
