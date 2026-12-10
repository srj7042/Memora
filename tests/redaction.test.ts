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

  it('redacts normal private key blocks', () => {
    const input =
      'Key:\n-----BEGIN RSA PRIVATE KEY-----\nMIIEowIBAAKCAQEAsecret\n-----END RSA PRIVATE KEY-----\nDone.';
    const result = redactSecrets(input);
    expect(result.redactedCount).toBe(1);
    expect(result.text).toBe('Key:\n[REDACTED_SECRET]\nDone.');
    expect(result.text).not.toContain('MIIEowIBAAKCAQEAsecret');
  });

  it('redacts unclosed private key headers without leaving key material in plaintext', () => {
    const input = 'Leak:\n-----BEGIN PRIVATE KEY-----\nMIIEvQIBADANBgkqhkiG9w0BAQEFAASCBKcwggSj';
    const result = redactSecrets(input);
    expect(result.redactedCount).toBe(1);
    expect(result.text).toBe('Leak:\n[REDACTED_SECRET]');
    expect(result.text).not.toContain('MIIEvQIBADANBgkqhkiG9w0');
  });

  it('handles many unclosed private key headers in a multi-MB string in under 1 second', () => {
    const chunk = '-----BEGIN PRIVATE KEY-----\n' + 'A'.repeat(2048) + '\n';
    const largeInput = chunk.repeat(1500); // ~3.1 MB
    const start = performance.now();
    const result = redactSecrets(largeInput);
    const elapsedMs = performance.now() - start;

    expect(elapsedMs).toBeLessThan(1000);
    expect(result.redactedCount).toBeGreaterThan(0);
    expect(result.text).not.toContain('-----BEGIN PRIVATE KEY-----');
  });

  it('preserves normal technical text untouched', () => {
    const input = 'We decided to use Dexie.js with IndexedDB and React 19.';
    const result = redactSecrets(input);
    expect(result.redactedCount).toBe(0);
    expect(result.text).toBe(input);
  });
});
