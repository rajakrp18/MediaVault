import React, { useState, useEffect, useRef } from 'react';
import {
  Search,
  Download,
  Video,
  Music,
  Sparkles,
  Clock,
  Eye,
  CheckCircle2,
  RefreshCw,
  Zap,
  Gauge,
  ClipboardPaste,
  ListVideo,
  ArrowRight,
  X,
  HardDrive,
} from 'lucide-react';
import {
  formatDuration,
  formatBytes,
  formatCompactNumber,
  getSessionCookies,
} from '../lib/api';
import ErrorRecoveryCard from './ErrorRecoveryCard';

const EXTRA_AUDIO_PRESETS = ['M4A (AAC High)', 'WAV (Lossless)'];

function getDefaultVideoQuality(infoData) {
  if (infoData?.video_streams?.length > 0) {
    const rec = infoData.video_streams.find((s) => s.recommended);
    return rec ? rec.key : infoData.video_streams[0].key;
  }
  return infoData?.video_qualities?.[0] || 'Best Quality';
}

function formatStreamLabel(stream) {
  const parts = [`${stream.resolution}`];
  if (stream.fps) parts.push(`${stream.fps}fps`);
  parts.push(`${stream.ext.toUpperCase()} (${stream.codec})`);
  const est = stream.size_bytes > 0 ? ` ~${formatBytes(stream.size_bytes)}` : '';
  const tag = stream.recommended ? ' ★ Recommended' : '';
  return `${parts.join(' • ')}${est}${tag}`;
}

function fallbackYoutubePreview(url) {
  const m = (url || '').match(/(?:v=|youtu\.be\/|\/shorts\/)([A-Za-z0-9_-]{11})/);
  if (!m) return null;
  return {
    title: null,
    uploader: null,
    thumbnail: `https://i.ytimg.com/vi/${m[1]}/hqdefault.jpg`,
  };
}

