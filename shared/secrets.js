/** Patterns for common credential formats. Used by the logger (redaction), qa_check and repo_analyze. */
export const SECRET_PATTERNS = [
  { name: 'anthropic-style key', re: /sk-ant-[A-Za-z0-9_-]{20,}/g },
  { name: 'openai-style key', re: /sk-[A-Za-z0-9_-]{20,}/g },
  { name: 'github token', re: /gh[pousr]_[A-Za-z0-9]{36,}/g },
  { name: 'github fine-grained token', re: /github_pat_[A-Za-z0-9_]{20,}/g },
  { name: 'aws access key id', re: /AKIA[0-9A-Z]{16}/g },
  { name: 'google api key', re: /AIza[0-9A-Za-z_-]{35}/g },
  { name: 'slack token', re: /xox[baprs]-[A-Za-z0-9-]{10,}/g },
  { name: 'private key block', re: /-----BEGIN [A-Z ]*PRIVATE KEY-----/g },
  { name: 'bearer token', re: /Bearer\s+[A-Za-z0-9._~+/-]{20,}/g }
];

/** Returns the names of the secret kinds found in text (never the secret values). */
export function findSecrets(text) {
  const found = new Set();
  for (const { name, re } of SECRET_PATTERNS) {
    re.lastIndex = 0;
    if (re.test(text)) found.add(name);
  }
  return [...found];
}

/** Replace anything that looks like a credential with [REDACTED]. */
export function redact(text) {
  let out = String(text);
  for (const { re } of SECRET_PATTERNS) {
    re.lastIndex = 0;
    out = out.replace(re, '[REDACTED]');
  }
  return out;
}
