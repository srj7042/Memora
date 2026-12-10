import type { MessageRecord } from '../db/types';
import { redactSecrets } from '../shared/redaction';
import type { MemoryMode, MemoryPackagePayload, ProviderId } from '../shared/types';

export const CURRENT_MEMORY_SCHEMA_VERSION = 1;

const KNOWN_TECH_KEYWORDS = [
  'TypeScript',
  'JavaScript',
  'React',
  'Next.js',
  'Vite',
  'Tailwind',
  'Node.js',
  'Python',
  'FastAPI',
  'Django',
  'Flask',
  'Dexie',
  'IndexedDB',
  'PostgreSQL',
  'SQLite',
  'MongoDB',
  'Redis',
  'Docker',
  'Kubernetes',
  'Chrome Extension',
  'Manifest V3',
  'GraphQL',
  'REST',
  'Vitest',
  'Playwright',
  'YOLO',
  'PyTorch',
  'TensorFlow',
] as const;

export interface BuildMemoryInput {
  projectName: string;
  sourceProvider: ProviderId;
  conversationTitle: string;
  conversationId: string | null;
  messages: MessageRecord[];
  mode: MemoryMode;
  redactSecretsOnTransfer: boolean;
}

function sanitizeContent(text: string, shouldRedact: boolean): string {
  return shouldRedact ? redactSecrets(text).text : text;
}

function splitCandidateLines(text: string): string[] {
  return text
    .split(/\n+/)
    .map((line) => line.replace(/^[-*•\d.)\s]+/, '').trim())
    .filter((line) => line.length >= 8 && line.length <= 280);
}

function uniqueLimited(items: string[], limit: number): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of items) {
    const key = item.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      out.push(item);
      if (out.length >= limit) break;
    }
  }
  return out;
}

/**
 * Deterministic local extraction and summarization engine.
 * Never invents missing facts; distinguishes confirmed items from assumptions/questions.
 */
export function buildMemoryPackage(input: BuildMemoryInput): MemoryPackagePayload {
  const nowIso = new Date().toISOString();
  const limit = input.mode === 'quick' ? 5 : 15;

  const cleanedMessages = input.messages.map((m) => ({
    role: m.role,
    content: sanitizeContent(m.content, input.redactSecretsOnTransfer),
  }));

  const fullText = cleanedMessages.map((m) => m.content).join('\n');

  const technicalStack = KNOWN_TECH_KEYWORDS.filter((kw) => {
    const escaped = kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`\\b${escaped}\\b`, 'i').test(fullText);
  });

  const decisions: Array<{ decision: string; reason?: string; confirmed: boolean }> = [];
  const completedTasks: string[] = [];
  const pendingTasks: string[] = [];
  const knownBugs: Array<{ description: string; status: 'open' | 'resolved' | 'investigating' }> = [];
  const constraints: string[] = [];
  const userInstructions: string[] = [];
  const codeReferences: string[] = [];
  const assumptions: string[] = [];
  const unresolvedQuestions: string[] = [];

  for (const msg of cleanedMessages) {
    // Extract code block headers & file paths
    const fileMatches = msg.content.match(/\b(?:src|tests|app|lib|components)\/[A-Za-z0-9_./-]+\b/g);
    if (fileMatches) {
      codeReferences.push(...fileMatches);
    }

    const lines = splitCandidateLines(msg.content);
    for (const line of lines) {
      const lower = line.toLowerCase();

      if (
        /\b(decided to|we chose|we will use|architecture:|selected|using .+ instead of)\b/i.test(
          line
        )
      ) {
        decisions.push({ decision: line, confirmed: msg.role === 'user' || /\bconfirmed|agreed\b/i.test(line) });
      }

      if (
        /\b(completed|implemented|created|built|fixed|resolved|finished|passed)\b/i.test(lower) &&
        !lower.includes('not ')
      ) {
        completedTasks.push(line);
      }

      if (
        /\b(todo|pending|remaining|next step|need to|we should|will implement|scheduled for)\b/i.test(
          lower
        )
      ) {
        pendingTasks.push(line);
      }

      if (/\b(bug|error|exception|failed|failing|broken|issue|crash)\b/i.test(lower)) {
        const status = /\b(fixed|resolved|solved)\b/i.test(lower)
          ? 'resolved'
          : /\b(investigating|checking|debugging)\b/i.test(lower)
            ? 'investigating'
            : 'open';
        knownBugs.push({ description: line, status });
      }

      if (/\b(must not|never|always|required|constraint|strictly|only)\b/i.test(lower)) {
        if (msg.role === 'user') {
          userInstructions.push(line);
        } else {
          constraints.push(line);
        }
      }

      if (/\b(assume|assuming|assumption|probably|might be)\b/i.test(lower)) {
        assumptions.push(line);
      }

      if (line.endsWith('?') && msg.role === 'user') {
        unresolvedQuestions.push(line);
      }
    }
  }

  const lastUserMsg = [...cleanedMessages].reverse().find((m) => m.role === 'user');
  const lastAssistantMsg = [...cleanedMessages].reverse().find((m) => m.role === 'assistant');

  const lastDiscussedTopic = lastUserMsg
    ? lastUserMsg.content.slice(0, 220).replace(/\s+/g, ' ').trim()
    : input.conversationTitle;

  const dedupedPending = uniqueLimited(pendingTasks, limit);
  const nextAction =
    dedupedPending[0] ??
    (lastAssistantMsg
      ? `Continue from last response regarding: ${lastDiscussedTopic.slice(0, 120)}`
      : `Continue discussion on "${input.conversationTitle}"`);

  const userCount = cleanedMessages.filter((m) => m.role === 'user').length;
  const assistantCount = cleanedMessages.filter((m) => m.role === 'assistant').length;

  const summaryParts = [
    `Conversation "${input.conversationTitle}" on ${input.sourceProvider} (${userCount} user, ${assistantCount} assistant messages).`,
  ];
  if (technicalStack.length > 0) {
    summaryParts.push(`Stack: ${technicalStack.slice(0, 8).join(', ')}.`);
  }
  if (lastDiscussedTopic) {
    summaryParts.push(`Last topic: ${lastDiscussedTopic}`);
  }

  const projectContext = uniqueLimited(
    cleanedMessages
      .filter((m) => m.role === 'user')
      .slice(0, 3)
      .map((m) => m.content.slice(0, 200).replace(/\s+/g, ' ').trim()),
    input.mode === 'quick' ? 2 : 5
  );

  return {
    schema_version: CURRENT_MEMORY_SCHEMA_VERSION,
    project: input.projectName,
    source_provider: input.sourceProvider,
    conversation_title: input.conversationTitle,
    conversation_id: input.conversationId,
    conversation_summary: summaryParts.join(' '),
    project_context: projectContext,
    technical_decisions: decisions.slice(0, limit),
    technical_stack: technicalStack,
    completed_tasks: uniqueLimited(completedTasks, limit),
    pending_tasks: dedupedPending,
    known_bugs: knownBugs.slice(0, limit),
    constraints: uniqueLimited(constraints, limit),
    user_instructions: uniqueLimited(userInstructions, limit),
    code_references: uniqueLimited(codeReferences, limit),
    assumptions: uniqueLimited(assumptions, limit),
    unresolved_questions: uniqueLimited(unresolvedQuestions, limit),
    last_discussed_topic: lastDiscussedTopic,
    next_action: nextAction,
    created_at: nowIso,
    updated_at: nowIso,
  };
}