export default function SingleDownloader({
  API_BASE,
  isCloud = false,
  cloudBrowserMismatch = false,
  onResetCloudAuth,
  onOpenSettings,
  onDownloadSuccess,
  onSwitchToPlaylist,
  incomingUrl,
}) {
  const [url, setUrl] = useState('');
  const [loadingInfo, setLoadingInfo] = useState(false);
  const [mediaInfo, setMediaInfo] = useState(null);
  const [error, setError] = useState(null);
  const [errorPreview, setErrorPreview] = useState(null);

  const [formatType, setFormatType] = useState('video');
  const [quality, setQuality] = useState('Best Quality');

  const [downloading, setDownloading] = useState(false);
  const [jobId, setJobId] = useState(null);
  const [progressData, setProgressData] = useState(null);

  const onDownloadSuccessRef = useRef(onDownloadSuccess);
  useEffect(() => {
    onDownloadSuccessRef.current = onDownloadSuccess;
  }, [onDownloadSuccess]);

  const fetchInfoForUrl = async (targetUrl) => {
    const clean = targetUrl.trim();
    if (!clean) return;

    setLoadingInfo(true);
    setError(null);
    setErrorPreview(null);
    setMediaInfo(null);
    setProgressData(null);
    setJobId(null);
    setDownloading(false);

    try {
      const sessionCookies = getSessionCookies();
      const res = await fetch(`${API_BASE}/api/info`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: clean,
          ...(sessionCookies ? { cookies_txt: sessionCookies } : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        if (data.preview) {
          setErrorPreview(data.preview);
        } else {
          setErrorPreview(fallbackYoutubePreview(clean));
        }
        throw new Error(data.detail || 'Could not parse media details');
      }

      setMediaInfo(data.data);
      if (data.data.type === 'single') {
        if (formatType === 'video') {
          setQuality(getDefaultVideoQuality(data.data));
        } else if (formatType === 'audio' && data.data.audio_qualities?.length > 0) {
          setQuality(data.data.audio_qualities[0]);
        }
      }
    } catch (err) {
      setError(err.message || 'Failed to fetch media info. Check the URL or backend status.');
    } finally {
      setLoadingInfo(false);
    }
  };

  useEffect(() => {
    if (incomingUrl?.url) {
      setUrl(incomingUrl.url);
      fetchInfoForUrl(incomingUrl.url);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [incomingUrl?.nonce]);

  const handleFetchInfo = async (e) => {
    if (e) e.preventDefault();
    await fetchInfoForUrl(url);
  };

  const handlePaste = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text) {
        setUrl(text.trim());
      }
    } catch {
      // clipboard permission may not be granted
    }
  };

  const selectedVideoStream =
    formatType === 'video'
      ? mediaInfo?.video_streams?.find((s) => s.key === quality) || null
      : null;

  const selectedEstimatedBytes =
    formatType === 'video'
      ? selectedVideoStream?.size_bytes || mediaInfo?.video_quality_sizes?.[quality] || 0
      : mediaInfo?.audio_quality_sizes?.[quality] || 0;

  const targetSummaryLabel =
    formatType === 'video'
      ? selectedVideoStream
        ? `${selectedVideoStream.resolution} ${selectedVideoStream.ext.toUpperCase()} (${selectedVideoStream.codec})`
        : `MP4 Video (${quality})`
      : `Audio (${quality})`;

  const handleStartDownload = async () => {
    if (!url.trim()) return;

    setDownloading(true);
    setError(null);
    setProgressData({
      status: 'queued',
      stage: 'Queued for extraction...',
      progress: 0,
      downloaded_bytes: 0,
      total_bytes: selectedEstimatedBytes,
      speed: 'Initializing...',
      eta: 'Calculating...',
    });

    try {
      const sessionCookies = getSessionCookies();
      const res = await fetch(`${API_BASE}/api/download`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: url.trim(),
          mode: 'single',
          format_type: formatType,
          quality,
          ...(sessionCookies ? { cookies_txt: sessionCookies } : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.detail || 'Failed to queue download job');
      }

      setJobId(data.job_id);
    } catch (err) {
      setError(err.message);
      setDownloading(false);
    }
  };

  useEffect(() => {
    if (!jobId) return;

    let finished = false;
    let pollTimer = null;
    const eventSource = new EventSource(`${API_BASE}/api/progress/${jobId}`);

    const handleUpdate = (update) => {
      if (!update || typeof update !== 'object') return;
      setProgressData(update);

      if (update.status === 'completed') {
        finished = true;
        setDownloading(false);
        eventSource.close();
        if (pollTimer) clearInterval(pollTimer);
        if (onDownloadSuccessRef.current) onDownloadSuccessRef.current();
      } else if (update.status === 'error') {
        finished = true;
        setError(update.error || 'Download failed. Verify YouTube cookies in Settings.');
        setDownloading(false);
        eventSource.close();
        if (pollTimer) clearInterval(pollTimer);
      }
    };

    const startPollingFallback = () => {
      if (finished || pollTimer) return;
      pollTimer = setInterval(async () => {
        try {
          const r = await fetch(`${API_BASE}/api/jobs/${jobId}`);
          if (!r.ok) return;
          const payload = await r.json();
          if (payload?.job) handleUpdate(payload.job);
        } catch {
          // keep polling gently until completion
        }
      }, 1000);
    };

    eventSource.addEventListener('update', (e) => {
      try {
        handleUpdate(JSON.parse(e.data));
      } catch (err) {
        console.error('Error parsing SSE event:', err);
        startPollingFallback();
      }
    });

    eventSource.onerror = () => {
      eventSource.close();
      if (!finished) {
        startPollingFallback();
      }
    };

    return () => {
      eventSource.close();
      if (pollTimer) clearInterval(pollTimer);
    };
  }, [jobId, API_BASE]);

  const audioOptions = [
    ...(mediaInfo?.audio_qualities || ['320 kbps (High)', '256 kbps (Medium)', '128 kbps (Standard)']),
    ...EXTRA_AUDIO_PRESETS,
  ];

  const viewsLabel = formatCompactNumber(mediaInfo?.view_count);

  return (
    <div className="w-full space-y-5">
      {/* Extraction Command Panel */}
      <section className="studio-panel p-5 sm:p-8">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-accent-soft text-accent border shrink-0">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg sm:text-xl font-bold text-heading tracking-tight">
                Single Media Extractor
              </h2>
              <p className="text-xs text-muted">
                Inspect streams and export MP4 video (up to 4K) or tagged MP3 / M4A / WAV audio
              </p>
            </div>
          </div>
        </div>

        <form onSubmit={handleFetchInfo} className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <input
              type="text"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="Paste video, audio, or direct media URL..."
              className="input-studio pr-24"
            />
            <div className="absolute right-2.5 top-1/2 -translate-y-1/2 flex items-center gap-1.5">
              {!url && (
                <button
                  type="button"
                  onClick={handlePaste}
                  className="text-xs font-semibold px-2.5 py-1.5 rounded-lg bg-subtle hover:bg-[var(--surface-hover)] text-muted hover:text-heading border border-subtle flex items-center gap-1 transition-colors cursor-pointer"
                  title="Paste from clipboard"
                >
                  <ClipboardPaste className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Paste</span>
                </button>
              )}
              {url && (
                <button
                  type="button"
                  onClick={() => {
                    setUrl('');
                    setMediaInfo(null);
                    setError(null);
                    setErrorPreview(null);
                    setProgressData(null);
                  }}
                  className="text-xs font-semibold p-1.5 rounded-lg bg-subtle hover:bg-[var(--surface-hover)] text-muted hover:text-heading border border-subtle transition-colors cursor-pointer"
                  title="Clear URL"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          <button
            type="submit"
            disabled={loadingInfo || !url.trim()}
            className="btn-primary py-3 px-6"
          >
            {loadingInfo ? (
              <>
                <RefreshCw className="w-4 h-4 animate-spin" />
                <span>Analyzing...</span>
              </>
            ) : (
              <>
                <Search className="w-4 h-4" />
                <span>Fetch Stream</span>
              </>
            )}
          </button>
        </form>

        <p className="mt-2.5 text-[11px] text-muted">
          Enter one full <span className="font-mono-num text-body">https://</span> link (YouTube watch/Shorts, Vimeo, TikTok, X, SoundCloud, or direct <span className="font-mono-num text-body">.mp4/.mp3</span> URL).
        </p>

        <ErrorRecoveryCard
          error={error}
          preview={errorPreview}
          title="Media Extraction Error"
          isCloud={isCloud}
          cloudBrowserMismatch={cloudBrowserMismatch}
          onResetCloudAuth={onResetCloudAuth}
          onRetry={() => fetchInfoForUrl(url)}
          onOpenSettings={onOpenSettings}
        />
      </section>

      {/* Snappy Skeleton Loader while Fetching Metadata */}
      {loadingInfo && (
        <section className="studio-panel p-5 sm:p-8 animate-pulse">
          <div className="flex flex-col lg:flex-row gap-6">
            <div className="w-full lg:w-80 aspect-video rounded-2xl bg-subtle border border-subtle shrink-0" />
            <div className="flex-1 space-y-4">
              <div className="h-5 w-28 rounded-md bg-subtle" />
              <div className="h-7 w-3/4 rounded-lg bg-subtle" />
              <div className="h-4 w-40 rounded-md bg-subtle" />
              <div className="h-28 w-full rounded-2xl bg-subtle border border-subtle" />
            </div>
          </div>
        </section>
      )}

      {/* Playlist Detected Smart Handoff */}
      {mediaInfo && mediaInfo.type === 'playlist' && (
        <section className="studio-panel p-6 animate-fadeIn flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="p-3 rounded-xl bg-accent-soft text-accent border shrink-0">
              <ListVideo className="w-5 h-5" />
            </div>
            <div>
              <span className="text-[11px] font-bold uppercase tracking-wider text-accent">
                Playlist URL Detected • {mediaInfo.item_count} Tracks
              </span>
              <h3 className="text-base sm:text-lg font-bold text-heading mt-0.5">{mediaInfo.title}</h3>
              <p className="text-xs text-muted mt-0.5">
                Use the Playlist Extractor to selectively check tracks and export a ZIP archive.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onSwitchToPlaylist && onSwitchToPlaylist(url.trim())}
            className="btn-primary shrink-0"
          >
            <span>Open in Playlist Extractor</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </section>
      )}

      {/* Single Media Preview & Format Studio */}
      {mediaInfo && mediaInfo.type !== 'playlist' && (
        <section className="studio-panel p-5 sm:p-8 animate-fadeIn">
          <div className="flex flex-col lg:flex-row gap-6">
            {mediaInfo.thumbnail && (
              <div className="relative w-full lg:w-80 aspect-video rounded-2xl overflow-hidden bg-black/50 border border-subtle shrink-0">
                <img
                  src={mediaInfo.thumbnail}
                  alt={mediaInfo.title}
                  className="w-full h-full object-cover"
                />
                {mediaInfo.duration > 0 && (
                  <div className="absolute bottom-2.5 right-2.5 px-2.5 py-1 bg-black/80 text-white text-xs font-mono-num font-semibold rounded-lg backdrop-blur-md border border-white/15 flex items-center gap-1.5">
                    <Clock className="w-3 h-3" />
                    {formatDuration(mediaInfo.duration)}
                  </div>
                )}
              </div>
            )}

            <div className="flex-1 space-y-4 min-w-0">
              <div>
                <div className="flex flex-wrap items-center gap-2 mb-2">
                  <span className="text-[11px] font-bold tracking-wider uppercase px-2.5 py-0.5 rounded-md bg-accent-soft text-accent border">
                    Ready to Extract
                  </span>
                  {viewsLabel && (
                    <span className="inline-flex items-center gap-1 text-xs text-muted font-mono-num">
                      <Eye className="w-3.5 h-3.5" /> {viewsLabel} views
                    </span>
                  )}
                  {selectedEstimatedBytes > 0 && (
                    <span className="inline-flex items-center gap-1 text-xs text-muted font-mono-num">
                      <HardDrive className="w-3.5 h-3.5" /> ~{formatBytes(selectedEstimatedBytes)}
                    </span>
                  )}
                </div>
                <h3 className="text-lg sm:text-xl font-bold text-heading leading-snug line-clamp-2">
                  {mediaInfo.title}
                </h3>
                <p className="text-xs text-muted mt-1">
                  Creator: <span className="text-heading font-semibold">{mediaInfo.uploader}</span>
                </p>
              </div>

              <div className="studio-card p-4 space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-[11px] font-bold text-muted uppercase tracking-wider mb-2">
                      Output Format
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setFormatType('video');
                          setQuality(getDefaultVideoQuality(mediaInfo));
                        }}
                        className={`py-2.5 px-3 rounded-xl border text-xs font-semibold flex items-center justify-center gap-2 transition-all cursor-pointer ${
                          formatType === 'video'
                            ? 'bg-accent-soft text-heading border-strong shadow-sm'
                            : 'bg-subtle border-subtle text-muted hover:text-heading'
                        }`}
                      >
                        <Video className="w-4 h-4 text-accent" />
                        <span>Video</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setFormatType('audio');
                          setQuality(audioOptions[0]);
                        }}
                        className={`py-2.5 px-3 rounded-xl border text-xs font-semibold flex items-center justify-center gap-2 transition-all cursor-pointer ${
                          formatType === 'audio'
                            ? 'bg-accent-soft text-heading border-strong shadow-sm'
                            : 'bg-subtle border-subtle text-muted hover:text-heading'
                        }`}
                      >
                        <Music className="w-4 h-4 text-accent" />
                        <span>Audio</span>
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-muted uppercase tracking-wider mb-2">
                      Exact Quality, Format &amp; Codec
                    </label>
                    <select
                      value={quality}
                      onChange={(e) => setQuality(e.target.value)}
                      className="select-studio w-full"
                    >
                      {formatType === 'video'
                        ? mediaInfo.video_streams?.length > 0
                          ? mediaInfo.video_streams.map((s) => (
                              <option key={s.key} value={s.key}>
                                {formatStreamLabel(s)}
                              </option>
                            ))
                          : (mediaInfo.video_qualities || ['Best Quality']).map((q) => {
                              const est = mediaInfo?.video_quality_sizes?.[q];
                              return (
                                <option key={q} value={q}>
                                  {est ? `${q} (~${formatBytes(est)})` : q}
                                </option>
                              );
                            })
                        : audioOptions.map((q) => {
                            const est = mediaInfo?.audio_quality_sizes?.[q];
                            const recTag = q.includes('320') ? ' ★ Recommended' : '';
                            return (
                              <option key={q} value={q}>
                                {est ? `${q}${recTag} (~${formatBytes(est)})` : `${q}${recTag}`}
                              </option>
                            );
                          })}
                    </select>
                  </div>
                </div>

                {/* Codec Compatibility & Recommended Highlight */}
                {formatType === 'video' && selectedVideoStream && (
                  <div
                    className={`px-3 py-2 rounded-xl border text-xs flex items-center gap-2 ${
                      selectedVideoStream.recommended
                        ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-500'
                        : selectedVideoStream.codec === 'AV1'
                          ? 'bg-amber-500/10 border-amber-500/25 text-amber-500'
                          : 'bg-accent-soft text-body'
                    }`}
                  >
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      {selectedVideoStream.recommended
                        ? `Recommended: ${selectedVideoStream.codec} ${selectedVideoStream.ext.toUpperCase()} plays everywhere (VLC, Windows Media Player, macOS, mobile & browsers).`
                        : selectedVideoStream.codec === 'AV1'
                          ? `AV1 (${selectedVideoStream.ext.toUpperCase()}): high compression, but older VLC/media players may play audio only without an AV1 decoder.`
                          : `${selectedVideoStream.codec} (${selectedVideoStream.ext.toUpperCase()}): high-resolution stream compatible with modern browsers & VLC.`}
                    </span>
                  </div>
                )}

                {formatType === 'audio' && quality.includes('320') && (
                  <div className="px-3 py-2 rounded-xl border bg-emerald-500/10 border-emerald-500/25 text-emerald-500 text-xs flex items-center gap-2">
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    <span>Recommended: 320 kbps MP3 with automatic ID3 tags &amp; embedded cover art.</span>
                  </div>
                )}

                <div className="pt-3 flex flex-col sm:flex-row items-center justify-between gap-3 border-t border-subtle">
                  <span className="text-xs text-muted">
                    Target:{' '}
                    <strong className="text-heading font-semibold">
                      {targetSummaryLabel}
                    </strong>
                    {selectedEstimatedBytes > 0 && (
                      <span className="ml-2 font-mono-num text-accent">
                        • Est. {formatBytes(selectedEstimatedBytes)}
                      </span>
                    )}
                  </span>
                  <button
                    type="button"
                    disabled={downloading}
                    onClick={handleStartDownload}
                    className="btn-primary py-2.5 px-6 text-sm w-full sm:w-auto"
                  >
                    <Download className="w-4 h-4" />
                    <span>{downloading ? 'Extracting...' : 'Start Download'}</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Live Stream Telemetry */}
      {progressData && (
        <section className="studio-panel p-5 sm:p-6 space-y-4 animate-fadeIn">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <div className="p-2.5 rounded-xl bg-accent-soft text-accent border shrink-0">
                {progressData.status === 'completed' ? (
                  <CheckCircle2 className="w-5 h-5 text-emerald-500" />
                ) : (
                  <RefreshCw className="w-5 h-5 animate-spin" />
                )}
              </div>
              <div className="min-w-0">
                <h4 className="text-sm font-bold text-heading">
                  {progressData.stage || progressData.status}
                </h4>
                <p className="text-xs text-muted font-mono-num truncate">
                  {progressData.total_bytes > 0
                    ? `${formatBytes(progressData.downloaded_bytes)} / ${formatBytes(progressData.total_bytes)}`
                    : selectedEstimatedBytes > 0
                      ? `Est. ${formatBytes(selectedEstimatedBytes)} • Connecting stream...`
                      : 'Negotiating media stream...'}
                </p>
              </div>
            </div>

            <div className="text-right shrink-0">
              <span className="font-mono-num text-2xl font-extrabold gradient-text">
                {Math.round((progressData.progress || 0) * 10) / 10}%
              </span>
            </div>
          </div>

          <div className="progress-track">
            <div
              className="progress-fill"
              style={{ width: `${Math.min(100, Math.max(0, progressData.progress || 0))}%` }}
            />
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs">
            <div className="studio-card p-3 flex items-center gap-2.5">
              <Zap className="w-4 h-4 text-accent shrink-0" />
              <div>
                <span className="block text-[10px] text-muted uppercase tracking-wider">Throughput</span>
                <span className="font-semibold text-heading font-mono-num">
                  {progressData.speed || 'Calculating...'}
                </span>
              </div>
            </div>

            <div className="studio-card p-3 flex items-center gap-2.5">
              <Gauge className="w-4 h-4 text-accent shrink-0" />
              <div>
                <span className="block text-[10px] text-muted uppercase tracking-wider">ETA</span>
                <span className="font-semibold text-heading font-mono-num">
                  {progressData.eta || 'Calculating...'}
                </span>
              </div>
            </div>

            <div className="studio-card p-3 flex items-center gap-2.5 col-span-2 sm:col-span-1">
              <Clock className="w-4 h-4 text-emerald-500 shrink-0" />
              <div>
                <span className="block text-[10px] text-muted uppercase tracking-wider">State</span>
                <span className="font-semibold text-emerald-500 capitalize">
                  {progressData.status}
                </span>
              </div>
            </div>
          </div>

          {progressData.status === 'completed' && (
            <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex flex-col sm:flex-row items-center justify-between gap-3 text-sm">
              <div className="flex items-center gap-2.5 text-emerald-500">
                <CheckCircle2 className="w-5 h-5 shrink-0" />
                <span className="font-semibold">
                  Saved ({formatBytes(progressData.total_bytes)}) — ready for export
                </span>
              </div>
              {progressData.filename && (
                <a
                  href={`${API_BASE}/api/files/download/${encodeURIComponent(progressData.filename)}`}
                  target="_blank"
                  rel="noreferrer"
                  className="btn-primary py-2 px-4 text-xs"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Save to Device</span>
                </a>
              )}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
