import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { chromium } from '@playwright/test';

const DIST_DIR = path.resolve(process.cwd(), 'dist');
const OUT_DIR = path.resolve(process.cwd(), process.argv[2] || '.screenshots');
fs.mkdirSync(OUT_DIR, { recursive: true });

const VIEWPORTS = [
  { name: '1366x650', width: 1366, height: 650 },
  { name: '1920x960', width: 1920, height: 960 },
  { name: '800x600', width: 800, height: 600 },
  { name: '768x1024', width: 768, height: 1024 },
];

const MIME_TYPES = new Map([
  ['.html', 'text/html; charset=utf-8'],
  ['.js', 'application/javascript; charset=utf-8'],
  ['.css', 'text/css; charset=utf-8'],
  ['.svg', 'image/svg+xml'],
  ['.png', 'image/png'],
  ['.json', 'application/json; charset=utf-8'],
  ['.webmanifest', 'application/manifest+json; charset=utf-8'],
]);

// Start tiny static server for dist under /mahjong/
const server = http.createServer((req, res) => {
  const pathname = decodeURIComponent((req.url || '/').split('?')[0] || '/');
  if (!pathname.startsWith('/mahjong/')) {
    res.writeHead(404);
    res.end('Not found');
    return;
  }
  const rel = pathname.slice('/mahjong/'.length) || 'index.html';
  let filePath = path.resolve(DIST_DIR, rel);
  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    filePath = path.join(DIST_DIR, 'index.html');
  }
  const ext = path.extname(filePath).toLowerCase();
  res.writeHead(200, { 'Content-Type': MIME_TYPES.get(ext) || 'application/octet-stream' });
  fs.createReadStream(filePath).pipe(res);
});

await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const { port } = server.address();
const baseUrl = `http://127.0.0.1:${port}/mahjong/`;

// Import built game logic via tsx/node? Easier: generate valid Level 7 & 8 saves inside browser via Level JSON or play!
// Wait: we can inject level slots from src/game/levels.ts directly in Node by using a tiny helper here.
const LEVELS = [
  { level: 1, name: 'Terrasse', groups: 18, hints: 5, shuffles: 3, undos: 10, rects: [[0,0,0,8,4],[1,6,2,2,2]] },
  { level: 7, name: 'Schildkröte', groups: 36, hints: 2, shuffles: 1, undos: 3, rects: [[0,2,0,12,1],[0,6,2,8,1],[0,4,4,10,1],[0,2,6,12,2],[0,4,10,10,1],[0,6,12,8,1],[0,2,14,12,1],[0,0,7,1,1],[0,26,7,2,1],[1,8,2,6,6],[2,10,4,4,4],[3,12,6,2,2],[4,13,7,1,1]] },
  { level: 8, name: 'Drachenturm', groups: 36, hints: 1, shuffles: 0, undos: 2, rects: [[0,0,0,10,7],[1,2,2,8,5],[2,4,4,6,3],[3,6,4,4,3],[4,8,5,2,2]] },
];

const ALL_FACES = [
  ...Array.from({ length: 9 }, (_, i) => ({ groupId: `man-${i + 1}`, faceId: `Man${i + 1}` })),
  ...Array.from({ length: 9 }, (_, i) => ({ groupId: `pin-${i + 1}`, faceId: `Pin${i + 1}` })),
  ...Array.from({ length: 9 }, (_, i) => ({ groupId: `sou-${i + 1}`, faceId: `Sou${i + 1}` })),
  { groupId: 'wind-east', faceId: 'Ton' },
  { groupId: 'wind-south', faceId: 'Nan' },
  { groupId: 'wind-west', faceId: 'Shaa' },
  { groupId: 'wind-north', faceId: 'Pei' },
  { groupId: 'dragon-red', faceId: 'Chun' },
  { groupId: 'dragon-green', faceId: 'Hatsu' },
  { groupId: 'dragon-white', faceId: 'Haku' },
  { groupId: 'flower', faceId: 'Flower1' },
  { groupId: 'flower', faceId: 'Flower2' },
  { groupId: 'flower', faceId: 'Flower3' },
  { groupId: 'flower', faceId: 'Flower4' },
  { groupId: 'season', faceId: 'Season1' },
  { groupId: 'season', faceId: 'Season2' },
  { groupId: 'season', faceId: 'Season3' },
  { groupId: 'season', faceId: 'Season4' },
];

