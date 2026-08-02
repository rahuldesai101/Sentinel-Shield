// Honey-payload generator.
//
// Produces realistic-looking but 100% synthetic decoy data used to poison a
// scammer's harvest if a user chooses to feed a phishing form with junk.
// Everything here is fabricated locally — no real identity, card, or credential
// is ever generated, and nothing in this module performs network I/O.

export type HoneypotStrategy = "form_spam" | "canary_link";

export interface HoneyPayload {
  strategy: HoneypotStrategy;
  full_name: string;
  email: string;
  phone: string;
  address: string;
  card_number: string;
  card_expiry: string;
  card_cvv: string;
  username: string;
  password: string;
  canary_token: string;
  canary_url: string;
  notes: string;
}

const FIRST = ["Alden", "Marlowe", "Corin", "Sable", "Teller", "Wren", "Odell", "Barrow", "Kestrel", "Vance"];
const LAST = ["Ashcombe", "Vandermeer", "Thistlewood", "Cardigan", "Halloway", "Merrick", "Fenwick", "Brackley"];
const STREETS = ["Alder Row", "Kiln Street", "Foundry Lane", "Beacon Way", "Harrow Court", "Sable Terrace"];
const CITIES = ["Fairhaven", "Northgate", "Ashcroft", "Bellmoor", "Kingsmere", "Wexbury"];
const DOMAINS = ["mailbox-relay.test", "inbox-sink.test", "null-route.test", "decoy-mail.test"];

function pick<T>(arr: readonly T[]): T {
  return arr[Math.floor(Math.random() * arr.length)]!;
}

function digits(n: number): string {
  let out = "";
  for (let i = 0; i < n; i++) out += Math.floor(Math.random() * 10);
  return out;
}

function randToken(len = 24): string {
  const alphabet = "abcdefghijklmnopqrstuvwxyz0123456789";
  let out = "";
  for (let i = 0; i < len; i++) out += alphabet[Math.floor(Math.random() * alphabet.length)];
  return out;
}

/** Complete a partial card number so it passes a Luhn checksum (test IIN ranges only). */
export function luhnComplete(prefix: string, length = 16): string {
  let body = prefix + digits(length - prefix.length - 1);
  let sum = 0;
  let alt = true;
  for (let i = body.length - 1; i >= 0; i--) {
    let n = body.charCodeAt(i) - 48;
    if (alt) {
      n *= 2;
      if (n > 9) n -= 9;
    }
    sum += n;
    alt = !alt;
  }
  const check = (10 - (sum % 10)) % 10;
  return body + String(check);
}

/**
 * Build a synthetic decoy identity.
 * `canaryOrigin` should be this app's own origin so the tracking pixel/link
 * resolves back to Sentinel and never to a third party.
 */
export function generateHoneyPayload(
  strategy: HoneypotStrategy,
  canaryOrigin = "https://sentinal-shield.lovable.app",
): HoneyPayload {
  const first = pick(FIRST);
  const last = pick(LAST);
  const token = randToken();
  // 4111 / 5555 are the universally recognised *test* IIN prefixes.
  const card = luhnComplete(pick(["4111", "5555", "4000"]), 16);

  return {
    strategy,
    full_name: `${first} ${last}`,
    email: `${first.toLowerCase()}.${last.toLowerCase()}${digits(2)}@${pick(DOMAINS)}`,
    phone: `+1-555-${digits(3)}-${digits(4)}`,
    address: `${digits(3)} ${pick(STREETS)}, ${pick(CITIES)}, ZZ ${digits(5)}`,
    card_number: card.replace(/(\d{4})(?=\d)/g, "$1 "),
    card_expiry: `${String(1 + Math.floor(Math.random() * 12)).padStart(2, "0")}/${28 + Math.floor(Math.random() * 4)}`,
    card_cvv: digits(3),
    username: `${first.toLowerCase()}_${digits(4)}`,
    password: `${randToken(6)}-${randToken(6)}-${digits(2)}`,
    canary_token: token,
    canary_url: `${canaryOrigin}/api/public/canary/${token}`,
    notes:
      strategy === "canary_link"
        ? "Paste the canary URL into the scammer's form or reply. Sentinel logs the hit if it is ever opened, proving the address is live and harvesting."
        : "Copy these decoy values into the fraudulent form instead of your real details. Every field is fabricated and Luhn-valid-but-unfunded, so the harvested record is worthless.",
  };
}
