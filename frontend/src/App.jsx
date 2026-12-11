import React, { useState, useEffect, useCallback } from 'react';
import Header from './components/Header';
import SingleDownloader from './components/SingleDownloader';
import PlaylistExtractor from './components/PlaylistExtractor';
import BulkDownloader from './components/BulkDownloader';
import FileLibrary from './components/FileLibrary';
import CookieSettings from './components/CookieSettings';
import UserGuide from './components/UserGuide';

import {
  Video,
  ListVideo,
  Layers,
  FolderDown,
  ShieldCheck,
  Zap,
  Globe,
  Settings,
  AlertTriangle,
  Cloud,
  CheckCircle2,
  BookOpen,
  RefreshCw,
} from 'lucide-react';
import {
  getApiBase,
  isRemoteBackend,
  getSessionCookies,
  STORAGE_THEME_KEY,
} from './lib/api';

const VALID_THEMES = ['noir', 'navy', 'sage', 'neon'];

export default function App() {
  const [activeTab, setActiveTab] = useState('single');
  const [libraryRefreshTrigger, setLibraryRefreshTrigger] = useState(0);
  const [libraryCount, setLibraryCount] = useState(null);

  const [theme, setTheme] = useState(() => {
    const saved = typeof window !== 'undefined' ? window.localStorage.getItem(STORAGE_THEME_KEY) : null;
    return saved && VALID_THEMES.includes(saved) ? saved : 'noir';
  });

  const [apiBase, setApiBase] = useState(() => getApiBase());
  const [showSettings, setShowSettings] = useState(false);

  const [engineStatus, setEngineStatus] = useState('connecting');
  const [engineLatency, setEngineLatency] = useState(null);
  const [cookieBrowser, setCookieBrowser] = useState(null);
  const [cookiesFileExists, setCookiesFileExists] = useState(true);
  const [backendIsCloud, setBackendIsCloud] = useState(false);
  const [sessionCookies, setSessionCookiesState] = useState(() => getSessionCookies());
  const [resettingCloudAuth, setResettingCloudAuth] = useState(false);
  const [bannerDismissed, setBannerDismissed] = useState(false);

  const [handoffUrl, setHandoffUrl] = useState({ target: null, url: '', nonce: 0 });

  const isRemote = isRemoteBackend(apiBase) || backendIsCloud;
  const cloudBrowserMismatch = isRemote && Boolean(cookieBrowser);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    try {
      window.localStorage.setItem(STORAGE_THEME_KEY, theme);
    } catch {
      // ignore storage errors
    }
  }, [theme]);

  const runHealthCheck = useCallback(async (signal) => {
    const startedAt = performance.now();
    const timeoutMs = isRemoteBackend(apiBase) ? 65000 : 8000;
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

    const onParentAbort = () => controller.abort();
    if (signal) {
      if (signal.aborted) {
        clearTimeout(timeoutId);
        return;
      }
      signal.addEventListener('abort', onParentAbort, { once: true });
    }

    try {
      const healthRes = await fetch(`${apiBase}/api/health`, { signal: controller.signal });
      clearTimeout(timeoutId);

      if (!healthRes.ok) {
        throw new Error(`HTTP ${healthRes.status}`);
      }

      const healthData = await healthRes.json();
      const latency = Math.max(1, Math.round(performance.now() - startedAt));
      setEngineLatency(latency);
      setEngineStatus('online');
      setBackendIsCloud(Boolean(healthData?.is_cloud));

      const [settingsRes, filesRes] = await Promise.allSettled([
        fetch(`${apiBase}/api/settings`, { signal: controller.signal }),
        fetch(`${apiBase}/api/files`, { signal: controller.signal }),
      ]);

      if (settingsRes.status === 'fulfilled' && settingsRes.value.ok) {
        const sData = await settingsRes.value.json();
        setCookieBrowser(sData.cookie_browser || null);
        setCookiesFileExists(Boolean(sData.cookies_file_exists));
        if (typeof sData.is_cloud === 'boolean') {
          setBackendIsCloud(sData.is_cloud);
        }
      }

      if (filesRes.status === 'fulfilled' && filesRes.value.ok) {
        const fData = await filesRes.value.json();
        if (fData.success && Array.isArray(fData.files)) {
          setLibraryCount(fData.files.length);
        }
      }
    } catch (err) {
      clearTimeout(timeoutId);
      if (err?.name === 'AbortError' && signal?.aborted) return;
      setEngineStatus('offline');
      setEngineLatency(null);
    } finally {
      if (signal) {
        signal.removeEventListener('abort', onParentAbort);
      }
    }
  }, [apiBase]);

  const retryBackendStatus = useCallback(() => {
    setEngineStatus('connecting');
    runHealthCheck();
  }, [runHealthCheck]);

  const resetCloudCookieBrowser = useCallback(async () => {
    setResettingCloudAuth(true);
    try {
      const res = await fetch(`${apiBase}/api/settings`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ browser: null }),
      });
      if (res.ok) {
        setCookieBrowser(null);
        await runHealthCheck();
        return true;
      }
      return false;
    } catch {
      return false;
    } finally {
      setResettingCloudAuth(false);
    }
  }, [apiBase, runHealthCheck]);

  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => {
      runHealthCheck(controller.signal);
    }, 0);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [runHealthCheck]);

  const handleDownloadSuccess = useCallback(() => {
    setLibraryRefreshTrigger((prev) => prev + 1);
    fetch(`${apiBase}/api/files`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.success && Array.isArray(data.files)) {
          setLibraryCount(data.files.length);
        }
      })
      .catch(() => {});
  }, [apiBase]);

  const handleOpenInTab = useCallback((targetTab, url) => {
    setHandoffUrl({ target: targetTab, url, nonce: Date.now() });
    setActiveTab(targetTab);
  }, []);

  const hasSessionCookies = Boolean(sessionCookies && sessionCookies.trim());
  const hasAuthConfigured =
    hasSessionCookies || (!cloudBrowserMismatch && (Boolean(cookieBrowser) || cookiesFileExists));

  let authPillLabel = 'Configure Auth';
  if (cloudBrowserMismatch) {
    authPillLabel = `Fix Auth: ${cookieBrowser}`;
  } else if (hasSessionCookies) {
    authPillLabel = 'Auth: Your cookies.txt';
  } else if (cookieBrowser) {
    authPillLabel = `Auth: ${cookieBrowser}`;
  } else if (cookiesFileExists) {
    authPillLabel = isRemote ? 'Auth: Server cookies.txt' : 'Auth: cookies.txt';
  }

  return (
    <div className="min-h-screen flex flex-col justify-between pb-10">
      <div>
        <Header
          currentTheme={theme}
          onThemeChange={setTheme}
          engineStatus={engineStatus}
          engineLatency={engineLatency}
          isRemote={isRemote}
          onRetryHealth={retryBackendStatus}
        />

        <main className="w-full max-w-6xl mx-auto px-4 space-y-5">
          {/* Primary Workspace Navigation Bar */}
          <div className="studio-panel p-2 flex flex-wrap gap-2 justify-between items-center">
            <nav className="flex flex-wrap gap-1.5" aria-label="Workspace modes">
              <button
                type="button"
                id="tab-single"
                onClick={() => setActiveTab('single')}
                className={`nav-pill ${activeTab === 'single' ? 'active' : ''}`}
              >
                <Video className="w-4 h-4" />
                <span>Single Media</span>
              </button>

              <button
                type="button"
                id="tab-playlist"
                onClick={() => setActiveTab('playlist')}
                className={`nav-pill ${activeTab === 'playlist' ? 'active' : ''}`}
              >
                <ListVideo className="w-4 h-4" />
                <span>Playlist</span>
              </button>

              <button
                type="button"
                id="tab-bulk"
                onClick={() => setActiveTab('bulk')}
                className={`nav-pill ${activeTab === 'bulk' ? 'active' : ''}`}
              >
                <Layers className="w-4 h-4" />
                <span>Bulk Links</span>
              </button>

              <button
                type="button"
                id="tab-library"
                onClick={() => setActiveTab('library')}
                className={`nav-pill ${activeTab === 'library' ? 'active' : ''}`}
              >
                <FolderDown className="w-4 h-4" />
                <span>Library</span>
                {libraryCount !== null && libraryCount > 0 && (
                  <span
                    className={`text-[11px] font-mono-num px-1.5 py-0.5 rounded-md ${
                      activeTab === 'library'
                        ? 'bg-black/20 text-current'
                        : 'bg-accent-soft text-accent'
                    }`}
                  >
                    {libraryCount}
                  </span>
                )}
              </button>
            </nav>

            {/* Guide + Studio & Cookie Auth Settings Triggers */}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  const el = document.getElementById('online-guide');
                  if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
                }}
                title="Jump to Online User Guide & FAQ"
                className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border border-subtle bg-subtle text-muted hover:text-heading hover:border-strong transition-all cursor-pointer"
              >
                <BookOpen className="w-3.5 h-3.5 shrink-0" />
                <span>Guide</span>
              </button>

              <button
                type="button"
                id="open-settings-btn"
                onClick={() => setShowSettings(true)}
                title="Backend connection & YouTube cookie authentication"
                className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold border transition-all cursor-pointer ${
                  hasAuthConfigured
                    ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-500 hover:bg-emerald-500/15'
                    : 'bg-amber-500/10 border-amber-500/35 text-amber-500 hover:bg-amber-500/15'
                }`}
              >
                {hasAuthConfigured ? (
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                ) : (
                  <Settings className="w-3.5 h-3.5 shrink-0" />
                )}
                <span>{authPillLabel}</span>
              </button>
            </div>
          </div>

          {/* Cold-start Banner while Remote Cloud Engine Wakes */}
          {engineStatus === 'connecting' && isRemote && (
            <div className="studio-card px-4 py-3 flex items-center justify-between gap-3 text-xs sm:text-sm animate-fadeIn">
              <div className="flex items-center gap-2.5 text-body">
                <Cloud className="w-4 h-4 text-accent shrink-0 animate-pulse" />
                <span>
                  <strong className="text-heading">Waking cloud backend</strong> — Render free instances spin down when idle and usually respond within 40–60 seconds.
                </span>
              </div>
            </div>
          )}

          {/* Cloud Server Stuck on Desktop Browser Mode Banner */}
          {engineStatus === 'online' && cloudBrowserMismatch && (
            <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/35 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs sm:text-sm animate-fadeIn">
              <div className="flex items-start sm:items-center gap-2.5 text-amber-500">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 sm:mt-0" />
                <span>
                  <strong>Action needed:</strong> The cloud server is currently set to read desktop <code className="font-mono-num">{cookieBrowser}</code> cookies, which do not exist on Render. Switch it back to <code className="font-mono-num">cookies.txt</code> to extract YouTube videos.
                </span>
              </div>
              <button
                type="button"
                disabled={resettingCloudAuth}
                onClick={resetCloudCookieBrowser}
                className="btn-primary py-2 px-4 text-xs shrink-0"
              >
                {resettingCloudAuth ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>Switching...</span>
                  </>
                ) : (
                  <span>Switch Server to cookies.txt</span>
                )}
              </button>
            </div>
          )}

          {/* Contextual Warning Only When Online & No Cookies Found */}
          {engineStatus === 'online' && !cloudBrowserMismatch && !hasAuthConfigured && !bannerDismissed && (
            <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-between gap-3 text-xs sm:text-sm animate-fadeIn">
              <div
                className="flex items-center gap-2.5 text-amber-500 cursor-pointer flex-1"
                onClick={() => setShowSettings(true)}
              >
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>
                  <strong>No YouTube cookies active</strong> — YouTube extractions may hit bot checks until you upload/paste <code className="font-mono-num">cookies.txt</code> in Auth Settings.
                </span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowSettings(true)}
                  className="text-xs font-semibold text-amber-500 border border-amber-500/35 px-3 py-1.5 rounded-lg hover:bg-amber-500/20 transition-colors cursor-pointer"
                >
                  Open Auth
                </button>
                <button
                  type="button"
                  onClick={() => setBannerDismissed(true)}
                  className="text-xs text-muted hover:text-heading px-2 py-1 cursor-pointer"
                  aria-label="Dismiss cookie warning"
                >
                  Dismiss
                </button>
              </div>
            </div>
          )}

          {/* Active Workspace View */}
          <div>
            {activeTab === 'single' && (
              <SingleDownloader
                API_BASE={apiBase}
                isCloud={isRemote}
                cloudBrowserMismatch={cloudBrowserMismatch}
                onResetCloudAuth={resetCloudCookieBrowser}
                onOpenSettings={() => setShowSettings(true)}
                onDownloadSuccess={handleDownloadSuccess}
                onSwitchToPlaylist={(url) => handleOpenInTab('playlist', url)}
                incomingUrl={handoffUrl.target === 'single' ? handoffUrl : null}
              />
            )}
            {activeTab === 'playlist' && (
              <PlaylistExtractor
                API_BASE={apiBase}
                isCloud={isRemote}
                cloudBrowserMismatch={cloudBrowserMismatch}
                onResetCloudAuth={resetCloudCookieBrowser}
                onOpenSettings={() => setShowSettings(true)}
                onDownloadSuccess={handleDownloadSuccess}
                onSwitchToSingle={(url) => handleOpenInTab('single', url)}
                incomingUrl={handoffUrl.target === 'playlist' ? handoffUrl : null}
              />
            )}
            {activeTab === 'bulk' && (
              <BulkDownloader
                API_BASE={apiBase}
                isCloud={isRemote}
                cloudBrowserMismatch={cloudBrowserMismatch}
                onResetCloudAuth={resetCloudCookieBrowser}
                onOpenSettings={() => setShowSettings(true)}
                onDownloadSuccess={handleDownloadSuccess}
              />
            )}
            {activeTab === 'library' && (
              <FileLibrary
                key={libraryRefreshTrigger}
                API_BASE={apiBase}
                onLibraryChanged={(count) => setLibraryCount(count)}
              />
            )}
          </div>
        </main>
      </div>

      {/* Online User Guide & FAQ */}
      <UserGuide />

      {/* Compact Studio Capability Footer */}
      <footer className="w-full max-w-6xl mx-auto px-4 mt-8">
        <div className="studio-panel p-5 sm:p-6">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5 pb-5 border-b border-subtle">
            <div className="flex items-start gap-3">
              <div className="p-2 rounded-xl bg-accent-soft text-accent border shrink-0">
                <Zap className="w-4 h-4" />
              </div>
              <div>
                <h4 className="text-sm font-semibold text-heading">FFmpeg Stream Merging</h4>
                <p className="text-xs text-muted mt-0.5 leading-relaxed">
                  High-bitrate 4K MP4 merging and 320 kbps MP3 conversion with embedded ID3 cover art.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3">
              <div className="p-2 rounded-xl bg-accent-soft text-accent border shrink-0">
                <Globe className="w-4 h-4" />
              </div>
              <div>
                <h4 className="text-sm font-semibold text-heading">1,000+ Supported Sources</h4>
                <p className="text-xs text-muted mt-0.5 leading-relaxed">
                  Works across YouTube, Vimeo, X/Twitter, TikTok, SoundCloud, and direct media URLs.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3">
              <div className="p-2 rounded-xl bg-accent-soft text-accent border shrink-0">
                <ShieldCheck className="w-4 h-4" />
              </div>
              <div>
                <h4 className="text-sm font-semibold text-heading">Private Ad-Free Workspace</h4>
                <p className="text-xs text-muted mt-0.5 leading-relaxed">
                  Zero trackers or popups, with real-time SSE telemetry and one-click ZIP archiving.
                </p>
              </div>
            </div>
          </div>

          <div className="pt-4 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-muted">
            <span>MediaVault Studio • FastAPI + yt-dlp + React</span>
            <span className="font-mono-num truncate max-w-full">
              Endpoint: {apiBase}
            </span>
          </div>
        </div>
      </footer>

      {/* Settings & Cookie Auth Modal */}
      {showSettings && (
        <CookieSettings
          key={apiBase}
          API_BASE={apiBase}
          onSessionCookiesChange={(val) => setSessionCookiesState(val)}
          onApiBaseChange={(nextBase) => {
            setApiBase(nextBase);
            setEngineStatus('connecting');
          }}
          onClose={() => {
            setShowSettings(false);
            setSessionCookiesState(getSessionCookies());
            runHealthCheck();
          }}
        />
      )}
    </div>
  );
}
