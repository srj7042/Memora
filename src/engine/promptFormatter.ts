import type { MemorySnapshotRecord } from '../db/types';
import type { MemoryMode, ProviderId } from '../shared/types';

export function formatDropMemoryPrompt(
  snapshot: MemorySnapshotRecord,
  _targetProvider: ProviderId | null,
  mode: MemoryMode
): string {
  const p = snapshot.payload;

  const sections: string[] = [
    `Project: ${p.project}`,
    `Source AI: ${p.source_provider}`,
    `Conversation Title: ${p.conversation_title}`,
    `Summary: ${p.conversation_summary}`,
  ];

  if (p.technical_stack.length > 0) {
    sections.push(`Technical Stack: ${p.technical_stack.join(', ')}`);
  }

  if (p.project_context.length > 0) {
    sections.push(`Project Context:\n- ${p.project_context.join('\n- ')}`);
  }

  if (p.technical_decisions.length > 0) {
    const formatted = p.technical_decisions.map(
      (d) => `- [${d.confirmed ? 'CONFIRMED' : 'PROPOSED'}] ${d.decision}`
    );
    sections.push(`Technical Decisions:\n${formatted.join('\n')}`);
  }

  if (p.completed_tasks.length > 0) {
    sections.push(`Completed Tasks:\n- ${p.completed_tasks.join('\n- ')}`);
  }

  if (p.pending_tasks.length > 0) {
    sections.push(`Pending Tasks:\n- ${p.pending_tasks.join('\n- ')}`);
  }

  if (mode === 'deep') {
    if (p.known_bugs.length > 0) {
      sections.push(
        `Known Bugs:\n${p.known_bugs.map((b) => `- [${b.status.toUpperCase()}] ${b.description}`).join('\n')}`
      );
    }
    if (p.constraints.length > 0) {
      sections.push(`Constraints:\n- ${p.constraints.join('\n- ')}`);
    }
    if (p.user_instructions.length > 0) {
      sections.push(`User Instructions:\n- ${p.user_instructions.join('\n- ')}`);
    }
    if (p.code_references.length > 0) {
      sections.push(`Code References:\n- ${p.code_references.join('\n- ')}`);
    }
    if (p.assumptions.length > 0) {
      sections.push(`Assumptions:\n- ${p.assumptions.join('\n- ')}`);
    }
    if (p.unresolved_questions.length > 0) {
      sections.push(`Unresolved Questions:\n- ${p.unresolved_questions.join('\n- ')}`);
    }
  }

  sections.push(`Last Discussed Topic: ${p.last_discussed_topic}`);

  return [
    'You are continuing an existing conversation previously conducted with another AI assistant.',
    '',
    'Read the provided context carefully.',
    'Understand the project, technical decisions, completed work, unresolved problems and current objective.',
    '',
    'Do not repeat completed work.',
    'Do not discard established technical decisions without explaining why.',
    'Do not invent missing project details.',
    'Ask for clarification when necessary.',
    '',
    'Continue from the last unfinished task.',
    '',
    'Previous conversation context:',
    sections.join('\n\n'),
    '',
    'Your immediate next task:',
    p.next_action,
  ].join('\n');
}
