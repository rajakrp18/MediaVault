import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

function resolveSiteUrl(isServe) {
  const custom = process.env.VITE_SITE_URL?.trim();
  if (custom) return custom.replace(/\/+$/, '');

  const vercelProd = process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim();
  if (vercelProd) return `https://${vercelProd.replace(/^https?:\/\//, '').replace(/\/+$/, '')}`;

  const vercelUrl = process.env.VERCEL_URL?.trim();
  if (vercelUrl) return `https://${vercelUrl.replace(/^https?:\/\//, '').replace(/\/+$/, '')}`;

  return isServe ? 'http://localhost:5173' : 'https://mediavault.vercel.app';
}

function seoMetadataPlugin() {
  let siteUrl = 'https://mediavault.vercel.app';
  const buildDate = new Date().toISOString().split('T')[0];

  return {
    name: 'mediavault-seo-metadata',
    configResolved(config) {
      siteUrl = resolveSiteUrl(config.command === 'serve');
    },
    transformIndexHtml(html) {
      return html
        .replaceAll('__SITE_URL__', siteUrl)
        .replaceAll('__BUILD_DATE__', buildDate);
    },
    closeBundle() {
      const distDir = path.resolve(process.cwd(), 'dist');
      const targets = ['robots.txt', 'sitemap.xml', 'llms.txt', 'llms-full.txt'];
      for (const file of targets) {
        const filePath = path.join(distDir, file);
        if (fs.existsSync(filePath)) {
          const content = fs.readFileSync(filePath, 'utf8');
          const updated = content
            .replaceAll('__SITE_URL__', siteUrl)
            .replaceAll('__BUILD_DATE__', buildDate);
          fs.writeFileSync(filePath, updated, 'utf8');
        }
      }
    },
  };
}

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    seoMetadataPlugin(),
  ],
  server: {
    port: 5173,
    strictPort: false,
  },
});
