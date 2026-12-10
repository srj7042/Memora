# Memora AI — Testing Guide

Tests are powered by **Vitest**, **jsdom**, **@testing-library/react**, and **fake-indexeddb**.

## Running Tests

```bash
npm run test:run
```

## Test Suites

- `tests/database.test.ts`: IndexedDB initialization, provider seeding, project CRUD, settings persistence, real storage calculation, and transactional `clearAllStoredData`.
- `tests/registry.test.ts`: URL detection for ChatGPT, Claude, Gemini, and rejection of unsupported/non-HTTP URLs.
- `tests/redaction.test.ts`: Redaction of API keys, bearer tokens, and password assignments.
- `tests/adapters.test.ts`: ChatGPT, Claude, and Gemini DOM extraction, code-block preservation, and compatibility checks.
- `tests/capture.test.ts`: Incremental conversation capture, duplicate message prevention, streaming updates, and `autoBackupEnabled` toggle.
- `tests/memoryEngine.test.ts`: Deterministic Quick/Deep extraction, secret redaction, and v0→v1 payload migration.
- `tests/dropMemory.test.ts`: Continuation prompt formatting and safe composer insertion across ChatGPT, Claude, and Gemini without auto-submission.
- `tests/storageAndExport.test.ts`: Retention cleanup preview/execution, pinned preservation, single-message/provider deletion, summary-preserving message stripping, JSON/Markdown/ZIP export, malformed import rejection, duplicate import prevention, and `QuotaExceededError` mapping.
