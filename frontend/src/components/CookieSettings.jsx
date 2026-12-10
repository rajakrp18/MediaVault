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
} from 'lucide-react';
import {
  PRODUCTION_API_URL,
  STORAGE_API_KEY,
  getDefaultApiBase,
  isRemoteBackend,
} from '../lib/api';

const BROWSERS = [
  { id: 'chrome', label: 'Google Chrome', desc: 'Most compatible' },
  { id: 'edge', label: 'Microsoft Edge', desc: 'Built-in on Windows' },
  { id: 'firefox', label: 'Mozilla Firefox', desc: 'Often avoids Chromium DB lock' },
  { id: 'brave', label: 'Brave Browser', desc: 'Chromium profile' },
  { id: 'opera', label: 'Opera', desc: 'Opera profile' },
  { id: 'chromium', label: 'Chromium', desc: 'Open source Chrome base' },
];

export default function CookieSettings({ API_BASE, onApiBaseChange, onClose }) {
  const [settings, setSettings] = useState(null);
  const [saving, setSaving] = useState(false);
  const [saveResult, setSaveResult] = useState(null);
  const [selectedBrowser, setSelectedBrowser] = useState(null);

  const [endpointInput, setEndpointInput] = useState(API_BASE);
  const [endpointNote, setEndpointNote] = useState(null);

  const remote = isRemoteBackend(API_BASE);

  useEffect(() => {
    fetch(`${API_BASE}/api/settings`)
      .then((r) => r.json())
      .then((data) => {
        setSettings(data);
        setSelectedBrowser(data.cookie_browser || null);
      })
      .catch(() => setSettings({ cookie_browser: null, cookies_file_exists: false }));
  }, [API_BASE]);

  const handleSaveCookies = async () => {
    setSaving(true);
    setSaveResult(null);
    try {
      const res = await fetch(`${API_BASE}/api/settings`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ browser: selectedBrowser }),
      });
      const data = await res.json();
      if (data.success) {
        setSaveResult({
          ok: true,
          msg: selectedBrowser
            ? `Browser cookie extraction set to ${selectedBrowser}.`
            : 'Using server-side cookies.txt whenever present.',
        });
        setSettings((prev) => ({ ...prev, cookie_browser: selectedBrowser }));
      } else {
        setSaveResult({ ok: false, msg: 'Failed to save cookie settings.' });
      }
    } catch {
      setSaveResult({ ok: false, msg: 'Could not reach backend to save settings.' });
    } finally {
      setSaving(false);
    }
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
              <h2 className="text-xl font-bold text-heading">Studio Settings &amp; Cookie Auth</h2>
              <p className="text-xs text-muted">
                Configure backend endpoint &amp; YouTube authentication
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

        {/* Section 1: Backend Endpoint Connection */}
        <div className="mb-6 studio-card p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Server className="w-4 h-4 text-accent" />
              <span className="text-xs font-bold text-heading uppercase tracking-wider">
                Backend API Endpoint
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

        {/* Cloud vs Local Cookie Notice */}
        {remote ? (
          <div className="mb-5 p-4 rounded-xl bg-accent-soft border flex items-start gap-3 text-xs sm:text-sm">
            <Info className="w-5 h-5 text-accent shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold text-heading mb-1">Running against Cloud Backend</p>
              <p className="text-body leading-relaxed">
                Browser profile cookie options (Chrome/Edge/Firefox) only work when running the backend locally. On Render, keep{' '}
                <strong className="text-heading">None (use cookies.txt)</strong> selected so the server uses{' '}
                <code className="font-mono-num">backend/cookies.txt</code>.
              </p>
            </div>
          </div>
        ) : (
          <div className="mb-5 p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/25 text-xs text-body flex items-start gap-2.5">
            <Info className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <span>
              <strong className="text-heading">Local tip:</strong> Chromium browsers lock their cookie SQLite file while open on Windows. If you see a cookie copy error, use <strong className="text-heading">cookies.txt</strong> below.
            </span>
          </div>
        )}

        {/* Section 2: Cookie Mode Selector */}
        <div className="mb-5">
          <label className="block text-xs font-bold text-muted uppercase tracking-wider mb-3">
            YouTube Cookie Source
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <button
              type="button"
              id="cookie-browser-none"
              onClick={() => setSelectedBrowser(null)}
              className={`p-3.5 rounded-xl border text-left transition-all cursor-pointer ${
                selectedBrowser === null
                  ? 'bg-accent-soft border-strong text-heading'
                  : 'bg-subtle border-subtle text-muted hover:text-heading hover:border-strong'
              }`}
            >
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 rounded-lg bg-emerald-500/15 text-emerald-500 flex items-center justify-center shrink-0">
                  <FileCheck2 className="w-4 h-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-sm text-heading">None (use cookies.txt)</p>
                  <p className="text-[11px] text-muted mt-0.5">
                    {settings?.cookies_file_exists
                      ? 'cookies.txt detected on backend'
                      : 'No cookies.txt found on backend'}
                  </p>
                </div>
                {selectedBrowser === null && (
                  <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                )}
              </div>
            </button>

            {BROWSERS.map((b) => (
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
          onClick={handleSaveCookies}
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
              <span>Save Cookie Preference</span>
            </>
          )}
        </button>

        {/* Manual cookies.txt Instructions */}
        <div className="mt-5 studio-card p-4">
          <div className="flex items-center gap-2 mb-2">
            <Info className="w-4 h-4 text-accent" />
            <span className="text-xs font-bold text-heading uppercase tracking-wider">
              Updating cookies.txt
            </span>
          </div>
          <ol className="text-xs text-muted space-y-1 list-decimal list-inside leading-relaxed">
            <li>
              Install <strong className="text-heading">&quot;Get cookies.txt LOCALLY&quot;</strong> in Chrome while signed into <strong className="text-heading">youtube.com</strong>.
            </li>
            <li>
              Export cookies and save as <code className="font-mono-num text-accent">backend/cookies.txt</code>.
            </li>
            <li>
              Keep <strong className="text-heading">&quot;None (use cookies.txt)&quot;</strong> selected above and redeploy Render if updating production cookies.
            </li>
          </ol>
        </div>
      </div>
    </div>
  );
}
