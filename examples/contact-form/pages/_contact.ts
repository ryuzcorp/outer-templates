// The contact form's shared rules: one place for the field shapes and
// the validation messages. The server module and `bun test` both import
// this; it touches no bindings, so it stays trivially testable.
export interface ContactInput {
  name: string;
  email: string;
  message: string;
}

export interface ContactErrors {
  name?: string;
  email?: string;
  message?: string;
}

// Server-side field rules, mirrored by `maxlength` on the inputs. Names are
// short display names; the notify subject carries the name on one line.
export const MAX_NAME = 60;
export const MAX_EMAIL = 320;
export const MAX_MESSAGE = 2000;

// One field's inline error message, or null when the value is fine.
// Non-strings normalize to "" so the route answers 422 instead of throwing
// on `.trim()`.
export function nameError(name: unknown): string | null {
  const value = typeof name === "string" ? name.trim() : "";
  if (!value) {
    return "Tell us your name.";
  }
  if ([...value].length > MAX_NAME) {
    return `Keep it under ${MAX_NAME} characters.`;
  }
  return null;
}

export function emailError(email: unknown): string | null {
  const value = typeof email === "string" ? email.trim() : "";
  if (!value) {
    return "We need an email to reply to.";
  }
  if (value.length > MAX_EMAIL || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
    return "That email doesn't look right.";
  }
  return null;
}

export function messageError(message: unknown): string | null {
  const value = typeof message === "string" ? message.trim() : "";
  if (!value) {
    return "Write your message first.";
  }
  if ([...value].length > MAX_MESSAGE) {
    return `Keep it under ${MAX_MESSAGE} characters.`;
  }
  return null;
}

// The whole form's errors, keyed by field. An empty object means valid.
// The server answers it as the 422 `{ errors }` contract, so inline errors
// render next to their inputs.
export function contactErrors(body: unknown): ContactErrors {
  const input = typeof body === "object" && body !== null ? (body as Record<string, unknown>) : {};
  const errors: ContactErrors = {};
  const name = nameError(input["name"]);
  const email = emailError(input["email"]);
  const message = messageError(input["message"]);
  if (name) {
    errors.name = name;
  }
  if (email) {
    errors.email = email;
  }
  if (message) {
    errors.message = message;
  }
  return errors;
}

// A validated, trimmed submission. Call only after `contactErrors` passes.
export function contactInput(body: unknown): ContactInput {
  const input = body as Record<string, unknown>;
  return {
    name: (input["name"] as string).trim(),
    email: (input["email"] as string).trim(),
    message: (input["message"] as string).trim(),
  };
}
