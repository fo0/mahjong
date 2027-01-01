import fs from 'node:fs';
import path from 'node:path';
import { defineConfig, type Plugin, type ResolvedConfig } from 'vite';
import { VitePWA, type ManifestOptions } from 'vite-plugin-pwa';

interface PackageJson {
  version: string;
}

function loadVersionAndNotes(rootDir: string): { version: string; notes: string[] } {
  const pkgPath = path.join(rootDir, 'package.json');
  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8')) as PackageJson;
  const version = process.env.MAHJONG_BUILD_VERSION?.trim() || pkg.version;

  let notes: unknown;
  if (process.env.MAHJONG_BUILD_NOTES) {
    notes = JSON.parse(process.env.MAHJONG_BUILD_NOTES);
  } else {
    const notesPath = path.join(rootDir, 'release-notes.json');
    const allNotes = JSON.parse(fs.readFileSync(notesPath, 'utf8')) as Record<string, unknown>;
    notes = allNotes[version];
  }

  if (
    !Array.isArray(notes) ||
    notes.length === 0 ||
    !notes.every((item) => typeof item === 'string' && item.trim().length > 0)
  ) {
    throw new Error(
      `Fehlende oder leere Release-Notes in release-notes.json für Version "${version}".`,
    );
  }

  return { version, notes };
}

function versionJsonPlugin(version: string, notes: string[]): Plugin {
  let resolvedConfig: ResolvedConfig;
  const payload = JSON.stringify({ version, notes }, null, 2) + '\n';

  return {
    name: 'mahjong-version-json',
    configResolved(config) {
      resolvedConfig = config;
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const urlPath = req.url?.split('?')[0];
        if (urlPath === '/mahjong/version.json' || urlPath === '/version.json') {
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.setHeader('Cache-Control', 'no-store');
          res.end(payload);
          return;
        }
        next();
      });
    },
    closeBundle() {
      const outDir = path.resolve(resolvedConfig.root, resolvedConfig.build.outDir);
      fs.mkdirSync(outDir, { recursive: true });
      fs.writeFileSync(path.join(outDir, 'version.json'), payload, 'utf8');
    },
  };
}

const { version: appVersion, notes: appNotes } = loadVersionAndNotes(process.cwd());

const manifestConfig = {
  id: '/mahjong/',
  name: 'Mahjong Solitaire',
  short_name: 'Mahjong',
  description: 'Klassisches Mahjong Solitaire — offline spielbar.',
  lang: 'de',
  start_url: '/mahjong/',
  scope: '/mahjong/',
  display: 'standalone',
  background_color: '#14422c',
  theme_color: '#14422c',
  launch_handler: {
    client_mode: 'focus-existing',
  },
  icons: [
    {
      src: '/mahjong/icons/icon-192.png',
      sizes: '192x192',
      type: 'image/png',
      purpose: 'any',
    },
    {
      src: '/mahjong/icons/icon-512.png',
      sizes: '512x512',
      type: 'image/png',
      purpose: 'any',
    },
    {
      src: '/mahjong/icons/icon-512-maskable.png',
      sizes: '512x512',
      type: 'image/png',
      purpose: 'maskable',
    },
  ],
} as Partial<ManifestOptions>;

export default defineConfig({
  base: '/mahjong/',
  define: {
    __APP_VERSION__: JSON.stringify(appVersion),
  },
  plugins: [
    VitePWA({
      registerType: 'prompt',
      injectRegister: null,
      manifest: manifestConfig,
      workbox: {
        cacheId: 'mahjong',
        globPatterns: ['**/*.{js,css,html,svg,png,ico,webmanifest}'],
        globIgnores: ['**/version.json'],
        cleanupOutdatedCaches: true,
        navigateFallback: 'index.html',
        navigateFallbackDenylist: [/version\.json$/],
      },
    }),
    versionJsonPlugin(appVersion, appNotes),
  ],
});
