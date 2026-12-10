import type { MessageRole } from '../shared/types';

/**
 * Computes a deterministic 64-bit FNV-1a hex hash for message deduplication.
 */
export function hashMessageContent(role: MessageRole, content: string): string {
  const normalized = `${role}:${content.trim()}`;
  let h1 = 0x811c9dc5;
  let h2 = 0x811c9dc5;
  for (let i = 0; i < normalized.length; i += 1) {
    const ch = normalized.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + i;
    h2 = Math.imul(h2, 0x01000193);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
}

const IGNORED_TAGS = new Set(['BUTTON', 'SVG', 'PATH', 'SCRIPT', 'STYLE', 'NOSCRIPT']);

/**
 * Extracts readable text from a message DOM element, preserving fenced code blocks
 * and ignoring UI chrome such as Copy/Edit/Regenerate buttons.
 */
export function extractCleanText(root: Element): string {
  const chunks: string[] = [];

  function walk(node: Node): void {
    if (node.nodeType === Node.TEXT_NODE) {
      const text = node.textContent ?? '';
      if (text) chunks.push(text);
      return;
    }

    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const el = node as Element;

    if (IGNORED_TAGS.has(el.tagName)) return;
    if (el.getAttribute('aria-hidden') === 'true') return;

    if (el.tagName === 'PRE') {
      const codeEl = el.querySelector('code');
      const rawCode = (codeEl ?? el).textContent ?? '';
      const langClass = codeEl?.className.match(/language-([a-zA-Z0-9_-]+)/)?.[1] ?? '';
      chunks.push(`\n\`\`\`${langClass}\n${rawCode.trimEnd()}\n\`\`\`\n`);
      return;
    }

    if (el.tagName === 'BR') {
      chunks.push('\n');
      return;
    }

    const isBlock =
      el.tagName === 'P' ||
      el.tagName === 'DIV' ||
      el.tagName === 'LI' ||
      el.tagName === 'H1' ||
      el.tagName === 'H2' ||
      el.tagName === 'H3' ||
      el.tagName === 'H4' ||
      el.tagName === 'BLOCKQUOTE';

    if (el.tagName === 'LI') {
      chunks.push('- ');
    }

    if (el.shadowRoot) {
      for (const shadowChild of Array.from(el.shadowRoot.childNodes)) {
        walk(shadowChild);
      }
    }

    for (const child of Array.from(el.childNodes)) {
      walk(child);
    }

    if (isBlock) {
      chunks.push('\n');
    }
  }

  walk(root);

  return chunks
    .join('')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function cleanTitle(rawTitle: string, suffixes: string[], fallback: string): string {
  let title = rawTitle.trim();
  for (const suffix of suffixes) {
    if (title.endsWith(suffix)) {
      title = title.slice(0, -suffix.length).trim();
    }
    if (title.startsWith(suffix)) {
      title = title.slice(suffix.length).trim();
    }
  }
  return title || fallback;
}

/**
 * Safely inserts text into a textarea or contenteditable composer without using innerHTML
 * and without ever auto-submitting the form.
 */
export function insertContextIntoElement(el: HTMLElement, text: string): boolean {
  try {
    el.focus();

    if (el instanceof HTMLTextAreaElement || el instanceof HTMLInputElement) {
      const proto = Object.getPrototypeOf(el) as { value?: unknown };
      const descriptor = Object.getOwnPropertyDescriptor(proto, 'value');
      if (descriptor?.set) {
        descriptor.set.call(el, text);
      } else {
        el.value = text;
      }
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    }

    if (el.isContentEditable || el.getAttribute('contenteditable') === 'true') {
      el.textContent = text;
      el.dispatchEvent(
        new InputEvent('input', {
          bubbles: true,
          cancelable: true,
          inputType: 'insertText',
          data: text,
        })
      );
      return true;
    }

    return false;
  } catch {
    return false;
  }
}
