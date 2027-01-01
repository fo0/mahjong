# Mahjong Solitaire

👉 **[Mahjong installieren](https://fo0.github.io/mahjong/)**

Klassisches Mahjong Solitaire als installierbare Web-App (PWA) — werbefrei, ohne Konto, vollständig offline spielbar und mit lokalem Spielstand.

## Installation auf dem Chromebook (3 Schritte)

1. Öffne oben den Link **[Mahjong installieren](https://fo0.github.io/mahjong/)** im Chrome-Browser.
2. Klicke oben rechts in der App auf **„Installieren“** (oder auf das Installationssymbol rechts in der Adressleiste von Chrome).
3. Bestätige die Nachfrage mit **„Installieren“**. Danach erscheint Mahjong mit eigenem Symbol im App-Starter, öffnet im eigenen Fenster und funktioniert auch ohne Internet.

## Entwicklung

Voraussetzungen: Node.js 22+ und npm. Alle Skripte laufen unter Windows und Linux/Ubuntu.

```bash
npm ci
npm run dev
```

Vollständige Prüfung (Typprüfung, Unit-Tests, Produktions-Build und Playwright-E2E-Tests):

```bash
npx playwright install chromium
npm run verify
```

Einzelbefehle:

- `npm run typecheck` – TypeScript-Prüfung (`strict`)
- `npm run test:unit` – Unit-Tests (Vitest)
- `npm run build` – Produktions-Build inkl. Service Worker und `version.json`
- `npm run test:e2e` – Playwright-Tests gegen den Build

## Neue Version herausgeben

1. Versionsnummer in `package.json` erhöhen (z. B. `1.1.0`).
2. Passenden Eintrag mit den Neuerungen in `release-notes.json` ergänzen (der Build bricht ab, falls der Eintrag fehlt).
3. Lokal `npm run verify` ausführen.
4. Änderungen auf `main` committen und pushen. GitHub Actions führt `npm run verify` aus, veröffentlicht den neuen Stand auf GitHub Pages und legt automatisch das GitHub-Release `v<Version>` an.

Installierte Apps unterbrechen laufende Partien nicht selbstständig; das Update wird erst eingespielt, wenn im Menü auf **„Jetzt aktualisieren“** geklickt wird (oder nach dem Schließen aller App-Fenster beim nächsten Start).

## Herkunft der Motive & Lizenz

- Standard-Steingrafiken (`Front.svg`, Zeichen, Kreise, Bambus, Winde, Roter und Grüner Drache): [FluffyStuff/riichi-mahjong-tiles](https://github.com/FluffyStuff/riichi-mahjong-tiles) (`Regular`), **CC0 / Public Domain**.
- Eigene Ergänzungen im selben Stil: blauer Rahmen für den Weißen Drachen (`Haku.svg`) sowie die vier Blumen- (`Flower1`–`Flower4`) und vier Jahreszeiten-Motive (`Season1`–`Season4`).
- Quellcode dieses Repositories: **MIT-Lizenz** (siehe [LICENSE](LICENSE)).
