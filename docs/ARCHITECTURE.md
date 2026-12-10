# Memora AI — Architecture

## Overview

Memora AI uses a modular, local-first Manifest V3 architecture:

1. **Popup (`src/popup/`)**: Lightweight quick-action interface for active provider detection, Quick/Deep mode selection, Memorize/Drop Memory triggers, recent snapshots, and storage indicator.
2. **Dashboard (`src/dashboard/`)**: Full-page React application with lazy-loaded views (`Overview`, `Conversations`, `Projects`, `Memory Library`, `AI Providers`, `Storage Manager`, `Settings`, `Privacy`).
3. **Background Service Worker (`src/background/index.ts`)**: Stateless event-driven coordinator that initializes IndexedDB, handles tab queries, routes runtime messages, and recovers cleanly from MV3 service-worker suspension.
4. **Content Script (`src/content/index.ts`)**: Self-contained IIFE injected only on supported AI provider hostnames. Detects SPA navigation and delegates DOM extraction/insertion to provider-specific adapters.
5. **Provider Adapters (`src/adapters/`)**: Isolated per-provider modules (`chatgpt`, `claude`, `gemini`, etc.) behind a shared `ProviderAdapter` contract.
6. **Database Layer (`src/db/`)**: Normalized Dexie.js IndexedDB schema and transactional repositories.
7. **Shared Utilities (`src/shared/`)**: Typed runtime messaging, centralized error handling, and secret redaction.

## Technical Limitations of Provider Integrations

- **DOM Volatility**: ChatGPT, Claude, and Gemini update their frontend DOMs frequently. Selectors must be centralized per adapter with compatibility checks and graceful fallback states.
- **Virtualization / Lazy Rendering**: Long conversations may not render all historical DOM nodes simultaneously; incremental observation captures messages as they become accessible.
- **No Hidden Reasoning Access**: Memora AI only reads visible, accessible conversation DOM content and never attempts to bypass provider restrictions or usage limits.
- **Rich Text / ProseMirror Composers**: Destination providers use custom editors (`contenteditable` / ProseMirror / Quill). Context insertion must dispatch appropriate input events and always leave final submission to the user.
