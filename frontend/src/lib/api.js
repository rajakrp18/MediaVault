export const PRODUCTION_API_URL = 'https://mediavault-4tn1.onrender.com';
export const STORAGE_API_KEY = 'mediavault_api_base_override';
export const STORAGE_THEME_KEY = 'mediavault_theme';
export const STORAGE_SESSION_COOKIES_KEY = 'mediavault_session_cookies';

export function getSessionCookies() {
  if (typeof window === 'undefined') return '';
  try {
    return window.sessionStorage.getItem(STORAGE_SESSION_COOKIES_KEY) || '';
  } catch {
    return '';
  }
}

export function setSessionCookies(cookiesText) {
  if (typeof window === 'undefined') return;
  try {
    const clean = (cookiesText || '').trim();
    if (clean) {
      window.sessionStorage.setItem(STORAGE_SESSION_COOKIES_KEY, clean);
    } else {
      window.sessionStorage.removeItem(STORAGE_SESSION_COOKIES_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

export function isValidNetscapeCookies(text) {
  const clean = (text || '').trim();
  if (!clean) return false;
  const lines = clean.split(/\r?\n/).filter((l) => l.trim() && !l.trim().startsWith('#'));
  return lines.some((l) => l.split('\t').length >= 6);
}

export function classifyErrorRecovery(errorMsg, { isCloud = false, cloudBrowserMismatch = false } = {}) {
  const msg = (errorMsg || '').toLowerCase();

  if (cloudBrowserMismatch || (msg.includes('could not find') && msg.includes('cookie'))) {
    return {
      kind: 'cloud_browser_stuck',
      headline: 'Cloud backend is set to local browser cookies',
      steps: [
        'A desktop browser profile (like Chrome) cannot be read inside a remote cloud server.',
        'Click "Switch Server to cookies.txt" below, then retry your link.',
      ],
    };
  }

  if (
    msg.includes('authentication') ||
    msg.includes('not a bot') ||
    msg.includes('bot detection') ||
    msg.includes('sign in') ||
    msg.includes('cookies')
  ) {
    return {
      kind: 'needs_cookies',
      headline: isCloud
        ? 'YouTube requires session cookies for this cloud request'
        : 'YouTube requires browser authentication',
      steps: isCloud
        ? [
            '1. Chrome Settings has no export option — install the "Get cookies.txt LOCALLY" extension from the Chrome Web Store while signed into youtube.com.',
            '2. Click the extension on youtube.com -> Export -> saves cookies.txt to your Downloads folder.',
            '3. Click "Upload / Paste cookies.txt" and pick that file (stays in your browser session only).',
          ]
        : [
            '1. Open Auth Settings and choose Firefox / Edge / Chrome (or export cookies.txt).',
            '2. If your browser locks its cookie file while open, use cookies.txt instead.',
          ],
    };
  }

  if (msg.includes('unavailable') || msg.includes('removed') || msg.includes('region')) {
    return {
      kind: 'unavailable',
      headline: 'Video unavailable on source platform',
      steps: [
        'Verify that this exact link opens and plays in a regular incognito browser tab.',
        'Deleted, age-restricted, member-only, or private videos cannot be fetched without valid access cookies.',
      ],
    };
  }

  return null;
}

function isLocalHostname(hostname) {
  if (!hostname) return false;
  if (hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]') return true;
  if (/^192\.168\.\d+\.\d+$/.test(hostname) || /^10\.\d+\.\d+\.\d+$/.test(hostname)) return true;
  return false;
}

export function getDefaultApiBase() {
  const envUrl = import.meta.env.VITE_API_BASE_URL;
  if (envUrl && envUrl.trim()) {
    return envUrl.trim().replace(/\/+$/, '');
  }
  if (typeof window !== 'undefined' && isLocalHostname(window.location.hostname)) {
    return `${window.location.protocol}//${window.location.hostname}:8008`;
  }
  return PRODUCTION_API_URL;
}

export function getApiBase() {
  if (typeof window !== 'undefined') {
    const override = window.localStorage.getItem(STORAGE_API_KEY);
    if (override && override.trim()) {
      return override.trim().replace(/\/+$/, '');
    }
  }
  return getDefaultApiBase();
}

export function isRemoteBackend(apiBase) {
  try {
    const u = new URL(apiBase);
    return !isLocalHostname(u.hostname);
  } catch {
    return false;
  }
}

export function formatDuration(secs) {
  if (!secs || Number.isNaN(secs)) return '0:00';
  const total = Math.floor(secs);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) {
    return `${h}:${m < 10 ? '0' : ''}${m}:${s < 10 ? '0' : ''}${s}`;
  }
  return `${m}:${s < 10 ? '0' : ''}${s}`;
}

export function formatBytes(bytes) {
  if (!bytes || bytes <= 0) return '0 B';
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(0)} KB`;
  }
  if (bytes < 1024 * 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function formatCompactNumber(num) {
  if (!num || Number.isNaN(num)) return null;
  if (num >= 1_000_000_000) return `${(num / 1_000_000_000).toFixed(1)}B`;
  if (num >= 1_000_000) return `${(num / 1_000_000).toFixed(1)}M`;
  if (num >= 1_000) return `${(num / 1_000).toFixed(1)}K`;
  return String(num);
}

export async function downloadZipArchive(apiBase, filenames, zipLabel = 'MediaVault_Selection') {
  const res = await fetch(`${apiBase}/api/files/download-zip`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ filenames }),
  });

  if (!res.ok) {
    let detail = 'Failed to create ZIP archive';
    try {
      const errJson = await res.json();
      detail = errJson.detail || detail;
    } catch {
      // ignore non-json error body
    }
    throw new Error(detail);
  }

  const blob = await res.blob();
  const blobUrl = window.URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.style.display = 'none';
  a.href = blobUrl;
  a.download = `${zipLabel}_${filenames.length}_items.zip`;
  document.body.appendChild(a);
  a.click();
  window.URL.revokeObjectURL(blobUrl);
  document.body.removeChild(a);
}