function makeSaveForLevel(levelNum, status = 'playing') {
  const cfg = LEVELS.find((l) => l.level === levelNum);
  const tiles = [];
  for (const [z, sx, sy, cols, rows] of cfg.rects) {
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const idx = tiles.length;
        const f = ALL_FACES[idx % ALL_FACES.length];
        tiles.push({
          id: idx,
          x: sx + c * 2,
          y: sy + r * 2,
          z,
          groupId: f.groupId,
          faceId: f.faceId,
          removed: status === 'won',
        });
      }
    }
  }
  const stats = {};
  for (let i = 1; i <= 8; i++) {
    stats[String(i)] = {
      played: i <= levelNum ? 2 : 0,
      won: i < levelNum ? 2 : 0,
      bestTimeMs: i < levelNum ? 45000 + i * 7000 : null,
    };
  }
  return {
    schema: 1,
    currentLevel: levelNum,
    highestLevel: Math.max(levelNum, 2),
    stats,
    settings: { dimBlocked: true },
    game: {
      level: levelNum,
      seed: 12345,
      tiles,
      history: [],
      hintsLeft: cfg.hints,
      shufflesLeft: cfg.shuffles,
      undosLeft: cfg.undos,
      elapsedMs: 83000,
      status,
      countedInStats: status === 'won' || status === 'lost',
    },
  };
}

const browser = await chromium.launch({ headless: true });
const report = [];

try {
  for (const vp of VIEWPORTS) {
    const context = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
    const page = await context.newPage();

    const captureState = async (label, saveData, afterLoad) => {
      // Navigate to static asset on same origin so app's beforeunload cannot overwrite injected save
      await page.goto(`${baseUrl}favicon.svg`, { waitUntil: 'load' });
      await page.evaluate((payload) => {
        window.localStorage.setItem('mahjong:save', JSON.stringify(payload));
      }, saveData);
      await page.goto(baseUrl, { waitUntil: 'networkidle' });
      if (afterLoad) await afterLoad(page);
      await page.waitForTimeout(150);

      const metrics = await page.evaluate(() => {
        const doc = document.documentElement;
        const tiles = Array.from(document.querySelectorAll('.tile:not([hidden])'));
        const widths = tiles.map((t) => t.getBoundingClientRect().width);
        return {
          overflowX: doc.scrollWidth > doc.clientWidth,
          overflowY: doc.scrollHeight > doc.clientHeight,
          minTileW: widths.length ? Math.round(Math.min(...widths) * 10) / 10 : null,
        };
      });
      const outPath = path.join(OUT_DIR, `${label}-${vp.name}.png`);
      await page.screenshot({ path: outPath });
      report.push({ label, vp: vp.name, ...metrics });
    };

    // Level 1 (with one tile selected and a hint active to inspect badges too!)
    await captureState('level1', makeSaveForLevel(1, 'playing'), async (p) => {
      await p.getByTestId('btn-hint').click();
      const firstFree = p.locator('.tile[data-free="true"]:not(.is-hint)').first();
      if ((await firstFree.count()) > 0) {
        await firstFree.click();
      }
    });
    await captureState('level7', makeSaveForLevel(7, 'playing'));
    await captureState('level8', makeSaveForLevel(8, 'playing'));
    await captureState('menu', makeSaveForLevel(7, 'playing'), async (p) => {
      await p.getByTestId('btn-menu').click();
    });
    await captureState('won', makeSaveForLevel(1, 'won'));
    await captureState('lost', makeSaveForLevel(7, 'lost'));

    await context.close();
  }
} finally {
  await browser.close();
  await new Promise((r) => server.close(r));
}

console.log(JSON.stringify(report, null, 2));
