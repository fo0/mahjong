import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { chromium, expect, test, type Page } from '@playwright/test';

const MIME_TYPES = new Map<string, string>([
  ['.html', 'text/html; charset=utf-8'],
  ['.js', 'application/javascript; charset=utf-8'],
  ['.mjs', 'application/javascript; charset=utf-8'],
  ['.css', 'text/css; charset=utf-8'],
  ['.svg', 'image/svg+xml'],
  ['.png', 'image/png'],
  ['.ico', 'image/x-icon'],
  ['.json', 'application/json; charset=utf-8'],
  ['.webmanifest', 'application/manifest+json; charset=utf-8'],
]);

async function playMatchingPairs(page: Page, maxPairs: number): Promise<number> {
  let played = 0;
  for (let i = 0; i < maxPairs; i += 1) {
    const pair = await page.evaluate(() => {
      const freeButtons = Array.from(
        document.querySelectorAll<HTMLButtonElement>('.tile[data-free="true"]:not([hidden])'),
      );
      const byGroup = new Map<string, string>();
      for (const btn of freeButtons) {
        const group = btn.dataset.group;
        const id = btn.dataset.tileId;
        if (!group || !id) continue;
        const matchId = byGroup.get(group);
        if (matchId) {
          return [matchId, id] as [string, string];
        }
        byGroup.set(group, id);
      }
      return null;
    });

    if (!pair) {
      break;
    }

    await page.locator(`.tile[data-tile-id="${pair[0]}"]`).click();
    await page.locator(`.tile[data-tile-id="${pair[1]}"]`).click();
    played += 1;
  }
  return played;
}

async function waitForSwController(page: Page): Promise<void> {
  await page.evaluate(async () => {
    if (!('serviceWorker' in navigator)) return;
    await navigator.serviceWorker.ready;
  });
  const hasController = await page.evaluate(() => navigator.serviceWorker.controller !== null);
  if (!hasController) {
    await page.reload({ waitUntil: 'networkidle' });
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready;
    });
  }
  await expect
    .poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null), {
      timeout: 15_000,
    })
    .toBe(true);
}

function startSwitchableServer(initialDir: string): Promise<{
  port: number;
  setDir(nextDir: string): void;
  close(): Promise<void>;
}> {
  let currentDir = path.resolve(initialDir);
  const server = http.createServer((req, res) => {
    const pathname = decodeURIComponent((req.url || '/').split('?')[0] || '/');
    if (pathname === '/' || pathname === '/mahjong') {
      res.writeHead(302, { Location: '/mahjong/' });
      res.end();
      return;
    }
    if (!pathname.startsWith('/mahjong/')) {
      res.writeHead(404);
      res.end('Not found');
      return;
    }
    const rel = pathname.slice('/mahjong/'.length) || 'index.html';
    let filePath = path.resolve(currentDir, rel);
    if (!filePath.startsWith(currentDir)) {
      res.writeHead(403);
      res.end('Forbidden');
      return;
    }
    if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
      if (rel.includes('.')) {
        res.writeHead(404);
        res.end('Not found');
        return;
      }
      filePath = path.join(currentDir, 'index.html');
    }
    const ext = path.extname(filePath).toLowerCase();
    const headers: Record<string, string> = {
      'Content-Type': MIME_TYPES.get(ext) || 'application/octet-stream',
    };
    if (filePath.endsWith('version.json') || filePath.endsWith('sw.js')) {
      headers['Cache-Control'] = 'no-store';
    }
    res.writeHead(200, headers);
    fs.createReadStream(filePath).pipe(res);
  });

  return new Promise((resolve, reject) => {
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      if (!addr || typeof addr === 'string') {
        reject(new Error('Could not determine server port'));
        return;
      }
      resolve({
        port: addr.port,
        setDir(nextDir: string) {
          currentDir = path.resolve(nextDir);
        },
        close() {
          return new Promise<void>((resClose) => server.close(() => resClose()));
        },
      });
    });
  });
}

