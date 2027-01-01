# AGENTS.md

## Befehle

- `npm run dev` – lokaler Entwicklungsserver unter `/mahjong/`
- `npm run typecheck` – TypeScript-Typprüfung (`tsc --noEmit`)
- `npm run test:unit` – Vitest Unit-Tests (`tests/unit/`)
- `npm run build` – Produktions-Build in `dist/` (inkl. `sw.js`, `manifest.webmanifest`, `version.json`)
- `npm run test:e2e` – Playwright-Tests gegen `dist/`
- `npm run verify` – vollständige Kette (`typecheck` → `test:unit` → `build` → `test:e2e`)

Alle npm-Skripte müssen unter Windows und Ubuntu laufen (keine Unix-Shell-Befehle wie `cp`/`rm -rf`, keine vorangestellten Umgebungsvariablen).

## Wichtige Invarianten

- **Gemeinsamer Ursprung `fo0.github.io`:** Alle Projekte unter dieser Domain teilen sich `localStorage` und Cache Storage. Ausschließlich Schlüssel mit Präfix `mahjong:` lesen/löschen und eigene Caches (`workbox.cacheId = 'mahjong'`) nutzen — niemals `localStorage.clear()` aufrufen.
- **Update-Steuerung:** Service Worker läuft mit `registerType: "prompt"`. Updates werden niemals automatisch mitten im Spiel aktiviert, sondern nur über „Jetzt aktualisieren“ im Menü (oder beim nächsten Start nach dem Schließen aller Fenster). `version.json` darf nie in den Offline-Cache und wird immer mit `cache: "no-store"` geladen.
- **Veröffentlichung:** Jede neue Version braucht eine erhöhte Version in `package.json` **und** einen passenden Eintrag in `release-notes.json` (der Build prüft dies). Ein Push auf `main` veröffentlicht auf Pages und erstellt das GitHub-Release `v<Version>`, falls das Tag fehlt.
- **Spielstand-Schema (`mahjong:save`):** Bei jeder Strukturänderung am Spielstand `CURRENT_SCHEMA` in `src/storage/save.ts` erhöhen und eine verlustfreie Umwandlung älterer Schemas ergänzen — ältere Spielstände nie verwerfen.
- **Architektur:** `src/game/` bleibt frei von DOM, `window` und Browser-Speicher.
