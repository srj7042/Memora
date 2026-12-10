import { db, generateId, type MemoraDatabase } from '../database';
import type { ProjectRecord } from '../types';

export async function listProjects(database: MemoraDatabase = db): Promise<ProjectRecord[]> {
  const all = await database.projects.orderBy('updatedAt').reverse().toArray();
  return all.sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updatedAt - a.updatedAt);
}

export async function createProject(
  name: string,
  description = '',
  database: MemoraDatabase = db
): Promise<ProjectRecord> {
  const trimmed = name.trim();
  if (!trimmed) {
    throw new Error('Project name cannot be empty.');
  }
  const now = Date.now();
  const project: ProjectRecord = {
    id: generateId(),
    name: trimmed,
    description: description.trim(),
    pinned: false,
    createdAt: now,
    updatedAt: now,
  };
  await database.projects.add(project);
  return project;
}

export async function renameProject(
  id: string,
  name: string,
  description?: string,
  database: MemoraDatabase = db
): Promise<ProjectRecord | undefined> {
  const trimmed = name.trim();
  if (!trimmed) {
    throw new Error('Project name cannot be empty.');
  }
  const existing = await database.projects.get(id);
  if (!existing) return undefined;

  const updated: ProjectRecord = {
    ...existing,
    name: trimmed,
    description: description !== undefined ? description.trim() : existing.description,
    updatedAt: Date.now(),
  };
  await database.projects.put(updated);
  return updated;
}

export async function toggleProjectPin(
  id: string,
  database: MemoraDatabase = db
): Promise<ProjectRecord | undefined> {
  const existing = await database.projects.get(id);
  if (!existing) return undefined;

  const updated: ProjectRecord = {
    ...existing,
    pinned: !existing.pinned,
    updatedAt: Date.now(),
  };
  await database.projects.put(updated);
  return updated;
}

/**
 * Deletes a project. If deleteConversations is false, conversations are unlinked (projectId = null).
 * If deleteConversations is true, all conversations, messages, and snapshots in the project are deleted.
 */
export async function deleteProject(
  id: string,
  deleteConversations = false,
  database: MemoraDatabase = db
): Promise<void> {
  await database.transaction(
    'rw',
    [database.projects, database.conversations, database.messages, database.memory_snapshots],
    async () => {
      if (deleteConversations) {
        const convs = await database.conversations.where('projectId').equals(id).toArray();
        const convIds = convs.map((c) => c.id);
        if (convIds.length > 0) {
          await database.messages.where('conversationId').anyOf(convIds).delete();
          await database.memory_snapshots.where('conversationId').anyOf(convIds).delete();
          await database.conversations.bulkDelete(convIds);
        }
        await database.memory_snapshots.where('projectId').equals(id).delete();
      } else {
        await database.conversations.where('projectId').equals(id).modify({ projectId: null });
        await database.memory_snapshots.where('projectId').equals(id).modify({ projectId: null });
      }
      await database.projects.delete(id);
    }
  );
}
