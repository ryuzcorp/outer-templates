import { env } from "cloudflare:workers";
import { defineHandler, defineHead } from "void";

import { contactErrors, contactInput } from "./_contact.ts";
import { appBrand } from "./_brand.ts";

// D1 is the app's database. The table lives in `db/migrations/`
// (0001_contact.sql creates it): dev-server startup and `void db migrate`
// apply it locally, and Outer applies the committed files on deploy before
// the new code goes live. The CREATE below stays as a backstop — `vite
// preview` runs no migrations, so a fresh local DB would otherwise miss the
// table. It matches the migrated schema, `IF NOT EXISTS`, so the two can
// never disagree. Nothing is kept in module scope: the app can sleep
// between requests, and only D1 survives.
async function database() {
  await env.DB.prepare(
    "CREATE TABLE IF NOT EXISTS contact (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, email TEXT NOT NULL, message TEXT NOT NULL)",
  ).run();
  return env.DB;
}

// The platform injects these two Worker vars at every deploy, so there is
// no key to store and no config to commit. Declared here so `env`
// typechecks (`env` from `cloudflare:workers` is `Cloudflare.Env`, which
// projects extend by redeclaration); both stay optional because a local
// checkout without them still builds and saves to D1.
declare global {
  namespace Cloudflare {
    interface Env {
      OUTER_NOTIFY_URL?: string;
      OUTER_NOTIFY_TOKEN?: string;
    }
  }
}

// Tell the app's owner and collaborators about the new message. The
// platform injects `OUTER_NOTIFY_URL` and `OUTER_NOTIFY_TOKEN` at every
// deploy, so there is no key to store and no recipient to pass: Outer
// emails whoever is subscribed. Best effort — the D1 row is the record, so
// a failed or slow notification never fails the submission: the call gives
// up after 5 s. The name is flattened to one line for the notify subject,
// which refuses every control character (tabs included).
async function notifyOwner(name: string, email: string, message: string): Promise<void> {
  const url = env.OUTER_NOTIFY_URL;
  const token = env.OUTER_NOTIFY_TOKEN;
  if (!url || !token) {
    return;
  }
  const from = name.replace(/\p{Cc}+/gu, " ").trim() || "Someone";
  try {
    await fetch(url, {
      signal: AbortSignal.timeout(5_000),
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        subject: `New contact from ${from}`,
        text: `${name} <${email}> wrote:\n\n${message}`,
      }),
    });
  } catch {
    // The message is already saved below; a lost notification is not a
    // lost message.
  }
}

export const loader = defineHandler(async () => {
  return {};
});

export const head = defineHead(() => ({
  title: "Contact",
  meta: [
    { name: "description", content: appBrand.description },
    { property: "og:title", content: `Contact | ${appBrand.name}` },
    { property: "og:description", content: appBrand.description },
  ],
}));

// One action per page; the form posts here. Validation failures answer 422
// with `{ errors }` so they render inline; success answers nothing — Void
// re-runs the loader and the client applies the page JSON in place, which
// flips the form to its thank-you state.
export const action = defineHandler(async (c) => {
  const body: unknown = await c.req.json().catch(() => null);
  const errors = contactErrors(body);
  if (errors.name || errors.email || errors.message) {
    return c.json({ errors }, 422);
  }
  const input = contactInput(body);
  const db = await database();
  await db
    .prepare("INSERT INTO contact (name, email, message) VALUES (?, ?, ?)")
    .bind(input.name, input.email, input.message)
    .run();
  await notifyOwner(input.name, input.email, input.message);
});
