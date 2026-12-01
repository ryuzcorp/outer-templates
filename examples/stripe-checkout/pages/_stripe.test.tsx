import { expect, test } from "bun:test";

import { renderHtml } from "ilha/test";

import {
  PRODUCT,
  WEBHOOK_TOLERANCE_S,
  formatPrice,
  parseSignatureHeader,
  signatureMatches,
} from "./_stripe.ts";
import Checkout from "./checkout.tsx";

const SECRET = "whsec_test_vector_secret";

async function sign(secret: string, data: string): Promise<string> {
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

function header(t: number, v1: string[]): string {
  return [`t=${t}`, ...v1.map((v) => `v1=${v}`)].join(",");
}

const NOW_S = 1_800_000_000;

test("the product price reads in dollars", () => {
  expect(formatPrice(PRODUCT)).toBe("$25.00");
  expect(formatPrice({ name: "X", unitAmount: 1, currency: "usd" })).toBe("$0.01");
});

test("malformed signature headers parse as null", () => {
  expect(parseSignatureHeader(null)).toBeNull();
  expect(parseSignatureHeader("")).toBeNull();
  expect(parseSignatureHeader("v1=abc")).toBeNull();
  expect(parseSignatureHeader("t=notanumber,v1=abc")).toBeNull();
  expect(parseSignatureHeader("t=123")).toBeNull();
});

test("a live Stripe signature verifies", async () => {
  const payload = JSON.stringify({ id: "evt_1", type: "checkout.session.completed" });
  const t = NOW_S;
  const signed = await sign(SECRET, `${t}.${payload}`);
  expect(
    await signatureMatches({ payload, header: header(t, [signed]), secret: SECRET, nowS: NOW_S }),
  ).toBe(true);
});

test("a tampered payload refuses", async () => {
  const payload = JSON.stringify({ id: "evt_1", type: "checkout.session.completed" });
  const t = NOW_S;
  const signed = await sign(SECRET, `${t}.${payload}`);
  expect(
    await signatureMatches({
      payload: `${payload} `,
      header: header(t, [signed]),
      secret: SECRET,
      nowS: NOW_S,
    }),
  ).toBe(false);
});

test("the wrong secret refuses", async () => {
  const payload = '{"id":"evt_1"}';
  const t = NOW_S;
  const signed = await sign("whsec_somebody_elses", `${t}.${payload}`);
  expect(
    await signatureMatches({ payload, header: header(t, [signed]), secret: SECRET, nowS: NOW_S }),
  ).toBe(false);
});

test("stale and future timestamps refuse", async () => {
  const payload = '{"id":"evt_1"}';
  for (const t of [NOW_S - WEBHOOK_TOLERANCE_S - 1, NOW_S + WEBHOOK_TOLERANCE_S + 1]) {
    const signed = await sign(SECRET, `${t}.${payload}`);
    expect(
      await signatureMatches({ payload, header: header(t, [signed]), secret: SECRET, nowS: NOW_S }),
    ).toBe(false);
  }
  // At the boundary it still passes: the tolerance is inclusive.
  for (const t of [NOW_S - WEBHOOK_TOLERANCE_S, NOW_S + WEBHOOK_TOLERANCE_S]) {
    const signed = await sign(SECRET, `${t}.${payload}`);
    expect(
      await signatureMatches({ payload, header: header(t, [signed]), secret: SECRET, nowS: NOW_S }),
    ).toBe(true);
  }
});

test("a rotation accepts any live v1", async () => {
  const payload = '{"id":"evt_1"}';
  const t = NOW_S;
  const stale = await sign("whsec_old_secret", `${t}.${payload}`);
  const live = await sign(SECRET, `${t}.${payload}`);
  expect(
    await signatureMatches({
      payload,
      header: header(t, [stale, live]),
      secret: SECRET,
      nowS: NOW_S,
    }),
  ).toBe(true);
  expect(
    await signatureMatches({
      payload,
      header: header(t, [stale, "0".repeat(64)]),
      secret: SECRET,
      nowS: NOW_S,
    }),
  ).toBe(false);
});

test("a missing secret or header refuses instead of throwing", async () => {
  expect(await signatureMatches({ payload: "{}", header: null, secret: SECRET, nowS: NOW_S })).toBe(
    false,
  );
  const signed = await sign(SECRET, `${NOW_S}.{"id":"evt_1"}`);
  expect(
    await signatureMatches({
      payload: '{"id":"evt_1"}',
      header: header(NOW_S, [signed]),
      secret: "",
      nowS: NOW_S,
    }),
  ).toBe(false);
});

test("renders the product with a buy control disabled until the client mounts", async () => {
  const html = await renderHtml(
    () => <Checkout product={{ name: "Example print", price: "$25.00" }} notice={null} />,
    { markers: false, snapshot: false },
  );
  expect(html).toContain("<fieldset disabled");
  expect(html).toContain("Example print");
  expect(html).toContain("$25.00");
  expect(html).toContain("Buy for $25.00");
});

test("the paid notice stays hidden before a success redirect", async () => {
  const html = await renderHtml(
    () => <Checkout product={{ name: "Example print", price: "$25.00" }} notice={null} />,
    { markers: false, snapshot: false },
  );
  expect(html).not.toContain("Payment confirmed");
});

test("the paid and canceled notices render after the redirect back", async () => {
  const paid = await renderHtml(
    () => <Checkout product={{ name: "Example print", price: "$25.00" }} notice="paid" />,
    { markers: false, snapshot: false },
  );
  expect(paid).toContain("Payment confirmed");
  const canceled = await renderHtml(
    () => <Checkout product={{ name: "Example print", price: "$25.00" }} notice="canceled" />,
    { markers: false, snapshot: false },
  );
  expect(canceled).toContain("no charge was made");
});
