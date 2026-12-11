import React, { useState, useEffect } from 'react';
import {
  Globe,
  Shield,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  X,
  Info,
  Cookie,
  Server,
  FileCheck2,
  Upload,
  Trash2,
} from 'lucide-react';
import {
  PRODUCTION_API_URL,
  STORAGE_API_KEY,
  getDefaultApiBase,
  isRemoteBackend,
  getSessionCookies,
  setSessionCookies,
  isValidNetscapeCookies,
} from '../lib/api';

const BROWSERS = [
  { id: 'chrome', label: 'Google Chrome', desc: 'Most compatible (local only)' },
  { id: 'edge', label: 'Microsoft Edge', desc: 'Windows profile (local only)' },
  { id: 'firefox', label: 'Mozilla Firefox', desc: 'Avoids Chromium DB lock (local)' },
  { id: 'brave', label: 'Brave Browser', desc: 'Chromium profile (local only)' },
  { id: 'opera', label: 'Opera', desc: 'Opera profile (local only)' },
  { id: 'chromium', label: 'Chromium', desc: 'Open source base (local only)' },
];

export default function CookieSettings({
  API_BASE,
  onApiBaseChange,
  onSessionCookiesChange,
  onClose,
}) {
  const [settings, setSettings] = useState(null);
  const [saving, setSaving] = useState(false);
  const [saveResult, setSaveResult] = useState(null);
  const [selectedBrowser, setSelectedBrowser] = useState(null);

  const [sessionCookiesText, setSessionCookiesText] = useState(() => getSessionCookies());
  const [cookieValidationMsg, setCookieValidationMsg] = useState(null);

  const [endpointInput, setEndpointInput] = useState(API_BASE);
  const [endpointNote, setEndpointNote] = useState(null);

  const remote = isRemoteBackend(API_BASE) || Boolean(settings?.is_cloud);

  useEffect(() => {
    fetch(`${API_BASE}/api/settings`)
      .then((r) => r.json())
      .then((data) => {
        setSettings(data);
        setSelectedBrowser(data.cookie_browser || null);
      })
      .catch(() => setSettings({ cookie_browser: null, cookies_file_exists: false, is_cloud: isRemoteBackend(API_BASE) }));
  }, [API_BASE]);

  const handleCookieFileUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const content = await file.text();
      setSessionCookiesText(content);
      if (isValidNetscapeCookies(content)) {
        setSessionCookies(content);
        if (onSessionCookiesChange) onSessionCookiesChange(content);
        setCookieValidationMsg({ ok: true, msg: `Loaded ${file.name} into your browser session.` });
      } else {
        setCookieValidationMsg({
          ok: false,
          msg: 'This file does not look like a Netscape cookies.txt export. Make sure you used "Get cookies.txt LOCALLY".',
        });
      }
    } catch {
      setCookieValidationMsg({ ok: false, msg: 'Could not read the selected file.' });
    }
  };

  const handleSaveAll = async () => {
    setSaving(true);
    setSaveResult(null);
    setCookieValidationMsg(null);

    const trimmedSession = sessionCookiesText.trim();
    if (trimmedSession && !isValidNetscapeCookies(trimmedSession)) {
      setCookieValidationMsg({
        ok: false,
        msg: 'Session cookies must be Netscape format (tab-separated lines exported by "Get cookies.txt LOCALLY").',
      });
      setSaving(false);
      return;
    }

    setSessionCookies(trimmedSession);
    if (onSessionCookiesChange) onSessionCookiesChange(trimmedSession);

    try {
      const browserToSave = remote ? null : selectedBrowser;
      const res = await fetch(`${API_BASE}/api/settings`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ browser: browserToSave }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setSelectedBrowser(browserToSave);
        setSettings((prev) => ({ ...prev, cookie_browser: browserToSave }));
        setSaveResult({
          ok: true,
          msg: trimmedSession
            ? 'Saved your session cookies.txt (used only for your requests) and ensured server mode is cookies.txt.'
            : browserToSave
              ? `Local backend will extract cookies from ${browserToSave}.`
              : 'Server set to use cookies.txt.',
        });
      } else {
        setSaveResult({ ok: false, msg: data.detail || 'Failed to save server cookie settings.' });
      }
    } catch {
      setSaveResult({ ok: false, msg: 'Could not reach backend to save settings.' });
    } finally {
      setSaving(false);
    }
  };

  const handleClearSessionCookies = () => {
    setSessionCookiesText('');
    setSessionCookies('');
    if (onSessionCookiesChange) onSessionCookiesChange('');
    setCookieValidationMsg({ ok: true, msg: 'Cleared your browser session cookies.' });
  };

  const applyEndpoint = (nextUrl, persistOverride = true) => {
    const cleaned = nextUrl.trim().replace(/\/+$/, '');
    if (!cleaned) return;
    try {
      if (persistOverride) {
        window.localStorage.setItem(STORAGE_API_KEY, cleaned);
      } else {
        window.localStorage.removeItem(STORAGE_API_KEY);
      }
    } catch {
      // ignore storage errors
    }
    setEndpointInput(cleaned);
    setEndpointNote(`Switched endpoint to ${cleaned}`);
    if (onApiBaseChange) onApiBaseChange(cleaned);
  };

  const cloudStuckOnBrowser = remote && Boolean(settings?.cookie_browser);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ background: 'rgba(0, 0, 0, 0.72)', backdropFilter: 'blur(10px)' }}
    >
      <div className="studio-panel w-full max-w-2xl max-h-[90vh] overflow-y-auto p-6 sm:p-8 relative animate-fadeIn">
        {/* Modal Header */}
        <div className="flex items-center justify-between mb-6 pb-4 border-b border-subtle">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-accent-soft text-accent border">
              <Cookie className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-xl font-bold text-heading">Auth &amp; Studio Settings</h2>
              <p className="text-xs text-muted">
                YouTube session cookies &amp; backend API endpoint
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl hover:bg-[var(--surface-hover)] text-muted hover:text-heading transition-colors cursor-pointer"
            id="close-settings-btn"
            aria-label="Close settings"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Cloud Stuck Warning */}
        {cloudStuckOnBrowser && (
          <div className="mb-5 p-4 rounded-xl bg-amber-500/15 border border-amber-500/35 text-xs sm:text-sm space-y-2">
            <p className="font-semibold text-amber-500">
              Cloud backend currently has &quot;{settings.cookie_browser}&quot; selected — this breaks YouTube extractions on Render.
            </p>
            <p className="text-body">
              Click <strong>Save Auth Settings</strong> below to automatically reset the server back to <code className="font-mono-num">cookies.txt</code>.
            </p>
          </div>
        )}

        {/* Section 1: Session cookies.txt Upload / Paste (Works Everywhere, Best for Cloud) */}
        <div className="mb-6 studio-card p-4 sm:p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="text-xs font-bold text-heading uppercase tracking-wider">
                Your Session cookies.txt {remote ? '(Recommended Online)' : '(Optional)'}
              </span>
              <p className="text-xs text-muted mt-0.5">
                Stored only in your browser session and cleaned up immediately after each request.
              </p>
            </div>
            <label className="btn-secondary py-1.5 px-3 text-xs cursor-pointer">
              <Upload className="w-3.5 h-3.5 text-accent" />
              <span>Upload .txt</span>
              <input
                type="file"
                accept=".txt,text/plain"
                onChange={handleCookieFileUpload}
                className="hidden"
              />
            </label>
          </div>

          <textarea
            rows={4}
            value={sessionCookiesText}
            onChange={(e) => setSessionCookiesText(e.target.value)}
            placeholder={`# Netscape HTTP Cookie File\n.youtube.com\tTRUE\t/\tTRUE\t...\n(Paste exported cookies.txt content or click "Upload .txt" above)`}
            className="input-studio font-mono-num text-[11px] leading-relaxed"
          />

          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] text-muted">
              {getSessionCookies()
                ? 'Active in this browser session'
                : settings?.cookies_file_exists
                  ? 'Leave empty to use server default cookies.txt'
                  : 'No server cookies.txt detected — upload/paste above for YouTube'}
            </span>
            {sessionCookiesText.trim() && (
              <button
                type="button"
                onClick={handleClearSessionCookies}
                className="text-xs text-rose-400 hover:underline inline-flex items-center gap-1 cursor-pointer"
              >
                <Trash2 className="w-3 h-3" /> Clear
              </button>
            )}
          </div>

          {cookieValidationMsg && (
            <div
              className={`p-2.5 rounded-lg text-xs flex items-start gap-2 ${
                cookieValidationMsg.ok
                  ? 'bg-emerald-500/10 text-emerald-500 border border-emerald-500/25'
                  : 'bg-rose-500/10 text-rose-400 border border-rose-500/25'
              }`}
            >
              {cookieValidationMsg.ok ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0" />
              )}
              <span>{cookieValidationMsg.msg}</span>
            </div>
          )}
        </div>

        {/* Section 2: Cookie Mode Selector */}
        <div className="mb-5">
          <div className="flex items-center justify-between mb-3">
            <label className="text-xs font-bold text-muted uppercase tracking-wider">
              Backend Default Cookie Source
            </label>
            {remote && (
              <span className="text-[11px] text-muted">
                Desktop browsers disabled on cloud server
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <button
              type="button"
              id="cookie-browser-none"
              onClick={() => setSelectedBrowser(null)}
              className={`p-3.5 rounded-xl border text-left transition-all cursor-pointer ${
                selectedBrowser === null || remote
                  ? 'bg-accent-soft border-strong text-heading'
                  : 'bg-subtle border-subtle text-muted hover:text-heading hover:border-strong'
              }`}
            >
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 rounded-lg bg-emerald-500/15 text-emerald-500 flex items-center justify-center shrink-0">
                  <FileCheck2 className="w-4 h-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-sm text-heading">Server cookies.txt</p>
                  <p className="text-[11px] text-muted mt-0.5">
                    {settings?.cookies_file_exists
                      ? 'cookies.txt present on server'
                      : 'No cookies.txt found on server'}
                  </p>
                </div>
                {(selectedBrowser === null || remote) && (
                  <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                )}
              </div>
            </button>

            {!remote &&
              BROWSERS.map((b) => (
                <button
                  key={b.id}
                  type="button"
                  id={`cookie-browser-${b.id}`}
                  onClick={() => setSelectedBrowser(b.id)}
                  className={`p-3.5 rounded-xl border text-left transition-all cursor-pointer ${
                    selectedBrowser === b.id
                      ? 'bg-accent-soft border-strong text-heading'
                      : 'bg-subtle border-subtle text-muted hover:text-heading hover:border-strong'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-lg bg-accent-soft text-accent border flex items-center justify-center shrink-0">
                      <Globe className="w-4 h-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold text-sm text-heading">{b.label}</p>
                      <p className="text-[11px] text-muted mt-0.5">{b.desc}</p>
                    </div>
                    {selectedBrowser === b.id && (
                      <CheckCircle2 className="w-4 h-4 text-accent shrink-0" />
                    )}
                  </div>
                </button>
              ))}
          </div>
        </div>

        {saveResult && (
          <div
            className={`mb-4 p-3 rounded-xl text-xs sm:text-sm flex items-start gap-2 ${
              saveResult.ok
                ? 'bg-emerald-500/10 border border-emerald-500/30 text-emerald-500'
                : 'bg-rose-500/10 border border-rose-500/30 text-rose-400'
            }`}
          >
            {saveResult.ok ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            )}
            <span>{saveResult.msg}</span>
          </div>
        )}

        <button
          type="button"
          id="save-cookie-settings-btn"
          disabled={saving}
          onClick={handleSaveAll}
          className="btn-primary w-full py-3"
        >
          {saving ? (
            <>
              <RefreshCw className="w-4 h-4 animate-spin" />
              <span>Saving...</span>
            </>
          ) : (
            <>
              <Shield className="w-4 h-4" />
              <span>Save Auth Settings</span>
            </>
          )}
        </button>

        {/* How to export cookies.txt */}
        <div className="mt-5 studio-card p-4">
          <div className="flex items-center gap-2 mb-2">
            <Info className="w-4 h-4 text-accent" />
            <span className="text-xs font-bold text-heading uppercase tracking-wider">
              How to get cookies.txt (30 seconds)
            </span>
          </div>
          <ol className="text-xs text-muted space-y-1.5 list-decimal list-inside leading-relaxed">
            <li>
              Chrome Settings cannot export <code className="font-mono-num">cookies.txt</code> directly — install the{' '}
              <a
                href="https://chromewebstore.google.com/search/Get%20cookies.txt%20LOCALLY"
                target="_blank"
                rel="noreferrer"
                className="text-accent underline font-semibold"
              >
                &quot;Get cookies.txt LOCALLY&quot; Chrome Web Store extension
              </a>
              .
            </li>
            <li>
              Open <strong className="text-heading">youtube.com</strong> signed into your account, click the puzzle/extension icon in Chrome&apos;s toolbar, and click <strong className="text-heading">Export</strong> (saves <code className="font-mono-num">cookies.txt</code> to your Downloads folder).
            </li>
            <li>
              Click <strong className="text-heading">Upload .txt</strong> above to load that file and click <strong className="text-heading">Save Auth Settings</strong>.
            </li>
          </ol>
        </div>

        {/* Section 3: Backend Endpoint Connection (Advanced) */}
        <div className="mt-5 studio-card p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Server className="w-4 h-4 text-accent" />
              <span className="text-xs font-bold text-heading uppercase tracking-wider">
                Backend API Endpoint (Advanced)
              </span>
            </div>
            <span className="text-[11px] font-semibold px-2 py-0.5 rounded-md bg-accent-soft text-accent border">
              {remote ? 'Remote Cloud' : 'Local Host'}
            </span>
          </div>

          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={endpointInput}
              onChange={(e) => setEndpointInput(e.target.value)}
              placeholder="https://mediavault-4tn1.onrender.com"
              className="input-studio py-2 text-xs font-mono-num flex-1"
            />
            <button
              type="button"
              onClick={() => applyEndpoint(endpointInput, true)}
              className="btn-secondary py-2 px-3.5 text-xs"
            >
              Apply URL
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-[11px]">
            <button
              type="button"
              onClick={() => applyEndpoint(getDefaultApiBase(), false)}
              className="px-2.5 py-1 rounded-lg bg-subtle hover:bg-[var(--surface-hover)] border border-subtle text-muted hover:text-heading cursor-pointer"
            >
              Auto Default
            </button>
            <button
              type="button"
              onClick={() => applyEndpoint(PRODUCTION_API_URL, true)}
              className="px-2.5 py-1 rounded-lg bg-subtle hover:bg-[var(--surface-hover)] border border-subtle text-muted hover:text-heading cursor-pointer"
            >
              Render Cloud
            </button>
            <button
              type="button"
              onClick={() => applyEndpoint('http://localhost:8008', true)}
              className="px-2.5 py-1 rounded-lg bg-subtle hover:bg-[var(--surface-hover)] border border-subtle text-muted hover:text-heading cursor-pointer"
            >
              Local :8008
            </button>
            {endpointNote && <span className="text-emerald-500 font-medium">{endpointNote}</span>}
          </div>
        </div>
      </div>
    </div>
  );
}
