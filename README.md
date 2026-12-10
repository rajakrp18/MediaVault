# MediaVault Studio

**MediaVault Studio** is a high-performance web extraction studio for downloading single videos, audio tracks, playlists, multi-link queues, and direct media files with real-time Server-Sent Events (SSE) progress telemetry, pre-download size estimates, ID3v2 cover-art tagging, and one-click ZIP bundling.

---

## Key Features

- **Single Media Extractor**: Inspects streams from 1,000+ supported platforms (YouTube, Vimeo, X/Twitter, TikTok, SoundCloud, and direct `.mp4` / `.mp3` / `.pdf` links), shows pre-download size estimates per resolution/bitrate, and exports **MP4 Video** (up to 4K 2160p) or **Audio** (`320 kbps` / `256 kbps` / `128 kbps` MP3 with embedded ID3 cover art, `M4A`, `WAV`).
- **Instant Playlist Extractor**: Flat-indexes playlists in ~1 second, provides live track search/filtering, selective checkboxes, realistic batch ETAs, per-track download status, and single-click **Download All as ZIP**.
- **Multi-Link Bulk Queue**: Sequential batch downloader accepting mixed video, audio, and direct file URLs (one per line) with per-URL live progress, error reporting, and ZIP export.
- **Saved Media Library**: Server-side media browser with search, Video/Audio filters, built-in HTML5 `<video>` / `<audio>` preview player, multi-select ZIP export, and two-step delete confirmation.
- **Real-Time Telemetry & Reliability**: Monotonic multi-stream progress tracking (`video stream -> audio stream -> FFmpeg merge/encode -> ID3 tagging`), thread-safe JSON SSE updates, and automatic `/api/jobs/{job_id}` polling fallback.
- **4 Studio Themes**: Instant visual switching persisted to `localStorage`:
  - **Noir** (Obsidian & Platinum)
  - **Navy** (Midnight Sapphire)
  - **Sage** (Botanical Light Studio)
  - **Neon** (Cyber Indigo & Cyan)
- **Built-In Online Guide & SEO/AI Readiness**: Interactive user guide & FAQ (`UserGuide.jsx`), Open Graph preview image, multi-size favicon set, `robots.txt`, `sitemap.xml`, `llms.txt`, `llms-full.txt`, and `WebApplication` / `HowTo` / `FAQPage` JSON-LD schemas.

---

## Tech Stack

### Backend (`backend/`)
- **Python 3.13** + **FastAPI** + **Uvicorn**
- **yt-dlp**: Media & flat playlist extraction across 1,000+ sources with concurrent fragment downloads
- **static-ffmpeg**: Portable FFmpeg binaries for video+audio merging and audio transcoding
- **sse-starlette**: Real-time Server-Sent Events (JSON stream)
- **Mutagen + Pillow**: ID3v2 metadata & album artwork embedding into exported MP3s

### Frontend (`frontend/`)
- **React 19** + **Vite 8**
- **Tailwind CSS v4** with semantic CSS custom-property theme tokens
- **Lucide React** icons

---

## Project Structure

```text
MediaVault/
├── backend/
│   ├── main.py              # FastAPI routes, SSE progress & ZIP streaming
│   ├── downloader.py        # yt-dlp wrapper, TTL metadata cache, size estimator & FFmpeg pipeline
│   ├── job_manager.py       # Thread-safe SSE JSON job queue
│   ├── requirements.txt     # Python dependencies
│   ├── cookies.txt          # Optional Netscape-format cookies for YouTube auth
│   └── downloads/           # Saved media storage (gitignored)
├── frontend/
│   ├── public/
│   │   ├── favicon.ico      # Multi-size Windows/browser icon (16/32/48)
│   │   ├── favicon.svg      # Vector favicon
│   │   ├── favicon-32x32.png
│   │   ├── apple-touch-icon.png
│   │   ├── icon-192.png
│   │   ├── icon-512.png
│   │   ├── og-image.png     # 1200x630 social share preview
│   │   ├── site.webmanifest # PWA manifest
│   │   ├── robots.txt       # Search & AI crawler rules
│   │   ├── sitemap.xml      # XML sitemap
│   │   ├── llms.txt         # AI answer-engine overview
│   │   └── llms-full.txt    # Detailed AI/agent guide & API spec
│   ├── src/
│   │   ├── components/
│   │   │   ├── Header.jsx            # Brand bar, theme swatches & live engine status
│   │   │   ├── SingleDownloader.jsx  # Single URL extractor & live stream telemetry
│   │   │   ├── PlaylistExtractor.jsx # Flat playlist indexer, filter & ZIP batching
│   │   │   ├── BulkDownloader.jsx    # Multi-line URL queue & per-item telemetry
│   │   │   ├── FileLibrary.jsx       # Library browser, player & multi-select ZIP
│   │   │   ├── CookieSettings.jsx    # Backend endpoint switcher & cookie auth modal
│   │   │   └── UserGuide.jsx         # Online input guide & interactive FAQ
│   │   ├── lib/api.js                # Endpoint resolution, formatters & ZIP helper
│   │   ├── App.jsx                   # Workspace shell, health checks & tab handoff
│   │   ├── index.css                 # Multi-theme tokens & studio component styles
│   │   └── main.jsx                  # React root
│   ├── index.html                    # Meta tags, favicons & JSON-LD structured data
│   ├── vercel.json                   # Vercel Vite config, headers & SPA rewrites
│   ├── vite.config.js                # Vite + automatic SEO site-URL injection plugin
│   ├── .env.example                  # Sample production environment variables
│   └── package.json
└── run.py                            # Unified Windows launcher (backend + frontend)
```

