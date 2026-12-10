import { describe, it, expect } from 'vitest';
import {
  buildMemoryPackage,
  CURRENT_MEMORY_SCHEMA_VERSION,
  migrateMemoryPayload,
} from '../src/engine/memoryEngine';
import type { MessageRecord } from '../src/db/types';

function makeMsg(
  role: 'user' | 'assistant',
  content: string,
  orderIndex: number
): MessageRecord {
  return {
    id: `m-${orderIndex}`,
    conversationId: 'c-1',
    externalMessageId: null,
    contentHash: `h-${orderIndex}`,
    role,
    content,
    orderIndex,
    byteSize: content.length,
    timestamp: null,
    createdAt: Date.now(),
  };
}

describe('Intelligent Memory Engine', () => {
  it('extracts structured Quick and Deep memory packages and redacts secrets', () => {
    const messages: MessageRecord[] = [
      makeMsg(
        'user',
        'We decided to use React and TypeScript with Dexie for IndexedDB. Never store api_key = "sk-proj-1234567890abcdef1234567890" in plaintext.',
        0
      ),
      makeMsg(
        'assistant',
        'Completed the database schema in src/db/database.ts. TODO: implement retention cleanup next.',
        1
      ),
    ];

    const pkg = buildMemoryPackage({
      projectName: 'Memora',
      sourceProvider: 'chatgpt',
      conversationTitle: 'Memora Architecture',
      conversationId: 'conv-1',
      messages,
      mode: 'deep',
      redactSecretsOnTransfer: true,
    });

    expect(pkg.schema_version).toBe(CURRENT_MEMORY_SCHEMA_VERSION);
    expect(pkg.technical_stack).toEqual(
      expect.arrayContaining(['TypeScript', 'React', 'Dexie', 'IndexedDB'])
    );
    expect(pkg.technical_decisions.length).toBeGreaterThan(0);
    expect(pkg.completed_tasks.length).toBeGreaterThan(0);
    expect(pkg.pending_tasks.length).toBeGreaterThan(0);
    expect(pkg.code_references).toContain('src/db/database.ts');
    expect(JSON.stringify(pkg)).not.toContain('sk-proj-1234567890');
  });

  it('migrates legacy v0 memory payloads to current schema version', () => {
    const migrated = migrateMemoryPayload({
      project: 'LegacyProj',
      conversation_summary: 'Old summary',
      next_action: 'Resume work',
    });

    expect(migrated.schema_version).toBe(CURRENT_MEMORY_SCHEMA_VERSION);
    expect(migrated.project).toBe('LegacyProj');
    expect(migrated.conversation_summary).toBe('Old summary');
    expect(migrated.completed_tasks).toEqual([]);
  });
});
