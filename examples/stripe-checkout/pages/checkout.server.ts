import { env } from "cloudflare:workers";
import { defineHandler, defineHead } from "void";

import { PRODUCT, formatPrice } from "./_stripe.ts";
import { appBrand } from "./_brand.ts";

// The two secrets live outside the code ([Secrets](/agents/security/secrets)
// and arrive as Worker env vars on the next deploy; both stay optional so a
// local checkout without them still builds and the page explains itself.
// `STRIPE_SECRET_KEY` starts the Checkout Session below, `STRIPE_WEBHOOK_SECRET`
// verifies the webhook in `routes/webhooks/stripe.ts`.
declare global {
  namespace Cloudflare {
    interface Env {
      STRIPE_SECRET_KEY?: string;
      STRIPE_WEBHOOK_SECRET?: string;
    }
  }
}

export interface Props {
  product: { name: string; price: string };
  notice: "paid" | "canceled" | null;
}

export const loader = defineHandler(async (c): Promise<Props> => {
  const notice =
    c.req.query("paid") !== undefined
      ? ("paid" as const)
      : c.req.query("canceled") !== undefined
        ? ("canceled" as const)
        : null;
  return {
    product: { name: PRODUCT.name, price: formatPrice(PRODUCT) },
    notice,
  };
});

export const head = defineHead(() => ({
  title: "Checkout",
  meta: [
    { name: "description", content: appBrand.description },
    { property: "og:title", content: `Checkout | ${appBrand.name}` },
    { property: "og:description", content: appBrand.description },
  ],
}));

// One action: the Buy button posts here, the server starts a Stripe Checkout
// Session with the secret key, and the buyer continues on Stripe's hosted
// page — no card data through the app, no client SDK. Failures answer
// `{ error }` so they render above the button; success redirects straight to
// Stripe (`c.redirect`), which works with and without JavaScript.
export const action = defineHandler(async (c) => {
  const secret = env.STRIPE_SECRET_KEY;
  if (!secret) {
    return c.json({ error: "Payments are not configured yet." }, 503);
  }
  const origin = new URL(c.req.url).origin;
  const body = new URLSearchParams({
    "payment_method_types[]": "card",
    mode: "payment",
    "line_items[0][price_data][currency]": PRODUCT.currency,
    "line_items[0][price_data][product_data][name]": PRODUCT.name,
    "line_items[0][price_data][unit_amount]": String(PRODUCT.unitAmount),
    "line_items[0][quantity]": "1",
    success_url: `${origin}/checkout?paid=1`,
    cancel_url: `${origin}/checkout?canceled=1`,
  });
  let session: { url?: unknown };
  try {
    const res = await fetch("https://api.stripe.com/v1/checkout/sessions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${secret}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body,
    });
    if (!res.ok) {
      return c.json({ error: "Couldn't start checkout — try again." }, 502);
    }
    session = (await res.json()) as { url?: unknown };
  } catch {
    return c.json({ error: "Couldn't start checkout — try again." }, 502);
  }
  if (typeof session.url !== "string" || !session.url.startsWith("https://")) {
    return c.json({ error: "Couldn't start checkout — try again." }, 502);
  }
  return c.redirect(session.url);
});
