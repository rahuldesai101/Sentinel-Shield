// Stage 1 of the hybrid detection pipeline: zero-latency static heuristics.
// If a rule fires with certainty we short-circuit and never pay for an LLM call.

export type HeuristicHit = { rule: string; weight: number; evidence: string };

export type HeuristicReport = {
  score: number; // 0-100 risk
  hits: HeuristicHit[];
  phrases: string[];
  urls: string[];
  domains: string[];
  decisive: null | {
    category: string;
    risk_level: "high" | "critical";
    explanation: string;
  };
};

// Hosts that are, by themselves, conclusive evidence of abuse.
const BLACKLIST_DOMAINS = [
  "bit.ly.com", "secure-verify-account.com", "account-verify-login.com",
  "paypal-secure-login.com", "apple-id-verify.com", "netflix-billing-update.com",
  "hdfc-kyc-update.com", "sbi-kyc-verify.com", "free-gift-card.win",
];

const SUSPICIOUS_TLDS = ["zip", "mov", "xyz", "top", "gq", "tk", "ml", "cf", "click", "country", "kim", "work", "loan", "rest", "quest", "cam", "sbs"];

const SHORTENERS = ["bit.ly", "tinyurl.com", "goo.gl", "t.co", "is.gd", "cutt.ly", "rb.gy", "ow.ly", "shorturl.at", "rebrand.ly", "bit.do", "adf.ly"];

const BRANDS = ["paypal", "apple", "google", "microsoft", "amazon", "netflix", "whatsapp", "instagram", "facebook", "hdfc", "sbi", "icici", "irs", "dhl", "fedex", "usps", "coinbase", "binance", "metamask"];

