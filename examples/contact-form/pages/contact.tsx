import { Form, useForm } from "@ilha/void";
import { atom, batch, watch } from "ilha";

import { MAX_EMAIL, MAX_MESSAGE, MAX_NAME } from "./_contact.ts";

export default function Contact() {
  const sent = useForm("/contact" as string, { name: "", email: "", message: "" });
  // A success clears the typed text (form state survives the prop refresh)
  // and flips the page to its thank-you state. Validation failures never
  // set `wasSuccessful`, so the text stays for fixing. `cleared` makes the
  // clear one-shot: `wasSuccessful` stays set until the next submit, and a
  // render in between must not wipe text typed for that submit.
  const cleared = atom(false);
  if (sent.pending && cleared()) {
    cleared.set(false);
  }
  if (sent.wasSuccessful && !cleared()) {
    batch(() => {
      cleared.set(true);
      sent.setData("name", "");
      sent.setData("email", "");
      sent.setData("message", "");
    });
  }
  const thanks = sent.wasSuccessful && !sent.pending;
  // The form is server-rendered, but its handler exists only after the
  // client hydrates: a click before that would be lost. Controls stay
  // disabled until then.
  const mounted = atom(false);
  watch.once(() => {
    if (typeof window === "undefined") {
      return;
    }
    mounted.set(true);
  });

  return (
    <div class="flex flex-col gap-5">
      <section class="card bg-base-100 shadow-sm">
        <div class="card-body gap-4">
          <h1 class="card-title text-2xl sm:text-3xl">Contact</h1>
          <p class="m-0 text-[13px] opacity-60">
            Send us a message — it lands in our inbox and we get an email about it.
          </p>
          {thanks ? (
            <div role="status" class="alert alert-success alert-soft">
              <span>Thanks — your message was sent.</span>
            </div>
          ) : null}
          <Form form={sent}>
            <fieldset disabled={!mounted()} class="flex min-w-0 flex-col gap-4">
              <label class="form-control min-w-0">
                <span class="label">
                  <span class="label-text">Your name</span>
                </span>
                <input
                  id="contact-name"
                  name="name"
                  type="text"
                  autocomplete="name"
                  maxlength={MAX_NAME}
                  value={sent.data.name}
                  oninput={(event) => sent.setData("name", event.currentTarget.value)}
                  placeholder="Ada Lovelace"
                  class="input min-h-11 w-full"
                />
                {sent.errors.name ? <span class="text-error mt-1">{sent.errors.name}</span> : null}
              </label>
              <label class="form-control min-w-0">
                <span class="label">
                  <span class="label-text">Email</span>
                </span>
                <input
                  id="contact-email"
                  name="email"
                  type="email"
                  autocomplete="email"
                  maxlength={MAX_EMAIL}
                  value={sent.data.email}
                  oninput={(event) => sent.setData("email", event.currentTarget.value)}
                  placeholder="ada@example.com"
                  class="input min-h-11 w-full"
                />
                {sent.errors.email ? (
                  <span class="text-error mt-1">{sent.errors.email}</span>
                ) : null}
              </label>
              <label class="form-control min-w-0">
                <span class="label">
                  <span class="label-text">Message</span>
                </span>
                <textarea
                  id="contact-message"
                  name="message"
                  rows={5}
                  maxlength={MAX_MESSAGE}
                  value={sent.data.message}
                  oninput={(event) => sent.setData("message", event.currentTarget.value)}
                  placeholder="What can we help with?"
                  class="textarea min-h-28 w-full"
                />
                {sent.errors.message ? (
                  <span class="text-error mt-1">{sent.errors.message}</span>
                ) : null}
              </label>
              <button type="submit" disabled={sent.pending} class="btn btn-primary min-h-11">
                {sent.pending ? "Sending…" : "Send message"}
              </button>
            </fieldset>
          </Form>
        </div>
      </section>
    </div>
  );
}
