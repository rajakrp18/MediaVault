import React, { useState, useRef, useEffect } from 'react';
import {
  Layers,
  Download,
  Video,
  Music,
  RefreshCw,
  CheckCircle2,
  ClipboardPaste,
  FolderDown,
  X,
} from 'lucide-react';
import { formatBytes, downloadZipArchive, getSessionCookies } from '../lib/api';
import ErrorRecoveryCard from './ErrorRecoveryCard';

export default function BulkDownloader({
  API_BASE,
  isCloud = false,
  cloudBrowserMismatch = false,
  onResetCloudAuth,
  onOpenSettings,
  onDownloadSuccess,
}) {
  const [text, setText] = useState('');
  const [formatType, setFormatType] = useState('video');
  const [quality, setQuality] = useState('Best Quality');

  const [loading, setLoading] = useState(false);
  const [queueItems, setQueueItems] = useState([]);
  const [error, setError] = useState(null);
  const [zipLoading, setZipLoading] = useState(false);

  const onDownloadSuccessRef = useRef(onDownloadSuccess);
  useEffect(() => {
    onDownloadSuccessRef.current = onDownloadSuccess;
  }, [onDownloadSuccess]);

  const parsedUrls = text
    .split('\n')
    .map((u) => u.trim())
    .filter((u) => u.length > 0);

  const handleFormatSwitch = (nextFormat) => {
    setFormatType(nextFormat);
    setQuality(nextFormat === 'video' ? 'Best Quality' : '320 kbps (High)');
  };

  const handlePaste = async () => {
    try {
      const clip = await navigator.clipboard.readText();
      if (clip) {
        setText((prev) => (prev.trim() ? `${prev.trim()}\n${clip.trim()}` : clip.trim()));
      }
    } catch {
      // clipboard permission may be denied
    }
  };

  const executeDownloadJobSync = async (itemUrl, onUpdate) => {
    try {
      const sessionCookies = getSessionCookies();
      const res = await fetch(`${API_BASE}/api/download`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: itemUrl,
          mode: 'bulk',
          format_type: formatType,
          quality,
          ...(sessionCookies ? { cookies_txt: sessionCookies } : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success || !data.job_id) {
        return { ok: false, error: data.detail || 'Failed to queue job' };
      }

      return await new Promise((resolve) => {
        let settled = false;
        let pollTimer = null;
        const eventSource = new EventSource(`${API_BASE}/api/progress/${data.job_id}`);

        const finish = (result) => {
          if (settled) return;
          settled = true;
          eventSource.close();
          if (pollTimer) clearInterval(pollTimer);
          resolve(result);
        };

        const handleUpdate = (update) => {
          if (!update || typeof update !== 'object') return;
          onUpdate(update);

          if (update.status === 'completed') {
            finish({ ok: true, filename: update.filename, title: update.title, total_bytes: update.total_bytes });
          } else if (update.status === 'error') {
            finish({ ok: false, error: update.error || 'Download failed' });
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
      return { ok: false, error: err.message || 'Network error' };
    }
  };

  const handleStartBulk = async () => {
    if (parsedUrls.length === 0) return;

    setLoading(true);
    setError(null);

    const initialQueue = parsedUrls.map((url, idx) => ({
      id: idx,
      url,
      status: 'queued',
      stage: 'Queued',
      progress: 0,
      speed: '',
      downloadedBytes: 0,
      totalBytes: 0,
      filename: null,
      title: null,
      error: null,
    }));
    setQueueItems(initialQueue);

    for (let i = 0; i < parsedUrls.length; i++) {
      const targetUrl = parsedUrls[i];

      setQueueItems((prev) =>
        prev.map((item, idx) =>
          idx === i ? { ...item, status: 'downloading', stage: 'Connecting...', speed: 'Starting...' } : item
        )
      );

      const result = await executeDownloadJobSync(targetUrl, (update) => {
        setQueueItems((prev) =>
          prev.map((item, idx) =>
            idx === i
              ? {
                  ...item,
                  stage: update.stage || update.status || 'Downloading...',
                  progress: update.progress || 0,
                  speed: update.speed || 'Downloading...',
                  downloadedBytes: update.downloaded_bytes || 0,
                  totalBytes: update.total_bytes || 0,
                  title: update.title && update.title !== 'Initializing...' ? update.title : item.title,
                }
              : item
          )
        );
      });

      setQueueItems((prev) =>
        prev.map((item, idx) =>
          idx === i
            ? {
                ...item,
                status: result.ok ? 'completed' : 'error',
                stage: result.ok ? 'Completed' : 'Failed',
                progress: result.ok ? 100 : item.progress,
                totalBytes: result.total_bytes || item.totalBytes,
                filename: result.filename || null,
                title: result.title || item.title,
                error: result.error || null,
              }
            : item
        )
      );
    }

    setLoading(false);
    if (onDownloadSuccessRef.current) onDownloadSuccessRef.current();
  };

  const completedFilenames = queueItems
    .filter((item) => item.status === 'completed' && item.filename)
    .map((item) => item.filename);

  const completedCount = queueItems.filter((item) => item.status === 'completed').length;
  const failedCount = queueItems.filter((item) => item.status === 'error').length;
  const activeItem = queueItems.find((item) => item.status === 'downloading');

  const handleDownloadZip = async () => {
    if (completedFilenames.length === 0) return;
    setZipLoading(true);
    try {
      await downloadZipArchive(API_BASE, completedFilenames, 'MediaVault_Bulk');
    } catch (err) {
      setError(err.message);
    } finally {
      setZipLoading(false);
    }
  };

  return (
    <div className="w-full space-y-5">
      <section className="studio-panel p-5 sm:p-8">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-accent-soft text-accent border shrink-0">
              <Layers className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg sm:text-xl font-bold text-heading tracking-tight">
                Multi-Link Bulk Queue
              </h2>
              <p className="text-xs text-muted">
                Paste mixed video, audio, or direct file URLs (one per line) for sequential extraction
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 self-start sm:self-auto">
            <button
              type="button"
              onClick={handlePaste}
              className="btn-secondary py-1.5 px-3 text-xs"
            >
              <ClipboardPaste className="w-3.5 h-3.5" />
              <span>Append Clipboard</span>
            </button>
            {text && (
              <button
                type="button"
                onClick={() => {
                  setText('');
                  setQueueItems([]);
                  setError(null);
                }}
                className="btn-secondary py-1.5 px-3 text-xs"
              >
                <X className="w-3.5 h-3.5" />
                <span>Clear</span>
              </button>
            )}
          </div>
        </div>

        <div className="space-y-4">
          <textarea
            rows={6}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={`https://www.youtube.com/watch?v=...\nhttps://vimeo.com/...\nhttps://example.com/audio.mp3`}
            className="input-studio font-mono-num text-xs sm:text-sm leading-relaxed"
          />

          <p className="text-[11px] text-muted">
            Enter one full <span className="font-mono-num text-body">https://</span> URL per line (blank lines are ignored). Mix videos, audio links, or direct files.
          </p>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 pt-1">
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
                  <Video className="w-3.5 h-3.5 text-accent" /> Video (MP4)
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

            <button
              type="button"
              disabled={loading || parsedUrls.length === 0}
              onClick={handleStartBulk}
              className="btn-primary py-2.5 px-6 text-sm"
            >
              <Download className="w-4 h-4" />
              <span>
                {loading
                  ? 'Processing Queue...'
                  : `Download All (${parsedUrls.length} Link${parsedUrls.length === 1 ? '' : 's'})`}
              </span>
            </button>
          </div>
        </div>

        <ErrorRecoveryCard
          error={error}
          title="Bulk Queue Error"
          isCloud={isCloud}
          cloudBrowserMismatch={cloudBrowserMismatch}
          onResetCloudAuth={onResetCloudAuth}
          onOpenSettings={onOpenSettings}
        />
      </section>

      {/* Per-Link Live Queue Inspector */}
      {queueItems.length > 0 && (
        <section className="studio-panel p-5 sm:p-6 space-y-4 animate-fadeIn">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 text-sm font-semibold text-heading">
              {loading ? (
                <RefreshCw className="w-4 h-4 text-accent animate-spin" />
              ) : (
                <CheckCircle2 className="w-5 h-5 text-emerald-500" />
              )}
              <span>
                Queue Telemetry ({completedCount + failedCount} / {queueItems.length} processed)
              </span>
            </div>

            <div className="flex items-center gap-4 text-xs font-mono-num">
              <span className="text-emerald-500 font-semibold">{completedCount} saved</span>
              <span className="text-rose-400 font-semibold">{failedCount} failed</span>
              {activeItem && (
                <span className="text-heading font-bold">{activeItem.progress}%</span>
              )}
            </div>
          </div>

          {activeItem && (
            <div className="progress-track">
              <div
                className="progress-fill"
                style={{ width: `${Math.min(100, Math.max(0, activeItem.progress || 0))}%` }}
              />
            </div>
          )}

          <div className="space-y-2 max-h-[360px] overflow-y-auto pr-1">
            {queueItems.map((item) => (
              <div
                key={item.id}
                className="studio-card p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-mono-num text-muted shrink-0">
                      #{item.id + 1}
                    </span>
                    <span className="text-xs sm:text-sm font-medium text-heading truncate">
                      {item.title || item.url}
                    </span>
                  </div>
                  {item.title && (
                    <p className="text-[11px] text-muted font-mono-num truncate mt-0.5">{item.url}</p>
                  )}
                  {item.error && (
                    <p className="text-xs text-rose-400 mt-1">{item.error}</p>
                  )}
                </div>

                <div className="flex items-center gap-2 shrink-0 self-end sm:self-auto">
                  {item.status === 'queued' && (
                    <span className="text-[11px] px-2.5 py-1 rounded-md bg-subtle text-muted border border-subtle">
                      Queued
                    </span>
                  )}
                  {item.status === 'downloading' && (
                    <span className="text-[11px] font-mono-num px-2.5 py-1 rounded-md bg-accent-soft text-accent border inline-flex items-center gap-1.5">
                      <RefreshCw className="w-3 h-3 animate-spin" />
                      {item.progress}% • {item.totalBytes > 0 ? `${formatBytes(item.downloadedBytes)}/${formatBytes(item.totalBytes)} • ` : ''}{item.speed}
                    </span>
                  )}
                  {item.status === 'error' && (
                    <span className="text-[11px] px-2.5 py-1 rounded-md bg-rose-500/15 text-rose-400 border border-rose-500/25">
                      Failed
                    </span>
                  )}
                  {item.status === 'completed' && item.filename && (
                    <a
                      href={`${API_BASE}/api/files/download/${encodeURIComponent(item.filename)}`}
                      target="_blank"
                      rel="noreferrer"
                      className="btn-primary py-1.5 px-3 text-[11px]"
                    >
                      <Download className="w-3 h-3" /> Save
                    </a>
                  )}
                </div>
              </div>
            ))}
          </div>

          {!loading && completedFilenames.length > 0 && (
            <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex flex-col sm:flex-row items-center justify-between gap-3 text-sm">
              <span className="text-emerald-500 font-semibold">
                {completedFilenames.length} file{completedFilenames.length > 1 ? 's' : ''} ready for export
              </span>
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
                    <span>Download All as ZIP ({completedFilenames.length})</span>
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
