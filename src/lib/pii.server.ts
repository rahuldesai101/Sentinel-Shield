// Edge-level PII sanitization. Runs BEFORE anything is persisted to
// scan_history so credit cards, national identifiers, credentials and API keys
// never land in the database (or in logs / error traces).

type Rule = { name: string; re: RegExp; mask: (m: string) => string };

function luhn(digits: string): boolean {
  let sum = 0;
  let alt = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let n = digits.charCodeAt(i) - 48;
    if (alt) {
      n *= 2;
      if (n > 9) n -= 9;
    }
    sum += n;
    alt = !alt;
  }
  return sum % 10 === 0;
}

const RULES: Rule[] = [
  // API keys / tokens first — they are the highest-value secret.
  { name: "api_key", re: /\b(?:sk|pk|rk)[-_](?:live|test|proj)?[-_]?[A-Za-z0-9]{16,}\b/g, mask: () => "[REDACTED_API_KEY]" },
  { name: "api_key", re: /\bgsk_[A-Za-z0-9]{20,}\b/g, mask: () => "[REDACTED_API_KEY]" },
  { name: "api_key", re: /\b(?:AIza[0-9A-Za-z_-]{30,}|ghp_[A-Za-z0-9]{20,}|xox[baprs]-[A-Za-z0-9-]{10,})\b/g, mask: () => "[REDACTED_API_KEY]" },
  { name: "jwt", re: /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g, mask: () => "[REDACTED_TOKEN]" },
  { name: "bearer", re: /\b[Bb]earer\s+[A-Za-z0-9._-]{16,}/g, mask: () => "Bearer [REDACTED_TOKEN]" },
  {
    name: "password",
    re: /\b(pass(?:word|code|phrase)?|pwd|otp|pin|secret|api[_ -]?key|token)\b\s*[:=]\s*("[^"]{2,}"|'[^']{2,}'|\S{2,})/gi,
    mask: (m) => m.replace(/([:=]\s*).*/s, "$1[REDACTED]"),
  },
  // Payment cards (validated with Luhn so we don't shred order numbers).
  {
    name: "credit_card",
    re: /\b(?:\d[ -]?){13,19}\b/g,
    mask: (m) => (luhn(m.replace(/\D/g, "")) ? `[REDACTED_CARD_****${m.replace(/\D/g, "").slice(-4)}]` : m),
  },
  // US SSN
  { name: "ssn", re: /\b\d{3}-\d{2}-\d{4}\b/g, mask: () => "[REDACTED_SSN]" },
  // India Aadhaar (4-4-4) and PAN
  { name: "aadhaar", re: /\b[2-9]\d{3}[ -]\d{4}[ -]\d{4}\b/g, mask: () => "[REDACTED_AADHAAR]" },
  { name: "pan", re: /\b[A-Z]{5}\d{4}[A-Z]\b/g, mask: () => "[REDACTED_ID]" },
  // IBAN
  { name: "iban", re: /\b[A-Z]{2}\d{2}[A-Z0-9]{11,30}\b/g, mask: () => "[REDACTED_IBAN]" },
  // Emails — keep the domain, it is the signal that matters for spam analysis.
  {
    name: "email",
    re: /\b[A-Za-z0-9._%+-]+@([A-Za-z0-9.-]+\.[A-Za-z]{2,})\b/g,
    mask: (m) => `[REDACTED_EMAIL]@${m.split("@")[1]}`,
  },
];

export type SanitizeResult = { text: string; redactions: string[] };

export function sanitizePii(input: string): SanitizeResult {
  let text = input;
  const redactions = new Set<string>();
  for (const rule of RULES) {
    text = text.replace(rule.re, (m) => {
      const out = rule.mask(m);
      if (out !== m) redactions.add(rule.name);
      return out;
    });
  }
  return { text, redactions: [...redactions] };
}

/** Sanitize what we persist: short preview + truncated full body. */
export function sanitizeForStorage(content: string, opts?: { previewLength?: number; fullLength?: number }) {
  const { text, redactions } = sanitizePii(content);
  return {
    preview: text.slice(0, opts?.previewLength ?? 200),
    full: text.slice(0, opts?.fullLength ?? 10000),
    redactions,
  };
}
