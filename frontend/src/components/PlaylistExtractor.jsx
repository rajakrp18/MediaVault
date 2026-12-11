import React, { useState, useEffect, useRef } from 'react';
import {
  ListVideo,
  CheckSquare,
  Square,
  Download,
  Video,
  Music,
  RefreshCw,
  Clock,
  CheckCircle2,
  Zap,
  Timer,
  FolderDown,
  ClipboardPaste,
  Search,
  ArrowRight,
  X,
} from 'lucide-react';
import {
  formatDuration,
  formatBytes,
  downloadZipArchive,
  getSessionCookies,
} from '../lib/api';
import ErrorRecoveryCard from './ErrorRecoveryCard';

export default function PlaylistExtractor({
  API_BASE,
  isCloud = false,
  cloudBrowserMismatch = false,
  onResetCloudAuth,
  onOpenSettings,
  onDownloadSuccess,
  onSwitchToSingle,
  incomingUrl,
}) {
  const [url, setUrl] = useState('');
  const [loading, setLoading] = useState(false);
  const [playlist, setPlaylist] = useState(null);
  const [selectedIndices, setSelectedIndices] = useState([]);
  const [trackFilter, setTrackFilter] = useState('');
  const [error, setError] = useState(null);
  const [singleVideoDetectedUrl, setSingleVideoDetectedUrl] = useState(null);

  const [formatType, setFormatType] = useState('video');
  const [quality, setQuality] = useState('Best Quality');

  const [batchDownloading, setBatchDownloading] = useState(false);
  const [batchStatus, setBatchStatus] = useState(null);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [completedFiles, setCompletedFiles] = useState({});
  const [trackStates, setTrackStates] = useState({});
  const [zipLoading, setZipLoading] = useState(false);

  const onDownloadSuccessRef = useRef(onDownloadSuccess);
  useEffect(() => {
    onDownloadSuccessRef.current = onDownloadSuccess;
  }, [onDownloadSuccess]);

  useEffect(() => {
    if (!batchDownloading) return;
    const interval = setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(interval);
  }, [batchDownloading]);

  const fetchPlaylistForUrl = async (targetUrl) => {
    const clean = targetUrl.trim();
    if (!clean) return;

    setLoading(true);
    setError(null);
    setSingleVideoDetectedUrl(null);
    setPlaylist(null);
    setBatchStatus(null);
    setCompletedFiles({});
    setTrackStates({});
    setTrackFilter('');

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
        throw new Error(data.detail || 'Could not parse playlist info');
      }

      if (data.data.type !== 'playlist') {
        setSingleVideoDetectedUrl(clean);
        throw new Error('This URL points to a single video rather than a playlist.');
      }

      setPlaylist(data.data);
      if (data.data.entries) {
        setSelectedIndices(data.data.entries.map((_, idx) => idx));
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (incomingUrl?.url) {
      setUrl(incomingUrl.url);
      fetchPlaylistForUrl(incomingUrl.url);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [incomingUrl?.nonce]);

  const handleFetchPlaylist = async (e) => {
    if (e) e.preventDefault();
    await fetchPlaylistForUrl(url);
  };

  const handlePaste = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text) setUrl(text.trim());
    } catch {
      // clipboard permission may be denied
    }
  };

  const handleFormatSwitch = (nextFormat) => {
    setFormatType(nextFormat);
    setQuality(nextFormat === 'video' ? 'Best Quality' : '320 kbps (High)');
  };

  const toggleSelectAll = () => {
    if (!playlist?.entries) return;
    if (selectedIndices.length === playlist.entries.length) {
      setSelectedIndices([]);
    } else {
      setSelectedIndices(playlist.entries.map((_, idx) => idx));
    }
  };

  const toggleSelectIndex = (idx) => {
    setSelectedIndices((prev) =>
      prev.includes(idx) ? prev.filter((i) => i !== idx) : [...prev, idx]
    );
  };

  const estimateTime = (count, format) => {
    if (count === 0) return '0s';
    const seconds = format === 'audio' ? count * 12 : count * 22;
    if (seconds < 60) return `~${seconds}s`;
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    return s > 0 ? `~${m}m ${s}s` : `~${m}m`;
  };

  const executeDownloadJobSync = async (itemUrl, onProgressUpdate) => {
    try {
      const sessionCookies = getSessionCookies();
      const res = await fetch(`${API_BASE}/api/download`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: itemUrl,
          mode: 'playlist',
          format_type: formatType,
          quality,
          ...(sessionCookies ? { cookies_txt: sessionCookies } : {}),
        }),
      });
      const data = await res.json();
      if (!data.success || !data.job_id) {
        return false;
      }

      return await new Promise((resolve) => {
        let settled = false;
        let pollTimer = null;
        const eventSource = new EventSource(`${API_BASE}/api/progress/${data.job_id}`);

        const finish = (value) => {
          if (settled) return;
          settled = true;
          eventSource.close();
          if (pollTimer) clearInterval(pollTimer);
          resolve(value);
        };

        const handleUpdate = (update) => {
          if (!update || typeof update !== 'object') return;
          if (onProgressUpdate) onProgressUpdate(update);

          if (update.status === 'completed') {
            finish(update.filename || true);
          } else if (update.status === 'error') {
            finish(false);
          }
        };

        const startPolling = () => {
          if (settled || pollTimer) return;
          pollTimer = setInterval(async () => {
            try {
              const r = await fetch(`${API_BASE}/api/jobs/${data.job_id}`);
              if (!r.ok) return;
              const payload = await r.json();
              if (payload?.job) handleUpdate(payload.job);
            } catch {
              // ignore transient poll error
            }
          }, 1000);
        };

        eventSource.addEventListener('update', (e) => {
          try {
            handleUpdate(JSON.parse(e.data));
          } catch (err) {
            console.error('SSE parse error:', err);
            startPolling();
          }
        });

        eventSource.onerror = () => {
          eventSource.close();
          startPolling();
        };
      });
    } catch (err) {
      console.error('Job error:', err);
      return false;
    }
  };

  const handleStartBatchDownload = async () => {
    if (!playlist || selectedIndices.length === 0) return;

    const orderedIndices = [...selectedIndices].sort((a, b) => a - b);
    setBatchDownloading(true);
    setElapsedSeconds(0);
    setError(null);
    setCompletedFiles({});
    setTrackStates(
      Object.fromEntries(orderedIndices.map((idx) => [idx, 'queued']))
    );

    setBatchStatus({
      total: orderedIndices.length,
      current: 0,
      completed: 0,
      failed: 0,
      currentTitle: 'Initializing batch queue...',
      itemStage: 'Queued',
      itemProgress: 0,
      itemSpeed: 'Initializing...',
      itemDownloadedBytes: 0,
      itemTotalBytes: 0,
    });

    for (let i = 0; i < orderedIndices.length; i++) {
      const trackIdx = orderedIndices[i];
      const item = playlist.entries[trackIdx];

      setTrackStates((prev) => ({ ...prev, [trackIdx]: 'downloading' }));
      setBatchStatus((prev) => ({
        ...prev,
        current: i + 1,
        currentTitle: item.title,
        itemStage: 'Starting...',
        itemProgress: 0,
        itemSpeed: 'Connecting...',
        itemDownloadedBytes: 0,
        itemTotalBytes: 0,
      }));

      const result = await executeDownloadJobSync(item.url, (update) => {
        setBatchStatus((prev) => ({
          ...prev,
          itemStage: update.stage || update.status || 'Downloading...',
          itemProgress: update.progress || 0,
          itemSpeed: update.speed || 'Downloading...',
          itemDownloadedBytes: update.downloaded_bytes || 0,
          itemTotalBytes: update.total_bytes || 0,
        }));
      });

      if (result) {
        setTrackStates((prev) => ({ ...prev, [trackIdx]: 'completed' }));
        setBatchStatus((prev) => ({ ...prev, completed: prev.completed + 1 }));
        if (typeof result === 'string') {
          setCompletedFiles((prev) => ({ ...prev, [trackIdx]: result }));
        }
      } else {
        setTrackStates((prev) => ({ ...prev, [trackIdx]: 'error' }));
        setBatchStatus((prev) => ({ ...prev, failed: prev.failed + 1 }));
      }
    }

    setBatchDownloading(false);
    if (onDownloadSuccessRef.current) onDownloadSuccessRef.current();
  };

  const handleDownloadZip = async () => {
    const filenames = Object.values(completedFiles).filter(Boolean);
    if (filenames.length === 0) return;
    setZipLoading(true);
    try {
      await downloadZipArchive(API_BASE, filenames, 'MediaVault_Playlist');
    } catch (err) {
      setError(err.message);
    } finally {
      setZipLoading(false);
    }
  };

  const filteredEntries = playlist?.entries
    ? playlist.entries
        .map((item, idx) => ({ item, idx }))
        .filter(({ item }) => {
          if (!trackFilter.trim()) return true;
          const q = trackFilter.toLowerCase();
          return (
            item.title?.toLowerCase().includes(q) ||
            item.uploader?.toLowerCase().includes(q)
          );
        })
    : [];

  return (
    <div className="w-full space-y-5">
      {/* Input Hero Card */}
      <section className="studio-panel p-5 sm:p-8">
        <div className="flex items-center gap-3 mb-5">
          <div className="p-2.5 rounded-xl bg-accent-soft text-accent border shrink-0">
            <ListVideo className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-lg sm:text-xl font-bold text-heading tracking-tight">
              Playlist Extractor &amp; Batch Queue
            </h2>
            <p className="text-xs text-muted">
              Flat-index full playlists in under a second, pick specific tracks, and export individually or as ZIP
            </p>
          </div>
        </div>

        <form onSubmit={handleFetchPlaylist} className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <input
              type="text"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="Paste Playlist URL (e.g. https://www.youtube.com/playlist?list=...)"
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
                    setPlaylist(null);
                    setError(null);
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
            disabled={loading || !url.trim()}
            className="btn-primary py-3 px-6"
          >
            {loading ? (
              <>
                <RefreshCw className="w-4 h-4 animate-spin" />
                <span>Indexing...</span>
              </>
            ) : (
              <>
                <Zap className="w-4 h-4" />
                <span>Extract Playlist</span>
              </>
            )}
          </button>
        </form>

        <p className="mt-2.5 text-[11px] text-muted">
          Requires a public/unlisted playlist URL containing <span className="font-mono-num text-body">?list=...</span> (you can filter &amp; pick tracks after indexing).
        </p>

        <ErrorRecoveryCard
          error={error}
          title="Playlist Extraction Error"
          isCloud={isCloud}
          cloudBrowserMismatch={cloudBrowserMismatch}
          onResetCloudAuth={onResetCloudAuth}
          onRetry={() => fetchPlaylistForUrl(url)}
          onOpenSettings={onOpenSettings}
          extraAction={
            singleVideoDetectedUrl && onSwitchToSingle ? (
              <button
                type="button"
                onClick={() => onSwitchToSingle(singleVideoDetectedUrl)}
                className="btn-secondary text-xs shrink-0"
              >
                <span>Open in Single Media</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            ) : null
          }
        />
      </section>

      {/* Playlist Overview & Selection Checklist */}
      {playlist && (
        <section className="studio-panel p-5 sm:p-8 space-y-5 animate-fadeIn">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5 pb-5 border-b border-subtle">
            <div className="flex items-start gap-4 min-w-0">
              {playlist.thumbnail && (
                <img
                  src={playlist.thumbnail}
                  alt={playlist.title}
                  className="hidden sm:block w-28 aspect-video object-cover rounded-xl border border-subtle shrink-0"
                />
              )}
              <div className="min-w-0">
                <span className="inline-block text-[11px] font-bold tracking-wider uppercase px-2.5 py-0.5 rounded-md bg-accent-soft text-accent border mb-1.5">
                  Playlist Indexed
                </span>
                <h3 className="text-xl sm:text-2xl font-bold text-heading leading-snug truncate">
                  {playlist.title}
                </h3>
                <p className="text-xs text-muted mt-1">
                  Creator: <span className="text-heading font-semibold">{playlist.uploader}</span> •{' '}
                  <span className="text-accent font-semibold font-mono-num">
                    {playlist.item_count} Tracks
                  </span>
                </p>
              </div>
            </div>

            {/* Global Format Controls */}
            <div className="studio-card p-3.5 space-y-2.5 shrink-0">
              <span className="block text-[10px] font-bold text-muted uppercase tracking-wider">
                Batch Format &amp; Preset
              </span>
              <div className="flex flex-wrap items-center gap-2.5">
                <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[var(--input-bg)] border border-subtle">
                  <button
                    type="button"
                    onClick={() => handleFormatSwitch('video')}
                    className={`py-1.5 px-3 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer ${
                      formatType === 'video'
                        ? 'bg-accent-soft text-heading border border-strong'
                        : 'text-muted hover:text-heading border border-transparent'
                    }`}
                  >
                    <Video className="w-3.5 h-3.5 text-accent" /> Video
                  </button>
                  <button
                    type="button"
                    onClick={() => handleFormatSwitch('audio')}
                    className={`py-1.5 px-3 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer ${
                      formatType === 'audio'
                        ? 'bg-accent-soft text-heading border border-strong'
                        : 'text-muted hover:text-heading border border-transparent'
                    }`}
                  >
                    <Music className="w-3.5 h-3.5 text-accent" /> Audio
                  </button>
                </div>

                <select
                  value={quality}
                  onChange={(e) => setQuality(e.target.value)}
                  className="select-studio text-xs py-2"
                >
                  {formatType === 'video' ? (
                    <>
                      <option value="Best Quality">Best Quality (Auto H.264/VP9)</option>
                      <option value="1080p">1080p Full HD MP4 (H.264 ★ Recommended)</option>
                      <option value="720p">720p HD MP4 (H.264)</option>
                      <option value="480p">480p SD MP4 (H.264)</option>
                    </>
                  ) : (
                    <>
                      <option value="320 kbps (High)">320 kbps MP3 (★ Recommended)</option>
                      <option value="256 kbps (Medium)">256 kbps MP3</option>
                      <option value="128 kbps (Standard)">128 kbps MP3</option>
                      <option value="M4A (AAC High)">M4A (AAC)</option>
                      <option value="WAV (Lossless)">WAV (Lossless)</option>
                    </>
                  )}
                </select>
              </div>
            </div>
          </div>

          {/* Selection & Filter Toolbar */}
          <div className="studio-card p-3.5 flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={toggleSelectAll}
                className="btn-secondary py-2 px-3 text-xs"
              >
                {selectedIndices.length === playlist.entries.length ? (
                  <>
                    <CheckSquare className="w-4 h-4 text-accent" />
                    <span>Deselect All</span>
                  </>
                ) : (
                  <>
                    <Square className="w-4 h-4 text-muted" />
                    <span>Select All ({playlist.entries.length})</span>
                  </>
                )}
              </button>

              <span className="text-xs text-muted font-mono-num">
                <strong className="text-heading">{selectedIndices.length}</strong> /{' '}
                {playlist.entries.length} selected
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-3 justify-between md:justify-end">
              <div className="relative flex-1 sm:flex-initial sm:w-56">
                <Search className="w-3.5 h-3.5 text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={trackFilter}
                  onChange={(e) => setTrackFilter(e.target.value)}
                  placeholder="Filter tracks..."
                  className="input-studio py-2 pl-9 pr-3 text-xs"
                />
              </div>

              <div className="hidden sm:block text-right text-xs">
                <span className="block text-[10px] uppercase text-muted font-semibold">Est. Time</span>
                <span className="font-bold text-heading font-mono-num inline-flex items-center gap-1">
                  <Timer className="w-3.5 h-3.5 text-accent" />
                  {estimateTime(selectedIndices.length, formatType)}
                </span>
              </div>

              <button
                type="button"
                disabled={batchDownloading || selectedIndices.length === 0}
                onClick={handleStartBatchDownload}
                className="btn-primary py-2.5 px-5 text-xs sm:text-sm"
              >
                <Download className="w-4 h-4" />
                <span>Download ({selectedIndices.length})</span>
              </button>
            </div>
          </div>

          {/* Track List */}
          <div className="space-y-2 max-h-[460px] overflow-y-auto pr-1">
            {filteredEntries.map(({ item, idx }) => {
              const isSelected = selectedIndices.includes(idx);
              const tState = trackStates[idx];
              return (
                <div
                  key={idx}
                  onClick={() => toggleSelectIndex(idx)}
                  className={`flex items-center gap-3.5 p-3 rounded-xl border transition-all cursor-pointer ${
                    isSelected
                      ? 'bg-accent-soft border-strong text-heading'
                      : 'bg-subtle border-subtle text-muted hover:bg-[var(--surface-hover)]'
                  }`}
                >
                  <span className="shrink-0">
                    {isSelected ? (
                      <CheckSquare className="w-4 h-4 text-accent" />
                    ) : (
                      <Square className="w-4 h-4 text-muted" />
                    )}
                  </span>

                  <span className="text-xs font-mono-num font-semibold text-muted w-7 shrink-0">
                    #{idx + 1}
                  </span>

                  {item.thumbnail ? (
                    <img
                      src={item.thumbnail}
                      alt={item.title}
                      className="w-16 h-10 object-cover rounded-lg bg-black/30 shrink-0 border border-subtle"
                    />
                  ) : (
                    <div className="w-16 h-10 bg-subtle rounded-lg shrink-0 flex items-center justify-center text-[10px] text-muted border border-subtle">
                      N/A
                    </div>
                  )}

                  <div className="flex-1 min-w-0">
                    <h4 className="text-sm font-semibold text-heading truncate">{item.title}</h4>
                    <p className="text-xs text-muted truncate">{item.uploader}</p>
                  </div>

                  <div className="flex items-center gap-2.5 shrink-0">
                    {tState === 'downloading' && (
                      <span className="text-[11px] font-semibold px-2 py-0.5 rounded-md bg-accent-soft text-accent inline-flex items-center gap-1">
                        <RefreshCw className="w-3 h-3 animate-spin" /> Downloading
                      </span>
                    )}
                    {tState === 'error' && (
                      <span className="text-[11px] font-semibold px-2 py-0.5 rounded-md bg-rose-500/15 text-rose-400">
                        Failed
                      </span>
                    )}

                    {item.duration > 0 && (
                      <span className="hidden sm:inline-flex text-xs text-muted items-center gap-1 font-mono-num">
                        <Clock className="w-3 h-3" /> {formatDuration(item.duration)}
                      </span>
                    )}

                    {completedFiles[idx] && (
                      <a
                        href={`${API_BASE}/api/files/download/${encodeURIComponent(completedFiles[idx])}`}
                        target="_blank"
                        rel="noreferrer"
                        onClick={(e) => e.stopPropagation()}
                        className="btn-primary py-1.5 px-3 text-[11px]"
                      >
                        <Download className="w-3 h-3" /> Save
                      </a>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Batch Progress Telemetry */}
      {batchStatus && (
        <section className="studio-panel p-5 sm:p-6 space-y-4 animate-fadeIn">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <div className="p-2.5 rounded-xl bg-accent-soft text-accent border shrink-0">
                {batchDownloading ? (
                  <RefreshCw className="w-5 h-5 animate-spin" />
                ) : (
                  <CheckCircle2 className="w-5 h-5 text-emerald-500" />
                )}
              </div>
              <div className="min-w-0">
                <h4 className="text-sm font-bold text-heading font-mono-num">
                  Track {batchStatus.current} / {batchStatus.total} • {batchStatus.itemStage || 'Processing'}
                </h4>
                <p className="text-xs text-muted truncate max-w-md">
                  <span className="text-heading font-medium">{batchStatus.currentTitle}</span>
                  {batchStatus.itemTotalBytes > 0 && (
                    <span className="ml-2 font-mono-num text-accent">
                      ({formatBytes(batchStatus.itemDownloadedBytes)} / {formatBytes(batchStatus.itemTotalBytes)})
                    </span>
                  )}
                </p>
              </div>
            </div>

            <div className="text-right shrink-0">
              <span className="font-mono-num text-xs text-muted block">{batchStatus.itemSpeed}</span>
              <span className="font-mono-num text-2xl font-extrabold gradient-text">
                {batchStatus.itemProgress || 0}%
              </span>
            </div>
          </div>

          <div className="progress-track">
            <div
              className="progress-fill"
              style={{ width: `${Math.min(100, Math.max(0, batchStatus.itemProgress || 0))}%` }}
            />
          </div>

          <div className="grid grid-cols-3 gap-3 text-xs">
            <div className="studio-card p-3">
              <span className="block text-[10px] uppercase text-muted tracking-wider">Saved</span>
              <strong className="text-emerald-500 text-sm font-bold font-mono-num">
                {batchStatus.completed}
              </strong>
            </div>

            <div className="studio-card p-3">
              <span className="block text-[10px] uppercase text-muted tracking-wider">Failed</span>
              <strong className="text-rose-400 text-sm font-bold font-mono-num">
                {batchStatus.failed}
              </strong>
            </div>

            <div className="studio-card p-3">
              <span className="block text-[10px] uppercase text-muted tracking-wider">Elapsed</span>
              <strong className="text-heading text-sm font-bold font-mono-num">
                {formatDuration(elapsedSeconds)}
              </strong>
            </div>
          </div>

          {!batchDownloading && batchStatus.completed > 0 && (
            <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex flex-col sm:flex-row items-center justify-between gap-3 text-sm animate-fadeIn">
              <div className="flex items-center gap-2.5 text-emerald-500">
                <CheckCircle2 className="w-5 h-5 shrink-0" />
                <span className="font-semibold">
                  Batch finished ({batchStatus.completed} file{batchStatus.completed > 1 ? 's' : ''} saved)
                </span>
              </div>
              <button
                type="button"
                disabled={zipLoading}
                onClick={handleDownloadZip}
                className="btn-primary py-2 px-5 text-xs"
              >
                {zipLoading ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    <span>Bundling ZIP...</span>
                  </>
                ) : (
                  <>
                    <FolderDown className="w-4 h-4" />
                    <span>Download All as ZIP ({batchStatus.completed})</span>
                  </>
                )}
              </button>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
