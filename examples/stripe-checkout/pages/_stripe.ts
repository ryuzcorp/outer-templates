// The checkout's shared core: the one product on sale and Stripe's webhook
// signature check. Both server modules import this; it touches no bindings,
// so it stays trivially testable (`bun test` covers the vectors below and
// the tamper cases, no network anywhere).
export interface Product {
  name: string;
  // Integer cents in `currency`: 2500 is $25.00.
  unitAmount: number;
  currency: string;
}

// The one product on sale. Change the name and price here and the page,
// the Checkout Session, and the recorded order follow (update the tests
// pinning the exact wording alongside).
export const PRODUCT: Product = {
  name: "Example print",
  unitAmount: 2500,
  currency: "usd",
};

// "usd" 2500 -> "$25.00". Display only; Stripe takes the integer cents.
export function formatPrice(product: Product): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: product.currency,
  }).format(product.unitAmount / 100);
}

// How far a webhook's `t=` may drift from now, in seconds (Stripe's own
// tolerance is a few minutes; past it the event replays a stale payment).
export const WEBHOOK_TOLERANCE_S = 300;

// The parsed `Stripe-Signature` header: `t=<unix seconds>` plus one `v1=`
// per signing secret (Stripe sends several while a secret rotates).
export interface ParsedSignature {
  t: number;
  v1: string[];
}

// Split the header without throwing: anything malformed (missing, no `t=`,
// a non-numeric `t`, no `v1=`) reads as null and the route answers 400.
export function parseSignatureHeader(header: string | null | undefined): ParsedSignature | null {
  if (!header) {
    return null;
  }
  let t: number | null = null;
  const v1: string[] = [];
  for (const part of header.split(",")) {
    const eq = part.indexOf("=");
    if (eq === -1) {
      continue;
    }
    const key = part.slice(0, eq).trim();
    const value = part.slice(eq + 1).trim();
    if (key === "t" && t === null) {
      const parsed = Number(value);
      if (Number.isFinite(parsed)) {
        t = parsed;
      }
    } else if (key === "v1" && value) {
      v1.push(value);
    }
  }
  if (t === null || v1.length === 0) {
    return null;
  }
  return { t, v1 };
}

async function hmacHex(secret: string, data: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(data));
  return [...new Uint8Array(signature)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

// Constant-time compare: a length leak would hand the attacker the hex
// length (fixed at 64) and a byte leak would let them forge byte by byte.
function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) {
    return false;
  }
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

// Whether `header` is a live Stripe signature over `payload` (the raw
// request body, exactly as received) keyed by `secret`. `nowS` is injected
// so tests pin the clock; callers pass the default.
export async function signatureMatches(options: {
  payload: string;
  header: string | null | undefined;
  secret: string;
  nowS?: number;
}): Promise<boolean> {
  if (!options.secret) {
    return false;
  }
  const parsed = parseSignatureHeader(options.header);
  if (!parsed) {
    return false;
  }
  const nowS = options.nowS ?? Date.now() / 1000;
  if (Math.abs(nowS - parsed.t) > WEBHOOK_TOLERANCE_S) {
    return false;
  }
  const signed = `${parsed.t}.${options.payload}`;
  for (const candidate of parsed.v1) {
    if (timingSafeEqual(await hmacHex(options.secret, signed), candidate)) {
      return true;
    }
  }
  return false;
}
