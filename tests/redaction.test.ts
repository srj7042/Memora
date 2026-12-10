import { describe, it, expect } from 'vitest';
import { redactSecrets } from '../src/shared/redaction';

describe('Secret Redaction', () => {
  it('redacts API keys, bearer tokens, and password assignments', () => {
    const input = [
      'Here is my key sk-proj-1234567890abcdef1234567890',
      'Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.payload.sig',
      'password = "superSecretPassword123"',
    ].join('\n');

    const result = redactSecrets(input);
    expect(result.redactedCount).toBeGreaterThanOrEqual(3);
    expect(result.text).not.toContain('sk-proj-1234567890');
    expect(result.text).not.toContain('eyJhbGciOiJIUzI1NiI');
    expect(result.text).not.toContain('superSecretPassword123');
    expect(result.text).toContain('[REDACTED_SECRET]');
    expect(result.text).toContain('[REDACTED_TOKEN]');
  });

  it('preserves normal technical text untouched', () => {
    const input = 'We decided to use Dexie.js with IndexedDB and React 19.';
    const result = redactSecrets(input);
    expect(result.redactedCount).toBe(0);
    expect(result.text).toBe(input);
  });
});