const PHRASE_RULES: { rule: string; weight: number; re: RegExp }[] = [
  { rule: "urgency", weight: 14, re: /\b(act now|urgent(?:ly)?|immediately|within 24 hours|final notice|last warning|expires? (?:today|soon)|limited time)\b/gi },
  { rule: "account_threat", weight: 18, re: /\b(account (?:has been )?(?:suspended|blocked|locked|deactivated|compromised)|verify your (?:account|identity|kyc)|unusual (?:login|activity)|re-?activate your account)\b/gi },
  { rule: "credential_request", weight: 26, re: /\b(confirm your (?:password|pin|otp|cvv)|enter your (?:password|pin|otp|cvv|card details)|share (?:the )?otp|send (?:your )?(?:password|otp|pin))\b/gi },
  { rule: "prize_lottery", weight: 22, re: /\b(you(?:'ve| have) won|congratulations[!,. ].{0,40}\b(?:winner|prize|lottery)|claim your (?:prize|reward|gift)|lucky (?:winner|draw)|jackpot)\b/gi },
  { rule: "advance_fee", weight: 24, re: /\b(processing fee|clearance fee|pay (?:a )?small fee|customs (?:duty|fee) (?:of|is)|refundable deposit)\b/gi },
  { rule: "crypto_scam", weight: 22, re: /\b(double your (?:btc|eth|crypto|bitcoin)|guaranteed (?:returns|profit)|(?:\d{2,4})%\s*(?:daily|weekly|monthly) (?:returns|profit)|send \d+ (?:btc|eth) (?:and|to) receive)\b/gi },
  { rule: "job_scam", weight: 18, re: /\b(work from home.{0,30}(?:\$|₹|rs\.?)\s?\d|earn (?:\$|₹|rs\.?)\s?\d{3,}.{0,20}(?:per day|daily|weekly)|no (?:experience|interview) (?:required|needed)|part[- ]time job offer)\b/gi },
  { rule: "wire_transfer", weight: 20, re: /\b(wire transfer|western union|moneygram|gift card code|itunes card|google play code|upi id|bank transfer to)\b/gi },
  { rule: "inheritance", weight: 22, re: /\b(next of kin|unclaimed (?:funds|inheritance)|beneficiary of (?:a|the) (?:will|estate)|dormant account)\b/gi },
  { rule: "impersonation", weight: 16, re: /\b(this is (?:the )?(?:irs|hmrc|police|customs)|government (?:grant|refund)|tax refund of)\b/gi },
  { rule: "unsubscribe_bait", weight: 8, re: /\b(click here to unsubscribe|reply stop to opt out)\b/gi },
];

const URL_RE = /https?:\/\/[^\s<>"')]+/gi;
const IP_URL_RE = /https?:\/\/(?:\d{1,3}\.){3}\d{1,3}(?::\d+)?/gi;

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return url.replace(/^https?:\/\//i, "").split("/")[0]!.toLowerCase().replace(/^www\./, "");
  }
}

/** true when a brand name appears in the host but not as the registrable domain */
function looksLikeTyposquat(host: string): string | null {
  const parts = host.split(".");
  const registrable = parts.slice(-2).join(".");
  for (const brand of BRANDS) {
    if (host.includes(brand) && !registrable.startsWith(`${brand}.`)) {
      return brand;
    }
    if (new RegExp(`${brand}[-_](?:secure|verify|login|support|help|update|account|billing)`, "i").test(host)) {
      return brand;
    }
  }
  return null;
}

export function runHeuristics(content: string, inputType = "text"): HeuristicReport {
  const hits: HeuristicHit[] = [];
  const phrases = new Set<string>();

  for (const r of PHRASE_RULES) {
    const matches = content.match(r.re);
    if (matches?.length) {
      hits.push({ rule: r.rule, weight: r.weight, evidence: matches[0]! });
      matches.slice(0, 3).forEach((m) => phrases.add(m.trim()));
    }
  }

  const urls = [...new Set((content.match(URL_RE) ?? []).slice(0, 25))];
  const domains = [...new Set(urls.map(hostOf))];
  let blacklisted: string | null = null;
  let typosquat: { host: string; brand: string } | null = null;

  for (const host of domains) {
    if (BLACKLIST_DOMAINS.some((d) => host === d || host.endsWith(`.${d}`))) {
      blacklisted = host;
      hits.push({ rule: "blacklisted_domain", weight: 100, evidence: host });
      phrases.add(host);
      continue;
    }
    const tld = host.split(".").pop() ?? "";
    if (SUSPICIOUS_TLDS.includes(tld)) hits.push({ rule: "suspicious_tld", weight: 16, evidence: `.${tld} (${host})` });
    if (SHORTENERS.includes(host)) hits.push({ rule: "url_shortener", weight: 12, evidence: host });
    const brand = looksLikeTyposquat(host);
    if (brand) {
      typosquat = { host, brand };
      hits.push({ rule: "brand_impersonation", weight: 40, evidence: `${host} mimics ${brand}` });
      phrases.add(host);
    }
    if (host.split(".").length > 4) hits.push({ rule: "deep_subdomain", weight: 10, evidence: host });
    if (/[^\x00-\x7F]/.test(host) || host.startsWith("xn--")) hits.push({ rule: "punycode_host", weight: 24, evidence: host });
  }

  if (IP_URL_RE.test(content)) hits.push({ rule: "ip_literal_url", weight: 26, evidence: "raw IP address used as a link host" });
  if (/@/.test(content) && /https?:\/\/[^\s/]*@/.test(content)) hits.push({ rule: "userinfo_url", weight: 30, evidence: "credentials embedded in URL" });

  const score = Math.min(100, hits.reduce((s, h) => s + h.weight, 0));

  let decisive: HeuristicReport["decisive"] = null;
  if (blacklisted) {
    decisive = {
      category: "Malicious URL",
      risk_level: "critical",
      explanation: `The link points to ${blacklisted}, a domain on Sentinel's known-phishing blacklist. This was blocked by static rules without needing an AI review.`,
    };
  } else if (typosquat && hits.some((h) => h.rule === "credential_request" || h.rule === "account_threat")) {
    decisive = {
      category: "Phishing",
      risk_level: "critical",
      explanation: `The message combines a credential/account-verification demand with the look-alike domain ${typosquat.host}, which impersonates ${typosquat.brand}. This is a textbook phishing pattern and was caught by static rules.`,
    };
  }

  return { score, hits, phrases: [...phrases].slice(0, 12), urls, domains, decisive };
}

export function heuristicSummary(r: HeuristicReport, inputType?: string): string {
  if (!r.hits.length) return "Static heuristics: no known spam/phishing patterns matched.";
  return [
    `Static heuristic score: ${r.score}/100${inputType ? ` (input type: ${inputType})` : ""}`,
    `Triggered rules: ${r.hits.map((h) => `${h.rule} (+${h.weight}) → "${h.evidence}"`).join("; ")}`,
    r.domains.length ? `Domains found: ${r.domains.join(", ")}` : "",
  ].filter(Boolean).join("\n");
}
