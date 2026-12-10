import { describe, it, expect } from 'vitest';
import { chatgptAdapter } from '../src/adapters/chatgpt';
import { claudeAdapter } from '../src/adapters/claude';
import { geminiAdapter } from '../src/adapters/gemini';
import { formatDropMemoryPrompt } from '../src/engine/promptFormatter';
import type { MemorySnapshotRecord } from '../src/db/types';

function makeSnapshot(): MemorySnapshotRecord {
  return {
    id: 'snap-1',
    schemaVersion: 1,
    conversationId: 'conv-1',
    projectId: null,
    mode: 'deep',
    sourceProvider: 'chatgpt',
    title: 'Auth Refactor',
    pinned: false,
    byteSize: 500,
    createdAt: Date.now(),
    updatedAt: Date.now(),
    payload: {
      schema_version: 1,
      project: 'Lexora',
      source_provider: 'chatgpt',
      conversation_title: 'Auth Refactor',
      conversation_id: 'conv-1',
      conversation_summary: 'Refactored session handling.',
      project_context: ['Using FastAPI backend'],
      technical_decisions: [{ decision: 'Use HttpOnly cookies', confirmed: true }],
      technical_stack: ['Python', 'FastAPI'],
      completed_tasks: ['Updated login endpoint'],
      pending_tasks: ['Add refresh token rotation'],
      known_bugs: [{ description: 'Token expiry edge case', status: 'open' }],
      constraints: ['Must not store JWT in localStorage'],
      user_instructions: [],
      code_references: ['src/auth.py'],
      assumptions: [],
      unresolved_questions: [],
      last_discussed_topic: 'Refresh token rotation',
      next_action: 'Add refresh token rotation',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    },
  };
}

describe('Drop Memory & Composer Insertion', () => {
  it('formats continuation prompt with memory package and next action', () => {
    const prompt = formatDropMemoryPrompt(makeSnapshot(), 'claude', 'deep');
    expect(prompt).toContain('You are continuing an existing conversation');
    expect(prompt).toContain('Project: Lexora');
    expect(prompt).toContain('Add refresh token rotation');
    expect(prompt).toContain('Token expiry edge case');
  });

  it('inserts context into ChatGPT, Claude, and Gemini composers without auto-submitting', () => {
    const cgDoc = new DOMParser().parseFromString(
      '<main><div id="prompt-textarea" contenteditable="true"></div></main>',
      'text/html'
    );
    expect(chatgptAdapter.insertContext(cgDoc, 'Hello ChatGPT')).toBe(true);
    expect(cgDoc.getElementById('prompt-textarea')?.textContent).toBe('Hello ChatGPT');

    const clDoc = new DOMParser().parseFromString(
      '<main><div class="ProseMirror" contenteditable="true"></div></main>',
      'text/html'
    );
    expect(claudeAdapter.insertContext(clDoc, 'Hello Claude')).toBe(true);
    expect(clDoc.querySelector('.ProseMirror')?.textContent).toBe('Hello Claude');

    const gmDoc = new DOMParser().parseFromString(
      '<main><rich-textarea><div contenteditable="true" role="textbox"></div></rich-textarea></main>',
      'text/html'
    );
    expect(geminiAdapter.insertContext(gmDoc, 'Hello Gemini')).toBe(true);
    expect(gmDoc.querySelector('[contenteditable="true"]')?.textContent).toBe('Hello Gemini');
  });
});
