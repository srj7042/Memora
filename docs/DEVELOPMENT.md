# Memora AI — Development Guide

## Prerequisites

- Node.js 20+ (verified on v26.13.0)
- npm 10+

## Scripts

- `npm run typecheck`: Run strict TypeScript typechecking (`tsc --noEmit`).
- `npm run build`: Typecheck and build the MV3 extension into `dist/` (runs both `vite.config.ts` and `vite.content.config.ts`).
- `npm run test:run`: Run the Vitest test suite once.
- `npm test`: Run Vitest in watch mode.

## Roadmap

1. **Phase 1 — Foundation**: MV3, React, TS, Vite, Tailwind, Dexie IndexedDB, Popup, Dashboard. *(Complete)*
2. **Phase 2 — Conversation Capture**: ChatGPT, Claude, Gemini DOM adapters & incremental backup. *(Complete)*
3. **Phase 3 — Memory Engine**: Deterministic local Quick/Deep extraction & project assignment. *(Complete)*
4. **Phase 4 — Cross-AI Transfer**: Drop Memory composer detection, context adaptation, manual fallback. *(Complete)*
5. **Phase 5 — Storage Management**: Retention cleanup, duplicate detection, JSON/Markdown/ZIP export & import. *(Complete)*
6. **Phase 6 — Hardening**: Security audit, performance profiling, compatibility & E2E verification. *(Complete)*
