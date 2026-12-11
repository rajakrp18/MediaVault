import React, { useState } from 'react';
import { AlertCircle, Cookie, RefreshCw, Wrench } from 'lucide-react';
import { classifyErrorRecovery } from '../lib/api';

export default function ErrorRecoveryCard({
  error,
  preview = null,
  title = 'Extraction Error',
  isCloud = false,
  cloudBrowserMismatch = false,
  onResetCloudAuth,
  onRetry,
  onOpenSettings,
  extraAction = null,
}) {
  const [fixing, setFixing] = useState(false);

  if (!error) return null;

  const recovery = classifyErrorRecovery(error, { isCloud, cloudBrowserMismatch });

  const handleFixAndRetry = async () => {
    if (!onResetCloudAuth) return;
    setFixing(true);
    try {
      const ok = await onResetCloudAuth();
      if (ok && onRetry) {
        onRetry();
      }
    } finally {
      setFixing(false);
    }
  };

  return (
    <div className="mt-4 p-4 sm:p-5 rounded-2xl bg-rose-500/10 border border-rose-500/30 space-y-3.5 animate-fadeIn">
      {preview?.thumbnail && (
        <div className="flex items-center gap-3.5 p-3 rounded-xl bg-[var(--panel-bg)] border border-subtle">
          <img
            src={preview.thumbnail}
            alt={preview.title || 'Detected video'}
            className="w-24 aspect-video object-cover rounded-lg border border-subtle shrink-0"
          />
          <div className="min-w-0">
            <span className="text-[10px] font-bold uppercase tracking-wider text-accent block">
              Link Recognized (Stream Blocked on Cloud IP)
            </span>
            <p className="text-xs sm:text-sm font-semibold text-heading truncate mt-0.5">
              {preview.title || 'YouTube Video'}
            </p>
            {preview.uploader && (
              <p className="text-xs text-muted truncate">{preview.uploader}</p>
            )}
          </div>
        </div>
      )}

      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
        <div className="flex items-start gap-3 text-rose-400">
          <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <strong className="font-semibold block text-heading text-sm">
              {recovery ? recovery.headline : title}
            </strong>
            <p className="text-xs sm:text-sm leading-relaxed text-rose-400">{error}</p>
          </div>
        </div>
        {extraAction}
      </div>

      {recovery && (
        <div className="pt-3 border-t border-rose-500/20 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <ul className="text-xs text-body space-y-1">
            {recovery.steps.map((step, i) => (
              <li key={i}>{step}</li>
            ))}
          </ul>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {recovery.kind === 'cloud_browser_stuck' && onResetCloudAuth && (
              <button
                type="button"
                disabled={fixing}
                onClick={handleFixAndRetry}
                className="btn-primary py-2 px-4 text-xs"
              >
                {fixing ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>Fixing...</span>
                  </>
                ) : (
                  <>
                    <Wrench className="w-3.5 h-3.5" />
                    <span>Switch Server to cookies.txt &amp; Retry</span>
                  </>
                )}
              </button>
            )}

            {(recovery.kind === 'needs_cookies' || recovery.kind === 'cloud_browser_stuck') &&
              onOpenSettings && (
                <button
                  type="button"
                  onClick={onOpenSettings}
                  className="btn-secondary py-2 px-3.5 text-xs"
                >
                  <Cookie className="w-3.5 h-3.5 text-accent" />
                  <span>
                    {recovery.kind === 'needs_cookies' ? 'Upload / Paste cookies.txt' : 'Open Auth Settings'}
                  </span>
                </button>
              )}
          </div>
        </div>
      )}
    </div>
  );
}