---

## Local Setup & Running

### Prerequisites
- **Python 3.10+** (tested on Python 3.13)
- **Node.js 18+** & `npm`

### Option 1: One-Command Launch (Recommended)
From the repository root:
```powershell
python run.py
```
*(Or with the local virtual environment: `.\.venv\Scripts\python.exe run.py`)*

This frees stale listeners on `8008` and `5173`–`5176`, installs missing dependencies if needed, and starts:
- **Web UI**: http://localhost:5173
- **API & Swagger Docs**: http://localhost:8008/docs

### Option 2: Run Backend & Frontend Separately
```powershell
# Terminal 1 — Backend
cd backend
pip install -r requirements.txt
python -m uvicorn main:app --host 0.0.0.0 --port 8008 --reload

# Terminal 2 — Frontend
cd frontend
npm install
npm run dev
```

---

## Online User Guide (What to Enter)

1. **Single Media**: Paste one full `https://` URL (YouTube video/Shorts, Vimeo, TikTok, X/Twitter, SoundCloud, or direct `.mp4`/`.mp3` URL) → click **Fetch Stream** → choose **Video (MP4)** or **Audio (MP3/M4A/WAV)** → **Start Download** → **Save to Device**.
2. **Playlist**: Paste a playlist URL containing `?list=` → click **Extract Playlist** → search/select tracks → choose batch format → **Download** → **Download All as ZIP**.
3. **Bulk Links**: Paste multiple `https://` links **one per line** → pick output format → **Download All** → save individually or as ZIP.
4. **Settings (Optional)**: Regular online visitors do **not** need to enter passwords, cookies, or API keys when the header shows `Auth: cookies.txt` and `Engine Ready`. Open **Settings** only to switch between Cloud (`Render`) and Local (`http://localhost:8008`) or pick a local browser cookie profile.

---

## YouTube Authentication (Cookies)

YouTube may require authenticated cookies to bypass bot checks:
- **Cloud (Render)**: Keep **None (use `cookies.txt`)** selected so the server reads `backend/cookies.txt` (exported via Chrome extension *"Get cookies.txt LOCALLY"* while logged into `youtube.com`).
- **Local Development**: Either keep `backend/cookies.txt` or choose Firefox/Chrome/Edge in **Settings** (note: Chromium browsers on Windows may lock their cookie database while open; `cookies.txt` avoids lock errors).

---

## Deployment (Vercel + Render)

### 1. Backend on Render
- **Root / Start Command**: `uvicorn main:app --host 0.0.0.0 --port $PORT` (working directory `backend/`, build `pip install -r requirements.txt`).
- After pushing updates to `main`, open your Render dashboard and trigger **Manual Deploy → Deploy latest commit**.
- Note: Render Free Tier spins down after 15 minutes of inactivity; the frontend header automatically shows **Waking Engine...** until the first response (~45–60s).

### 2. Frontend on Vercel
1. Import this repository on Vercel.
2. Set **Root Directory** to `frontend`.
3. **Framework Preset**: `Vite` (`npm run build` → `dist/`, preconfigured in `frontend/vercel.json`).
4. Add Environment Variable:
   - `VITE_API_BASE_URL` = `https://mediavault-4tn1.onrender.com` *(also set as the production fallback in `frontend/src/lib/api.js`)*.
   - Optional: `VITE_SITE_URL` = your custom domain (auto-detected on Vercel via `VERCEL_PROJECT_PRODUCTION_URL` for `sitemap.xml`, `robots.txt`, `llms.txt`, canonical tags, and Open Graph URLs).

---

## API Reference

| Endpoint | Method | Description |
| :--- | :--- | :--- |
| `/api/health` | `GET` | Health status, cookie mode, and downloads directory |
| `/api/settings` | `GET` | Returns `cookie_browser`, `available_browsers`, and `cookies_file_exists` |
| `/api/settings` | `POST` | Sets active local browser cookie source (`{"browser": "chrome" \| null}`) |
| `/api/info` | `POST` | Extracts video metadata + estimated sizes per quality, or flat playlist items |
| `/api/download` | `POST` | Queues single, playlist-track, or bulk extraction job (`job_id`) |
| `/api/bulk-download` | `POST` | Queues a multi-URL batch job list (`job_ids`) |
| `/api/progress/{job_id}` | `GET` | SSE stream yielding JSON progress (`status`, `stage`, `progress`, `downloaded_bytes`, `total_bytes`, `speed`, `eta`, `filename`) |
| `/api/jobs/{job_id}` | `GET` | JSON job status polling fallback |
| `/api/files` | `GET` | Lists saved files in `backend/downloads/` |
| `/api/files/download/{filename}` | `GET` | Streams/downloads a saved media file |
| `/api/files/download-zip` | `POST` | Bundles selected filenames into a downloadable `.zip` |
| `/api/files/{filename}` | `DELETE` | Deletes a saved file from server storage |
