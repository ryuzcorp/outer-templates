import { expect, test } from "bun:test";

import { renderHtml } from "ilha/test";

import {
  MAX_EMAIL,
  MAX_MESSAGE,
  MAX_NAME,
  contactErrors,
  emailError,
  messageError,
  nameError,
} from "./_contact.ts";
import Contact from "./contact.tsx";

test("blank fields are refused with a message", () => {
  expect(nameError("")).toBe("Tell us your name.");
  expect(emailError("")).toBe("We need an email to reply to.");
  expect(messageError("")).toBe("Write your message first.");
});

test("overlong fields are refused with a message", () => {
  expect(nameError("x".repeat(MAX_NAME + 1))).toBe(`Keep it under ${MAX_NAME} characters.`);
  expect(emailError(`${"x".repeat(MAX_EMAIL)}@example.com`)).toBe("That email doesn't look right.");
  expect(messageError("x".repeat(MAX_MESSAGE + 1))).toBe(
    `Keep it under ${MAX_MESSAGE} characters.`,
  );
});

test("shapeless values refuse instead of throwing", () => {
  expect(nameError(42)).toBe("Tell us your name.");
  expect(emailError(["a@example.com"])).toBe("We need an email to reply to.");
  expect(messageError({ text: "hi" })).toBe("Write your message first.");
  expect(contactErrors(null)).toEqual({
    name: "Tell us your name.",
    email: "We need an email to reply to.",
    message: "Write your message first.",
  });
});

test("bad emails are refused with a message", () => {
  for (const email of ["ada", "ada@", "ada@example", "a b@example.com"]) {
    expect(emailError(email)).toBe("That email doesn't look right.");
  }
});

test("values at the limit pass", () => {
  expect(nameError("x".repeat(MAX_NAME))).toBeNull();
  expect(messageError("x".repeat(MAX_MESSAGE))).toBeNull();
  expect(emailError("ada@example.com")).toBeNull();
  expect(contactErrors({ name: "Ada", email: "ada@example.com", message: "Hi" })).toEqual({});
});

test("renders the form controls disabled until the client mounts", async () => {
  const html = await renderHtml(() => <Contact />, { markers: false, snapshot: false });
  expect(html).toContain("<fieldset disabled");
  expect(html).toContain('id="contact-name"');
  expect(html).toContain('id="contact-email"');
  expect(html).toContain('id="contact-message"');
  expect(html).toContain("Send message");
});

test("the thank-you state stays hidden before the first success", async () => {
  const html = await renderHtml(() => <Contact />, { markers: false, snapshot: false });
  expect(html).not.toContain("your message was sent");
});
