import fs from 'node:fs';
import path from 'node:path';
import { chromium } from '@playwright/test';

const OUT_DIR = path.resolve(process.cwd(), 'public/icons');
fs.mkdirSync(OUT_DIR, { recursive: true });

function standardIconSvg(size) {
  return `<!doctype html><html><body style="margin:0;padding:0;width:${size}px;height:${size}px;background:transparent;">
<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 512 512">
  <rect width="512" height="512" rx="96" fill="#14422c" />
  <rect x="136" y="88" width="256" height="352" rx="34" fill="#091f15" opacity="0.48" />
  <rect x="128" y="80" width="256" height="352" rx="34" fill="#2d6a4f" />
  <rect x="120" y="72" width="256" height="352" rx="34" fill="#d8cfbe" />
  <rect x="112" y="64" width="256" height="352" rx="32" fill="#f7f2e8" stroke="#e5dcc8" stroke-width="4" />
  <g fill="none" stroke="#b91c1c" stroke-width="24" stroke-linecap="round" stroke-linejoin="round">
    <rect x="164" y="164" width="152" height="106" rx="14" />
    <line x1="240" y1="112" x2="240" y2="366" />
  </g>
</svg>
</body></html>`;
}

function maskableIconSvg(size) {
  // Full-bleed dark baize background; tile cleanly inside central 62% safe zone
  return `<!doctype html><html><body style="margin:0;padding:0;width:${size}px;height:${size}px;background:#14422c;">
<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 512 512">
  <rect width="512" height="512" fill="#14422c" />
  <g transform="translate(86, 86) scale(0.664)">
    <rect x="136" y="88" width="256" height="352" rx="34" fill="#091f15" opacity="0.48" />
    <rect x="128" y="80" width="256" height="352" rx="34" fill="#2d6a4f" />
    <rect x="120" y="72" width="256" height="352" rx="34" fill="#d8cfbe" />
    <rect x="112" y="64" width="256" height="352" rx="32" fill="#f7f2e8" stroke="#e5dcc8" stroke-width="4" />
    <g fill="none" stroke="#b91c1c" stroke-width="26" stroke-linecap="round" stroke-linejoin="round">
      <rect x="164" y="164" width="152" height="106" rx="14" />
      <line x1="240" y1="112" x2="240" y2="366" />
    </g>
  </g>
</svg>
</body></html>`;
}

const browser = await chromium.launch({ headless: true });
try {
  const targets = [
    { file: 'icon-192.png', size: 192, html: standardIconSvg(192), omitBackground: true },
    { file: 'icon-512.png', size: 512, html: standardIconSvg(512), omitBackground: true },
    { file: 'icon-512-maskable.png', size: 512, html: maskableIconSvg(512), omitBackground: false },
  ];

  for (const target of targets) {
    const page = await browser.newPage({
      viewport: { width: target.size, height: target.size },
      deviceScaleFactor: 1,
    });
    await page.setContent(target.html);
    await page.screenshot({
      path: path.join(OUT_DIR, target.file),
      omitBackground: target.omitBackground,
    });
    await page.close();
    console.log(`Generated ${target.file}`);
  }
} finally {
  await browser.close();
}
