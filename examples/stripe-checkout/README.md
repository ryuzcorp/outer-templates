# Stripe checkout

This example adds one-product Stripe Checkout at `/checkout`: a Buy button sends the buyer to Stripe's hosted card page, and Stripe POSTs a signed event to `POST /webhooks/stripe`, which verifies the signature and records the paid order in D1. No card data touches the app and there is no client SDK — the secret key stays server-side in a secret.

## What `add_example` does

In one commit: copies `pages/_stripe.ts` (product constants, price formatting, signature check), `pages/checkout.tsx` (the product page), `pages/checkout.server.ts` (loader + Buy action), `routes/webhooks/stripe.ts` (the verified endpoint), `pages/_stripe.test.tsx` (signature vectors + render tests), and `db/migrations/0001_stripe.sql` (renumbered past your migrations, never reused); adds the Checkout line to `pages/_nav.ts` with the `CreditCard` icon.

## Set the secrets, then tell Stripe where to call

Keys live outside the code and apply on the next deploy ([Secrets](/agents/security/secrets)):

1. In the Stripe Dashboard, grab the test secret key (`sk_test_…`; live keys start `sk_live_…`).
2. Set it: `set_secret {app, key: "STRIPE_SECRET_KEY", value: "sk_test_…"}` (MCP), or Console → Secrets.
3. Add the endpoint in the Dashboard under Developers → Webhooks: `https://<slug>.outer.now/webhooks/stripe`, listening to `checkout.session.completed`. Stripe shows the signing secret (`whsec_…`) for that endpoint.
4. Set it: `set_secret {app, key: "STRIPE_WEBHOOK_SECRET", value: "whsec_…"}`.
5. Deploy, open `/checkout`, and pay with card `4242 4242 4242 4242` (any future date, any CVC). The success redirect lands back on `/checkout?paid=1`; the paid order lands in the `orders` table (read it with `db_query`).

For local work, forward events with the Stripe CLI: `stripe listen --forward-to localhost:<port>/webhooks/stripe` and use the printed `whsec_…` as the webhook secret.

## Customise

- Change the product in `pages/_stripe.ts` (`PRODUCT` name, `unitAmount` integer cents, `currency`): the page price, the Checkout Session, and the recorded order follow. Update the wording pinned in `pages/_stripe.test.tsx` alongside.
- Add a quantity or a second product by extending the Buy form and the `line_items` in `pages/checkout.server.ts`; keep amounts in integer cents.
- The success and cancel pages are `success_url`/`cancel_url` in `pages/checkout.server.ts`; the D1 row (written by the webhook) is the record, the `?paid=1` note is a courtesy.

## Without `add_example`

Call `examples stripe-checkout` to get the files, then in one commit: copy each file onto the same path (rename the migration past your highest number) and add the nav line (`CreditCard` icon). Then `check`, `ship`, and buy in test mode: a completed payment shows the paid note and writes one `orders` row; paying again (or Stripe retrying the event) writes no duplicate.

## Gotchas

- The webhook reads the raw body (`c.req.text()`): Stripe signs those exact bytes, so never verify a parse-then-reserialize round trip.
- Every signature check is mandatory — timestamp within 5 minutes, constant-time compare, 400 on failure — because the visitor-gate bypass lets machine POSTs to `/webhooks/` through on gated apps (browsers still meet the lock page). An unverified endpoint lets anyone forge a paid order.
- Stripe retries an event until the route answers 2xx: the insert is `INSERT OR IGNORE` on the unique session id, so a duplicate delivery records once.
- The buy action posts to `"/checkout"` — the shell owns `/`, so never point forms back at `/`.
- Controls render `disabled` until hydration (`mounted` atom): an early tap waits instead of firing a native GET submit. Keep the fieldset.
- `422 { errors }` is the form-field contract; action failures (`{ error }`, no secret / Stripe down) render above the button through `buy.error`.
