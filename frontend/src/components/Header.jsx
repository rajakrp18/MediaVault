import React from 'react';
import { RefreshCw, Cloud, Monitor } from 'lucide-react';

const THEMES = [
  { id: 'noir', label: 'Noir', swatch: 'linear-gradient(135deg, #09090b 50%, #e4e4e7 50%)' },
  { id: 'navy', label: 'Navy', swatch: 'linear-gradient(135deg, #071226 50%, #38bdf8 50%)' },
  { id: 'sage', label: 'Sage', swatch: 'linear-gradient(135deg, #eef2eb 50%, #2f5d43 50%)' },
  { id: 'neon', label: 'Neon', swatch: 'linear-gradient(135deg, #050711 50%, #818cf8 50%)' },
];

export default function Header({
  currentTheme,
  onThemeChange,
  engineStatus,
  engineLatency,
  isRemote,
  onRetryHealth,
}) {
  return (
    <header className="w-full max-w-6xl mx-auto pt-5 sm:pt-7 px-4 mb-5">
      <div className="studio-panel px-4 py-3.5 sm:px-6 sm:py-4 flex flex-col md:flex-row items-center justify-between gap-4">
        {/* Brand Emblem & Title */}
        <div className="flex items-center gap-3.5 w-full md:w-auto justify-between md:justify-start">
          <div className="flex items-center gap-3.5">
            <div
              className="w-11 h-11 rounded-2xl flex items-center justify-center border border-subtle shrink-0 shadow-sm"
              style={{ background: 'var(--btn-bg)', color: 'var(--btn-text)' }}
            >
              <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z" />
                <path d="M12 11v6" />
                <path d="m9.5 14.5 2.5 2.5 2.5-2.5" />
              </svg>
            </div>
            <div>
              <div className="flex items-center gap-2.5">
                <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-heading leading-none">
                  MediaVault
                </h1>
                <span className="text-[11px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-md bg-accent-soft text-accent border">
                  Studio
                </span>
              </div>
              <p className="text-xs text-muted mt-1">
                High-bitrate video, audio &amp; playlist extraction
              </p>
            </div>
          </div>
        </div>

        {/* Right Controls: Theme Swatches + Live Engine Status */}
        <div className="flex flex-wrap items-center justify-between md:justify-end gap-2.5 w-full md:w-auto">
          {/* Custom Visual Theme Switcher */}
          <div
            className="flex items-center gap-1 p-1 rounded-xl border border-subtle bg-subtle"
            role="group"
            aria-label="Theme switcher"
          >
            {THEMES.map((t) => {
              const active = currentTheme === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => onThemeChange(t.id)}
                  title={`Switch to ${t.label} theme`}
                  className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                    active
                      ? 'bg-[var(--panel-elevated)] text-heading shadow-sm border border-strong'
                      : 'text-muted hover:text-heading border border-transparent'
                  }`}
                >
                  <span
                    className="w-3 h-3 rounded-full border border-white/25 shrink-0"
                    style={{ background: t.swatch }}
                  />
                  <span>{t.label}</span>
                </button>
              );
            })}
          </div>

          {/* Live Engine Telemetry Pill */}
          {engineStatus === 'online' && (
            <div
              className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-emerald-500 text-xs font-semibold"
              title={isRemote ? 'Connected to cloud backend' : 'Connected to local backend'}
            >
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              <span>Engine Ready</span>
              <span className="inline-flex items-center gap-1 pl-1.5 border-l border-emerald-500/25 text-[11px] opacity-85 font-mono-num">
                {isRemote ? <Cloud className="w-3 h-3" /> : <Monitor className="w-3 h-3" />}
                {engineLatency ? `${engineLatency}ms` : isRemote ? 'Cloud' : 'Local'}
              </span>
            </div>
          )}

          {engineStatus === 'connecting' && (
            <div
              className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-amber-500/10 border border-amber-500/25 text-amber-400 text-xs font-semibold"
              title="Connecting to backend service..."
            >
              <RefreshCw className="w-3.5 h-3.5 animate-spin" />
              <span>{isRemote ? 'Waking Engine...' : 'Connecting...'}</span>
            </div>
          )}

          {engineStatus === 'offline' && (
            <button
              type="button"
              onClick={onRetryHealth}
              className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-400 hover:bg-rose-500/15 text-xs font-semibold transition-colors cursor-pointer"
              title="Backend unreachable — click to retry"
            >
              <span className="w-2 h-2 rounded-full bg-rose-400" />
              <span>Engine Offline</span>
              <RefreshCw className="w-3 h-3 ml-0.5" />
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
