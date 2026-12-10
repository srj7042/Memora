import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import JSZip from 'jszip';
import {
  isExtensionPageSender,
  sanitizeDashboardRoute,
  validateContentProviderSender,
} from '../src/background/index';
import { MemoraDatabase } from '../src/db/database';
import {
  importArchiveFromZip,
  MAX_ZIP_ENTRIES,
  validateAndImportArchive,
} from '../src/engine/exportImport';

describe('Background Sender & Route Security', () => {
  const extId = 'memora-test-ext-id';
  const extOrigin = `chrome-extension://${extId}/`;

  beforeEach(() => {
    vi.stubGlobal('chrome', {
      runtime: {
        id: extId,
        getURL: (path = '') => `${extOrigin}${path}`,
      },
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('validates extension page senders including dashboard tabs', () => {
    expect(
      isExtensionPageSender({ id: extId, url: `${extOrigin}popup.html` } as chrome.runtime.MessageSender)
    ).toBe(true);
    expect(
      isExtensionPageSender({
        id: extId,
        url: `${extOrigin}dashboard.html#settings`,
        tab: { id: 12 } as chrome.tabs.Tab,
      } as chrome.runtime.MessageSender)
    ).toBe(true);

    expect(
      isExtensionPageSender({ id: 'other-ext', url: `${extOrigin}popup.html` } as chrome.runtime.MessageSender)
    ).toBe(false);
    expect(
      isExtensionPageSender({ id: extId, url: 'https://chatgpt.com/' } as chrome.runtime.MessageSender)
    ).toBe(false);
  });

  it('rejects content script provider spoofing or missing tab', () => {
    expect(
      validateContentProviderSender(
        { id: extId, tab: { url: 'https://chatgpt.com/c/123' } as chrome.tabs.Tab } as chrome.runtime.MessageSender,
        'chatgpt'
      ).ok
    ).toBe(true);

    expect(
      validateContentProviderSender(
        { id: extId, tab: { url: 'https://claude.ai/chat/123' } as chrome.tabs.Tab } as chrome.runtime.MessageSender,
        'chatgpt'
      ).ok
    ).toBe(false);

    expect(
      validateContentProviderSender({ id: extId } as chrome.runtime.MessageSender, 'chatgpt').ok
    ).toBe(false);

    expect(
      validateContentProviderSender(
        { id: extId, tab: { url: 'https://evil.example.com' } as chrome.tabs.Tab } as chrome.runtime.MessageSender,
        'chatgpt'
      ).ok
    ).toBe(false);
  });

  it('enforces dashboard route allow-list', () => {
    expect(sanitizeDashboardRoute('settings')).toBe('settings');
    expect(sanitizeDashboardRoute('memory-library')).toBe('memory-library');
    expect(sanitizeDashboardRoute('javascript:alert(1)')).toBeUndefined();
    expect(sanitizeDashboardRoute('../../etc/passwd')).toBeUndefined();
    expect(sanitizeDashboardRoute('')).toBeUndefined();
  });
});

describe('Archive Import & JSZip Hardening', () => {
  let testDb: MemoraDatabase;

  beforeEach(async () => {
    testDb = new MemoraDatabase(`MemoraSec_${Math.random().toString(36).slice(2)}`);
    await testDb.open();
  });

  afterEach(async () => {
    await testDb.delete();
  });

  it('skips bad provider/role, strips extra keys, sanitizes javascript URLs, and skips duplicate IDs', async () => {
    await testDb.projects.add({
      id: 'p-existing',
      name: 'Original Name',
      description: '',
      pinned: false,
      createdAt: 1000,
      updatedAt: 1000,
    });

    const archive = {
      archive_version: 1,
      exported_at: new Date().toISOString(),
      projects: [
        { id: 'p-existing', name: 'Overwritten Name' },
        { id: 'p-new', name: 'Valid Project', extraEvilKey: 'strip-me' },
      ],
      conversations: [
        { id: 'c-bad-prov', provider: 'evil-ai', title: 'Bad' },
        {
          id: 'c-js-url',
          provider: 'chatgpt',
          title: 'Valid Conv',
          url: 'javascript:alert(1)',
          extraEvilKey: 123,
        },
      ],
      messages: [
        { id: 'm-bad-role', conversationId: 'c-js-url', role: 'admin', content: 'Bad role' },
        { id: 'm-ok', conversationId: 'c-js-url', role: 'user', content: 'Safe message' },
      ],
      memory_snapshots: [],
    };

    const res = await validateAndImportArchive(JSON.stringify(archive), testDb);
    expect(res.importedProjects).toBe(1);
    expect(res.importedConversations).toBe(1);
    expect(res.importedMessages).toBe(1);
    expect(res.skippedDuplicates).toBe(1);
    expect(res.skippedInvalid).toBe(2);

    const existingProj = await testDb.projects.get('p-existing');
    expect(existingProj?.name).toBe('Original Name');

    const conv = await testDb.conversations.get('c-js-url');
    expect(conv?.url).toBe('');
    expect((conv as unknown as Record<string, unknown>).extraEvilKey).toBeUndefined();
  });

  it('rejects ZIP archives exceeding entry limits or missing memora-archive.json', async () => {
    const emptyZip = new JSZip();
    emptyZip.file('../evil.json', '{}');
    const emptyBuf = await emptyZip.generateAsync({ type: 'uint8array' });
    await expect(importArchiveFromZip(emptyBuf, testDb)).rejects.toThrow(
      'does not contain "memora-archive.json"'
    );

    const tooManyZip = new JSZip();
    for (let i = 0; i <= MAX_ZIP_ENTRIES; i += 1) {
      tooManyZip.file(`f-${i}.txt`, 'x');
    }
    const tooManyBuf = await tooManyZip.generateAsync({ type: 'uint8array' });
    await expect(importArchiveFromZip(tooManyBuf, testDb)).rejects.toThrow('too many entries');
  });
});
