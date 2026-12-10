import React, { useEffect, useState } from 'react';
import { FolderKanban, Plus, Pin, Trash2, Pencil, Check, X } from 'lucide-react';
import { db } from '../../db/database';
import {
  createProject,
  deleteProject,
  listProjects,
  renameProject,
  toggleProjectPin,
} from '../../db/repositories/projectRepo';
import type { ProjectRecord } from '../../db/types';

export default function ProjectsView(): React.JSX.Element {
  const [projects, setProjects] = useState<ProjectRecord[]>([]);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  async function load() {
    setLoading(true);
    try {
      const list = await listProjects(db);
      setProjects(list);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await createProject(name, description, db);
      setName('');
      setDescription('');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create project.');
    }
  }

  async function handleRename(id: string) {
    setError(null);
    try {
      await renameProject(id, editingName, undefined, db);
      setEditingId(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to rename project.');
    }
  }

  async function handlePin(id: string) {
    await toggleProjectPin(id, db);
    await load();
  }

  async function handleDelete(id: string) {
    await deleteProject(id, false, db);
    await load();
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-semibold tracking-tight">Projects</h2>
        <p className="text-sm text-[#9AA4B2] mt-1">
          Organize conversations and memory snapshots dynamically by project.
        </p>
      </div>

      <form
        onSubmit={(e) => void handleCreate(e)}
        className="rounded-xl bg-[#12161C] border border-white/10 p-4 flex flex-col sm:flex-row gap-3"
      >
        <input
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="New project name (e.g. Lexora, YOLO_Attend)..."
          className="flex-1 px-3 py-2 rounded-lg bg-[#0B0D10] border border-white/10 text-sm text-[#F4F7FA] placeholder:text-[#9AA4B2]/60 focus:outline-none focus:border-[#42D4F5]"
        />
        <input
          type="text"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Optional description..."
          className="flex-1 px-3 py-2 rounded-lg bg-[#0B0D10] border border-white/10 text-sm text-[#F4F7FA] placeholder:text-[#9AA4B2]/60 focus:outline-none focus:border-[#42D4F5]"
        />
        <button
          type="submit"
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-[#42D4F5] hover:bg-[#5ce0fc] text-[#0B0D10] font-semibold text-sm transition-colors cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          Create Project
        </button>
      </form>

      {error && (
        <div className="rounded-lg bg-red-500/10 border border-red-500/30 px-3 py-2 text-xs text-red-200">
          {error}
        </div>
      )}

      {loading ? (
        <div className="rounded-xl bg-[#12161C] border border-white/10 p-8 text-center text-sm text-[#9AA4B2]">
          Loading projects...
        </div>
      ) : projects.length === 0 ? (
        <div className="rounded-xl bg-[#12161C] border border-white/10 p-10 text-center space-y-2">
          <FolderKanban className="w-7 h-7 text-[#9AA4B2]/60 mx-auto" />
          <p className="text-sm font-medium">No projects created yet</p>
          <p className="text-xs text-[#9AA4B2]">
            Create a project above to group related AI conversations and memory snapshots.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {projects.map((project) => (
            <div
              key={project.id}
              className="rounded-xl bg-[#12161C] border border-white/10 p-4 flex items-start justify-between gap-3"
            >
              <div className="min-w-0 flex-1">
                {editingId === project.id ? (
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={editingName}
                      onChange={(e) => setEditingName(e.target.value)}
                      className="flex-1 px-2.5 py-1 rounded bg-[#0B0D10] border border-[#42D4F5] text-sm text-[#F4F7FA] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => void handleRename(project.id)}
                      className="p-1.5 rounded bg-[#42D4F5]/15 text-[#42D4F5] cursor-pointer"
                      aria-label="Save project name"
                    >
                      <Check className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingId(null)}
                      className="p-1.5 rounded bg-white/5 text-[#9AA4B2] cursor-pointer"
                      aria-label="Cancel rename"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ) : (
                  <h3 className="text-sm font-semibold truncate">{project.name}</h3>
                )}
                {project.description && (
                  <p className="text-xs text-[#9AA4B2] mt-1 line-clamp-2">{project.description}</p>
                )}
                <p className="text-[11px] text-[#9AA4B2]/70 mt-2">
                  Updated {new Date(project.updatedAt).toLocaleDateString()}
                </p>
              </div>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => void handlePin(project.id)}
                  className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                    project.pinned
                      ? 'text-[#42D4F5] bg-[#42D4F5]/15'
                      : 'text-[#9AA4B2] hover:bg-white/5'
                  }`}
                  title={project.pinned ? 'Unpin project' : 'Pin project'}
                >
                  <Pin className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEditingId(project.id);
                    setEditingName(project.name);
                  }}
                  className="p-1.5 rounded-lg text-[#9AA4B2] hover:text-[#F4F7FA] hover:bg-white/5 transition-colors cursor-pointer"
                  title="Rename project"
                >
                  <Pencil className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => void handleDelete(project.id)}
                  className="p-1.5 rounded-lg text-[#9AA4B2] hover:text-red-400 hover:bg-red-500/10 transition-colors cursor-pointer"
                  title="Delete project"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
