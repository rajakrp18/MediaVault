export const PRODUCTION_API_URL = 'https://mediavault-4tn1.onrender.com';
export const STORAGE_API_KEY = 'mediavault_api_base_override';
export const STORAGE_THEME_KEY = 'mediavault_theme';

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
