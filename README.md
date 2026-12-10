# Memora AI

**Never lose a conversation. Continue anywhere.**

Memora AI is a privacy-first, local-only Chrome Extension (Manifest V3) that captures, organizes, summarizes, exports, and transfers AI conversation context across ChatGPT, Claude, Gemini, and other supported AI platforms.

## Status: MVP Complete (Phases 1–6)

- Manifest V3 extension (`popup.html`, `dashboard.html`, `background.js`, `content.js`)
- React + TypeScript (strict) + Vite + Tailwind CSS dark-first UI
- Normalized IndexedDB database via Dexie.js (`projects`, `conversations`, `messages`, `memory_snapshots`, `provider_connections`, `settings`, `exports_metadata`)
- ChatGPT, Claude, and Gemini DOM adapters with debounced `MutationObserver` incremental backup
- Deterministic local Quick/Deep Memory Engine with secret redaction and schema migration
- Cross-AI Drop Memory composer insertion + manual clipboard fallback
- Storage Manager with real UTF-8 byte measurements, retention cleanup, targeted deletion, and JSON/Markdown/ZIP export & import

## Build & Load in Chrome

```bash
npm install
npm run build
```

1. Open `chrome://extensions` in Chrome.
2. Enable **Developer mode**.
3. Click **Load unpacked** and select the `dist/` directory.

## Architecture

![Memora AI Architecture](./docs/architecture-diagram.jpg)

## Documentation

- [ARCHITECTURE.md](./docs/ARCHITECTURE.md)
- [DATABASE.md](./docs/DATABASE.md)
- [PRIVACY.md](./docs/PRIVACY.md)
- [DEVELOPMENT.md](./docs/DEVELOPMENT.md)
- [TESTING.md](./docs/TESTING.md)

## License

Licensed under the [GNU Affero General Public License v3.0 (AGPL-3.0)](./LICENSE).