test.describe('Mahjong Solitaire E2E', () => {
  test('plays Level 1 to victory and advances to Level 2', async ({ page }) => {
    await page.goto('./');
    await expect(page.getByTestId('hud-level')).toContainText('Stufe 1 · Terrasse');
    await expect(page.getByTestId('hud-tiles')).toHaveText('36 Steine');

    const cleared = await playMatchingPairs(page, 18);
    expect(cleared).toBe(18);

    const wonDialog = page.getByTestId('dialog-won');
    await expect(wonDialog).toBeVisible();
    await expect(page.getByTestId('btn-next-level')).toHaveText('Weiter zu Stufe 2');
    await expect(page.getByTestId('btn-retry-level')).toHaveText('Stufe 1 nochmal');

    await page.getByTestId('btn-next-level').click();
    await expect(wonDialog).toBeHidden();
    await expect(page.getByTestId('hud-level')).toContainText('Stufe 2 · Brücke');
    await expect(page.getByTestId('hud-tiles')).toHaveText('48 Steine');
  });

  test('defeat on Level 2 offers step down to Level 1, while Level 1 omits it', async ({ page }) => {
    await page.goto('./');
    await playMatchingPairs(page, 18);
    await page.getByTestId('btn-next-level').click();
    await expect(page.getByTestId('hud-level')).toContainText('Stufe 2');

    // Give up on Level 2 via menu + confirmation
    await page.getByTestId('btn-menu').click();
    await page.getByTestId('btn-menu-give-up').click();
    await expect(page.getByTestId('dialog-confirm-give-up')).toBeVisible();
    await page.getByTestId('btn-confirm-give-up').click();

    await expect(page.getByTestId('dialog-lost')).toBeVisible();
    await expect(page.getByTestId('btn-retry-level')).toHaveText('Stufe 2 nochmal');
    await expect(page.getByTestId('btn-previous-level')).toHaveText('Eine Stufe runter');

    await page.getByTestId('btn-previous-level').click();
    await expect(page.getByTestId('hud-level')).toContainText('Stufe 1 · Terrasse');

    // Give up on Level 1 -> "Eine Stufe runter" must not appear
    await page.getByTestId('btn-menu').click();
    await page.getByTestId('btn-menu-give-up').click();
    await page.getByTestId('btn-confirm-give-up').click();

    await expect(page.getByTestId('dialog-lost')).toBeVisible();
    await expect(page.getByTestId('btn-retry-level')).toHaveText('Stufe 1 nochmal');
    await expect(page.getByTestId('btn-previous-level')).toHaveCount(0);
  });

  test('reloading mid-game and with open won dialog preserves state without double-counting stats', async ({
    page,
  }) => {
    await page.goto('./');
    const played = await playMatchingPairs(page, 2);
    expect(played).toBe(2);
    await expect(page.getByTestId('hud-tiles')).toHaveText('32 Steine');

    const saveBeforeReload = await page.evaluate(() => window.localStorage.getItem('mahjong:save'));
    expect(saveBeforeReload).toBeTruthy();

    await page.reload();
    await expect(page.getByTestId('hud-tiles')).toHaveText('32 Steine');
    const saveAfterReload = await page.evaluate(() => window.localStorage.getItem('mahjong:save'));
    expect(JSON.parse(saveAfterReload!).game.history.length).toBe(2);

    // Finish Level 1
    await playMatchingPairs(page, 16);
    await expect(page.getByTestId('dialog-won')).toBeVisible();

    const statsAfterWin = await page.evaluate(() => {
      const parsed = JSON.parse(window.localStorage.getItem('mahjong:save') || '{}');
      return parsed.stats?.['1'];
    });
    expect(statsAfterWin.played).toBe(1);
    expect(statsAfterWin.won).toBe(1);

    // Reload with open won dialog -> dialog stays open, stats NOT double counted
    await page.reload();
    await expect(page.getByTestId('dialog-won')).toBeVisible();
    const statsAfterWonReload = await page.evaluate(() => {
      const parsed = JSON.parse(window.localStorage.getItem('mahjong:save') || '{}');
      return parsed.stats?.['1'];
    });
    expect(statsAfterWonReload.played).toBe(1);
    expect(statsAfterWonReload.won).toBe(1);
  });

  test('deleting profile removes only mahjong: keys and preserves foreign keys', async ({ page }) => {
    await page.goto('./');
    await page.evaluate(() => {
      window.localStorage.setItem('otherproject:sentinel', 'preserve-me');
    });
    await playMatchingPairs(page, 2);
    await expect(page.getByTestId('hud-tiles')).toHaveText('32 Steine');

    await page.getByTestId('btn-menu').click();
    await page.getByTestId('btn-delete-profile').click();
    const confirmDialog = page.getByTestId('dialog-confirm-delete-profile');
    await expect(confirmDialog).toBeVisible();
    await expect(confirmDialog).toContainText('Stufe');
    await expect(confirmDialog).toContainText('Statistik');
    await expect(confirmDialog).toContainText('laufende Spiel');

    await page.getByTestId('btn-confirm-delete-profile').click();
    await expect(page.getByTestId('hud-level')).toContainText('Stufe 1');
    await expect(page.getByTestId('hud-tiles')).toHaveText('36 Steine');

    const sentinel = await page.evaluate(() =>
      window.localStorage.getItem('otherproject:sentinel'),
    );
    expect(sentinel).toBe('preserve-me');
  });

  test('updates from Build A to Build B only on user click and preserves game state', async ({
    browser,
  }) => {
    const tmpBase = fs.mkdtempSync(path.join(os.tmpdir(), 'mahjong-update-e2e-'));
    const buildADir = path.join(tmpBase, 'build-a');
    const buildBDir = path.join(tmpBase, 'build-b');
    fs.cpSync(path.resolve(process.cwd(), 'dist'), buildADir, { recursive: true });

    // Create authentic Build B using Vite build with bumped test version
    const buildResult = spawnSync(
      process.execPath,
      [path.resolve(process.cwd(), 'node_modules/vite/bin/vite.js'), 'build', '--outDir', buildBDir],
      {
        cwd: process.cwd(),
        env: {
          ...process.env,
          MAHJONG_BUILD_VERSION: '9.9.9',
          MAHJONG_BUILD_NOTES: JSON.stringify(['Playwright Update-Test erfolgreich']),
        },
        encoding: 'utf8',
      },
    );
    expect(buildResult.status, buildResult.stderr).toBe(0);

    const server = await startSwitchableServer(buildADir);
    const context = await browser.newContext({ viewport: { width: 1366, height: 650 } });
    const page = await context.newPage();

    try {
      const url = `http://127.0.0.1:${server.port}/mahjong/`;
      await page.goto(url, { waitUntil: 'networkidle' });
      await waitForSwController(page);

      // Make 2 moves in Build A
      const moved = await playMatchingPairs(page, 2);
      expect(moved).toBe(2);
      await expect(page.getByTestId('hud-tiles')).toHaveText('32 Steine');

      const pkgVersion = (JSON.parse(fs.readFileSync('package.json', 'utf8')) as { version: string })
        .version;

      // Switch server to Build B
      server.setDir(buildBDir);

      // Open Menu and check for updates
      await page.getByTestId('btn-menu').click();
      await expect(page.getByTestId('installed-version')).toContainText(pkgVersion);
      await page.getByTestId('btn-check-updates').click();

      await expect(page.getByTestId('update-status')).toContainText('Version 9.9.9 verfügbar', {
        timeout: 20_000,
      });
      await expect(page.getByTestId('update-status')).toContainText(
        'Playwright Update-Test erfolgreich',
      );
      await expect(page.getByTestId('btn-apply-update')).toBeVisible();
      await expect(page.getByTestId('menu-update-badge')).toBeVisible();

      // Plain reload without clicking "Jetzt aktualisieren" must NOT activate Build B
      await page.reload({ waitUntil: 'networkidle' });
      await page.getByTestId('btn-menu').click();
      await expect(page.getByTestId('installed-version')).toContainText(pkgVersion);
      await expect(page.getByTestId('btn-apply-update')).toBeVisible({ timeout: 15_000 });

      // Click "Jetzt aktualisieren" -> activates Build B and preserves 32-tile game state
      await Promise.all([
        page.waitForEvent('load'),
        page.getByTestId('btn-apply-update').click(),
      ]);

      await expect(page.locator('.toast-container')).toContainText('Aktualisiert auf Version 9.9.9');
      await expect(page.getByTestId('hud-tiles')).toHaveText('32 Steine');

      await page.getByTestId('btn-menu').click();
      await expect(page.getByTestId('installed-version')).toContainText('9.9.9');
    } finally {
      await context.close();
      await server.close();
      fs.rmSync(tmpBase, { recursive: true, force: true });
    }
  });

  test('starts completely when reloaded offline', async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 1366, height: 650 } });
    const page = await context.newPage();
    const pageErrors: Error[] = [];
    page.on('pageerror', (err) => pageErrors.push(err));

    try {
      await page.goto('http://127.0.0.1:4173/mahjong/', { waitUntil: 'networkidle' });
      await waitForSwController(page);

      // Go offline and reload
      await context.setOffline(true);
      await page.reload({ waitUntil: 'domcontentloaded' });

      await expect(page.getByTestId('hud-level')).toContainText('Stufe 1 · Terrasse');
      await expect(page.locator('.tile:not([hidden])')).toHaveCount(36);

      // Ensure tile images actually loaded from offline precache
      await expect
        .poll(async () =>
          page.evaluate(() => {
            const imgs = Array.from(document.querySelectorAll<HTMLImageElement>('.tile img'));
            return imgs.length > 0 && imgs.every((img) => img.complete && img.naturalWidth > 0);
          }),
        )
        .toBe(true);

      expect(pageErrors).toHaveLength(0);
    } finally {
      await context.close();
    }
  });

  test('is installable (empty Page.getInstallabilityErrors) and excludes version.json from sw.js', async () => {
    // Verify sw.js never precaches version.json
    const swContent = fs.readFileSync(path.resolve(process.cwd(), 'dist/sw.js'), 'utf8');
    expect(swContent).not.toContain('version.json');

    const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mahjong-pwa-profile-'));
    const context = await chromium.launchPersistentContext(userDataDir, {
      headless: true,
      viewport: { width: 1366, height: 650 },
    });

    try {
      const page = context.pages()[0] ?? (await context.newPage());
      await page.goto('http://127.0.0.1:4173/mahjong/', { waitUntil: 'networkidle' });
      await waitForSwController(page);

      const cdp = await context.newCDPSession(page);
      const result = (await cdp.send('Page.getInstallabilityErrors')) as {
        installabilityErrors: Array<{ errorId: string; errorArguments: unknown[] }>;
      };

      expect(result.installabilityErrors).toEqual([]);
    } finally {
      await context.close();
      fs.rmSync(userDataDir, { recursive: true, force: true });
    }
  });

  test('fits without scrollbars, hides install button without prompt, and keeps tiles >= 40px wide across target viewports and levels 1, 7, 8', async ({
    page,
  }) => {
    const viewports = [
      { width: 1366, height: 650 },
      { width: 1920, height: 960 },
      { width: 800, height: 600 },
      { width: 768, height: 1024 },
    ];

    const levelRects: Record<number, { count: number; rects: number[][] }> = {
      1: { count: 36, rects: [[0,0,0,8,4],[1,6,2,2,2]] },
      7: { count: 144, rects: [[0,2,0,12,1],[0,6,2,8,1],[0,4,4,10,1],[0,2,6,12,2],[0,4,10,10,1],[0,6,12,8,1],[0,2,14,12,1],[0,0,7,1,1],[0,26,7,2,1],[1,8,2,6,6],[2,10,4,4,4],[3,12,6,2,2],[4,13,7,1,1]] },
      8: { count: 144, rects: [[0,0,0,10,7],[1,2,2,8,5],[2,4,4,6,3],[3,6,4,4,3],[4,8,5,2,2]] },
    };

    for (const levelNum of [1, 7, 8]) {
      const def = levelRects[levelNum]!;
      const tiles = [];
      for (const [z, sx, sy, cols, rows] of def.rects) {
        for (let r = 0; r < rows!; r += 1) {
          for (let c = 0; c < cols!; c += 1) {
            tiles.push({
              id: tiles.length,
              x: sx! + c * 2,
              y: sy! + r * 2,
              z: z!,
              groupId: 'man-1',
              faceId: 'Man1',
              removed: false,
            });
          }
        }
      }
      const stats: Record<string, { played: number; won: number; bestTimeMs: null }> = {};
      for (let i = 1; i <= 8; i += 1) {
        stats[String(i)] = { played: 0, won: 0, bestTimeMs: null };
      }
      const savePayload = {
        schema: 1,
        currentLevel: levelNum,
        highestLevel: levelNum,
        stats,
        settings: { dimBlocked: true },
        game: {
          level: levelNum,
          seed: 77,
          tiles,
          history: [],
          hintsLeft: 1,
          shufflesLeft: 0,
          undosLeft: 2,
          elapsedMs: 0,
          status: 'playing',
          countedInStats: false,
        },
      };

      await page.goto('./favicon.svg');
      await page.evaluate((payload) => {
        window.localStorage.setItem('mahjong:save', JSON.stringify(payload));
      }, savePayload);
      await page.goto('./');
      await expect(page.locator('.tile:not([hidden])')).toHaveCount(def.count);
      await expect(page.getByTestId('btn-topbar-install')).toBeHidden();

      for (const vp of viewports) {
        await page.setViewportSize(vp);
        await page.waitForTimeout(100);
        const check = await page.evaluate(() => {
          const doc = document.documentElement;
          const visibleTiles = Array.from(
            document.querySelectorAll<HTMLElement>('.tile:not([hidden])'),
          );
          const minWidth = Math.min(...visibleTiles.map((t) => t.getBoundingClientRect().width));
          const sample = visibleTiles[0]!.getBoundingClientRect();
          return {
            overflowX: doc.scrollWidth > doc.clientWidth,
            overflowY: doc.scrollHeight > doc.clientHeight,
            minWidth,
            ratio: sample.width / sample.height,
          };
        });
        expect(check.overflowX, `L${levelNum} overflowX at ${vp.width}x${vp.height}`).toBe(false);
        expect(check.overflowY, `L${levelNum} overflowY at ${vp.width}x${vp.height}`).toBe(false);
        expect(
          check.minWidth,
          `L${levelNum} minWidth at ${vp.width}x${vp.height}`,
        ).toBeGreaterThanOrEqual(40);
        expect(check.ratio).toBeCloseTo(0.75, 1);
      }
    }
  });
});
