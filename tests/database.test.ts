import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { MemoraDatabase, seedDefaultProvidersIfEmpty } from '../src/db/database';
import {
  createProject,
  deleteProject,
  listProjects,
  renameProject,
  toggleProjectPin,
} from '../src/db/repositories/projectRepo';
import { getSettings, updateSettings } from '../src/db/repositories/settingsRepo';
import { calculateStorageStats, clearAllStoredData } from '../src/db/repositories/storageRepo';

describe('MemoraDatabase & Repositories', () => {
  let testDb: MemoraDatabase;

  beforeEach(async () => {
    testDb = new MemoraDatabase(`MemoraTest_${Math.random().toString(36).slice(2)}`);
    await testDb.open();
  });

  afterEach(async () => {
    await testDb.delete();
  });

  it('seeds default AI providers once', async () => {
    await seedDefaultProvidersIfEmpty(testDb);
    await seedDefaultProvidersIfEmpty(testDb);
    const providers = await testDb.provider_connections.toArray();
    expect(providers.map((p) => p.provider).sort()).toEqual(['chatgpt', 'claude', 'gemini']);
  });

  it('creates, renames, pins, and deletes projects', async () => {
    const p1 = await createProject('Lexora', 'AI legal assistant', testDb);
    const p2 = await createProject('YOLO_Attend', 'Attendance CV', testDb);

    let list = await listProjects(testDb);
    expect(list).toHaveLength(2);

    await toggleProjectPin(p1.id, testDb);
    list = await listProjects(testDb);
    expect(list[0]?.id).toBe(p1.id);
    expect(list[0]?.pinned).toBe(true);

    const renamed = await renameProject(p2.id, 'YOLO_Attend_v2', undefined, testDb);
    expect(renamed?.name).toBe('YOLO_Attend_v2');

    await deleteProject(p1.id, false, testDb);
    list = await listProjects(testDb);
    expect(list).toHaveLength(1);
    expect(list[0]?.id).toBe(p2.id);
  });

  it('persists and merges settings updates', async () => {
    const initial = await getSettings(testDb);
    expect(initial.storageBudgetMb).toBe(100);
    expect(initial.autoBackupEnabled).toBe(true);

    const updated = await updateSettings({ storageBudgetMb: 250, autoSummaryEnabled: true }, testDb);
    expect(updated.storageBudgetMb).toBe(250);
    expect(updated.autoSummaryEnabled).toBe(true);
    expect(updated.autoBackupEnabled).toBe(true);
  });

  it('calculates real storage stats and clears all data transactionally', async () => {
    await createProject('Sirius', 'Voice assistant', testDb);
    const before = await calculateStorageStats(testDb);
    expect(before.projectCount).toBe(1);
    expect(before.totalBytes).toBeGreaterThan(0);

    await clearAllStoredData(testDb);
    const after = await calculateStorageStats(testDb);
    expect(after.projectCount).toBe(0);
    expect(after.conversationCount).toBe(0);
    expect(after.messageCount).toBe(0);
    expect(after.snapshotCount).toBe(0);
    expect(after.totalBytes).toBe(0);
  });
});