/**
 * Migrates older MemoryPackagePayload versions to CURRENT_MEMORY_SCHEMA_VERSION.
 */
export function migrateMemoryPayload(raw: Record<string, unknown>): MemoryPackagePayload {
  const version = typeof raw.schema_version === 'number' ? raw.schema_version : 0;
  const nowIso = new Date().toISOString();

  if (version >= CURRENT_MEMORY_SCHEMA_VERSION) {
    return raw as unknown as MemoryPackagePayload;
  }

  return {
    schema_version: CURRENT_MEMORY_SCHEMA_VERSION,
    project: typeof raw.project === 'string' ? raw.project : 'General',
    source_provider: (raw.source_provider as ProviderId) ?? 'other',
    conversation_title:
      typeof raw.conversation_title === 'string' ? raw.conversation_title : 'Migrated Memory',
    conversation_id: typeof raw.conversation_id === 'string' ? raw.conversation_id : null,
    conversation_summary:
      typeof raw.conversation_summary === 'string' ? raw.conversation_summary : '',
    project_context: Array.isArray(raw.project_context) ? (raw.project_context as string[]) : [],
    technical_decisions: Array.isArray(raw.technical_decisions)
      ? (raw.technical_decisions as MemoryPackagePayload['technical_decisions'])
      : [],
    technical_stack: Array.isArray(raw.technical_stack) ? (raw.technical_stack as string[]) : [],
    completed_tasks: Array.isArray(raw.completed_tasks) ? (raw.completed_tasks as string[]) : [],
    pending_tasks: Array.isArray(raw.pending_tasks) ? (raw.pending_tasks as string[]) : [],
    known_bugs: Array.isArray(raw.known_bugs)
      ? (raw.known_bugs as MemoryPackagePayload['known_bugs'])
      : [],
    constraints: Array.isArray(raw.constraints) ? (raw.constraints as string[]) : [],
    user_instructions: Array.isArray(raw.user_instructions)
      ? (raw.user_instructions as string[])
      : [],
    code_references: Array.isArray(raw.code_references) ? (raw.code_references as string[]) : [],
    assumptions: Array.isArray(raw.assumptions) ? (raw.assumptions as string[]) : [],
    unresolved_questions: Array.isArray(raw.unresolved_questions)
      ? (raw.unresolved_questions as string[])
      : [],
    last_discussed_topic:
      typeof raw.last_discussed_topic === 'string' ? raw.last_discussed_topic : '',
    next_action: typeof raw.next_action === 'string' ? raw.next_action : '',
    created_at: typeof raw.created_at === 'string' ? raw.created_at : nowIso,
    updated_at: nowIso,
  };
}
