# Memora AI — Database Design

Memora AI stores all data locally in IndexedDB (`MemoraAIDatabase`) using Dexie.js.

## Schema Version: `1`

### Tables

| Table | Primary Key | Key Indexes | Purpose |
| :--- | :--- | :--- | :--- |
| `projects` | `id` | `name`, `pinned`, `createdAt`, `updatedAt` | User-created project groupings |
| `conversations` | `id` | `projectId`, `provider`, `externalConversationId`, `[provider+externalConversationId]`, `updatedAt` | Conversation metadata & measured byte size |
| `messages` | `id` | `conversationId`, `contentHash`, `[conversationId+orderIndex]` | Deduplicated original messages |
| `memory_snapshots` | `id` | `conversationId`, `projectId`, `mode`, `sourceProvider`, `pinned`, `createdAt` | Structured Quick/Deep memory packages |
| `provider_connections` | `provider` | `adapterStatus`, `lastSeenAt` | Supported provider adapter status |
| `settings` | `key` | `updatedAt` | Persisted `AppSettings` |
| `exports_metadata` | `id` | `format`, `scope`, `targetId`, `createdAt` | Export audit metadata |

## Design Rules

- Original messages and derived `memory_snapshots` are stored separately to avoid duplicating full conversation text.
- Deletions run inside Dexie `rw` transactions to clean up associated messages, snapshots, and project references without leaving orphaned records.
- Storage metrics are computed from actual UTF-8 byte sizes (`TextEncoder`) and `navigator.storage.estimate()`.
