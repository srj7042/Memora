const SECRET_PATTERNS: Array<{ name: string; regex: RegExp }> = [
  { name: 'OpenAI/Anthropic/Stripe key', regex: /\b(sk-[A-Za-z0-9_-]{16,})\b/g },
  { name: 'GitHub token', regex: /\b(gh[pousr]_[A-Za-z0-9]{20,})\b/g },
  { name: 'Google API key', regex: /\b(AIza[0-9A-Za-z_-]{30,})\b/g },
  { name: 'AWS Access Key', regex: /\b(AKIA[0-9A-Z]{16})\b/g },
  { name: 'Bearer token', regex: /(Bearer\s+)[A-Za-z0-9._~+/-]{16,}=*/gi },
  {
    name: 'Private key block',
    regex: /-----BEGIN [A-Z ]{0,32}PRIVATE KEY-----[\s\S]{1,16384}?-----END [A-Z ]{0,32}PRIVATE KEY-----/g,
  },
  {
    name: 'Unclosed private key block',
    regex: /-----BEGIN [A-Z ]{0,32}PRIVATE KEY-----[\s\S]{0,16384}/g,
  },
  {
    name: 'Generic secret assignment',
    regex: /((?:api_key|apikey|secret|password|passwd|access_token|auth_token|private_key)\s*[:=]\s*['"]?)([^\s'",;]{8,})(['"]?)/gi,
  },
];

export interface RedactionResult {
  text: string;
  redactedCount: number;
}

/**
 * Redacts likely API keys, tokens, private keys, and password assignments
 * before generating transferable memory packages.
 */
export function redactSecrets(input: string): RedactionResult {
  let text = input;
  let redactedCount = 0;

  for (const { name, regex } of SECRET_PATTERNS) {
    regex.lastIndex = 0;
    if (name === 'Bearer token') {
      text = text.replace(regex, (_m, prefix: string) => {
        redactedCount += 1;
        return `${prefix}[REDACTED_TOKEN]`;
      });
    } else if (name === 'Generic secret assignment') {
      text = text.replace(regex, (_m, prefix: string, _val: string, suffix: string) => {
        redactedCount += 1;
        return `${prefix}[REDACTED_SECRET]${suffix}`;
      });
    } else {
      text = text.replace(regex, () => {
        redactedCount += 1;
        return '[REDACTED_SECRET]';
      });
    }
  }

  return { text, redactedCount };
}
