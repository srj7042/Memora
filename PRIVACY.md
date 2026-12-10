# Memora AI — Privacy & Security

- **Local-First**: All conversation data, projects, and memory snapshots stay in your browser's IndexedDB.
- **No Mandatory Cloud or Account**: Memora AI requires no sign-up, no external API key, and no backend server.
- **Zero Telemetry**: No analytics, tracking pixels, or usage telemetry are collected.
- **Least-Privilege Permissions**: Host permissions are restricted to supported AI platforms (`chatgpt.com`, `chat.openai.com`, `claude.ai`, `gemini.google.com`). Unrelated tabs are never accessed.
- **Secret Redaction**: `src/shared/redaction.ts` scans for API keys, bearer tokens, private key blocks, and password assignments before generating transferable memory packages.
- **Full User Control**: Users can inspect real storage usage, delete individual items or projects, or permanently clear all stored data at any time.
