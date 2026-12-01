import { env } from "cloudflare:workers";
import { defineHandler } from "void";

import { signatureMatches } from "../../pages/_stripe.ts";

// Stripe's POSTs land here (`POST /webhooks/stripe`). The visitor gate lets
// machine requests to `/webhooks/` paths through on gated apps; this route
// still trusts nothing: every call proves itself with the `Stripe-Signature`
// header (HMAC-SHA256 over the raw body, keyed by the webhook secret) before
// anything is recorded. Unverified calls answer 400 so the Dashboard shows
// the failure instead of a silent drop.
declare global {
  namespace Cloudflare {
    interface Env {
      STRIPE_WEBHOOK_SECRET?: string;
    }
  }
}

// D1 is the app's database: the paid-orders table, created by
// `db/migrations/0001_stripe.sql` on deploy (and `void db migrate` locally).
// The CREATE below stays as a backstop — `vite preview` runs no migrations.
// `stripe_session_id` is UNIQUE and the insert ignores conflicts: Stripe
// retries an event until this route answers 2xx, so the same payment may
// arrive twice and must record once. Nothing is kept in module scope: the
// app can sleep between requests, and only D1 survives.
async function database() {
  await env.DB.prepare(
    "CREATE TABLE IF NOT EXISTS orders (id INTEGER PRIMARY KEY AUTOINCREMENT, stripe_session_id TEXT NOT NULL UNIQUE, email TEXT NOT NULL DEFAULT '', amount INTEGER NOT NULL, currency TEXT NOT NULL)",
  ).run();
  return env.DB;
}

interface CheckoutSession {
  id?: unknown;
  customer_details?: { email?: unknown } | null;
  amount_total?: unknown;
  currency?: unknown;
}

function orderOf(session: CheckoutSession): {
  sessionId: string;
  email: string;
  amount: number;
  currency: string;
} | null {
  if (typeof session.id !== "string" || !session.id) {
    return null;
  }
  if (typeof session.amount_total !== "number" || typeof session.currency !== "string") {
    return null;
  }
  const email = session.customer_details?.email;
  return {
    sessionId: session.id,
    email: typeof email === "string" ? email : "",
    amount: session.amount_total,
    currency: session.currency,
  };
}

export const POST = defineHandler(async (c) => {
  const secret = env.STRIPE_WEBHOOK_SECRET;
  // The raw body: Stripe signs these exact bytes, so `text()` — never a
  // parse-then-reserialize round trip, which would reformat the JSON and
  // break the HMAC.
  const payload = await c.req.text();
  if (
    !secret ||
    !(await signatureMatches({ payload, header: c.req.header("stripe-signature"), secret }))
  ) {
    return c.json({ error: "bad signature" }, 400);
  }
  let event: { type?: unknown; data?: { object?: unknown } };
  try {
    event = JSON.parse(payload) as { type?: unknown; data?: { object?: unknown } };
  } catch {
    return c.json({ error: "bad payload" }, 400);
  }
  if (event.type === "checkout.session.completed") {
    const order = orderOf((event.data?.object ?? {}) as CheckoutSession);
    if (!order) {
      return c.json({ error: "bad event" }, 400);
    }
    const db = await database();
    await db
      .prepare(
        "INSERT OR IGNORE INTO orders (stripe_session_id, email, amount, currency) VALUES (?, ?, ?, ?)",
      )
      .bind(order.sessionId, order.email, order.amount, order.currency)
      .run();
  }
  return c.json({ received: true });
});
