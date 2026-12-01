import { Form, useForm } from "@ilha/void";
import { atom, watch } from "ilha";

import type { Props } from "./checkout.server.ts";

export default function Checkout({ product, notice }: Props) {
  const buy = useForm("/checkout" as string, {});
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
          <h1 class="card-title text-2xl sm:text-3xl">Checkout</h1>
          <p class="m-0 text-[13px] opacity-60">
            Pay on Stripe's hosted page — your card never touches this app.
          </p>
          {notice === "paid" ? (
            <div role="status" class="alert alert-success alert-soft">
              <span>Payment confirmed — check your email for the receipt.</span>
            </div>
          ) : null}
          {notice === "canceled" ? (
            <div role="status" class="alert alert-warning alert-soft">
              <span>Checkout was canceled — no charge was made.</span>
            </div>
          ) : null}
          <div class="flex items-baseline justify-between gap-3 border-b border-base-300 pb-3">
            <span class="font-medium">{product.name}</span>
            <span class="text-lg font-semibold">{product.price}</span>
          </div>
          <Form form={buy}>
            <fieldset disabled={!mounted()} class="flex min-w-0 flex-col gap-4">
              {buy.error ? (
                <div role="alert" class="alert alert-error alert-soft">
                  <span>{buy.error.message}</span>
                </div>
              ) : null}
              <button type="submit" disabled={buy.pending} class="btn btn-primary min-h-11">
                {buy.pending ? "Starting checkout…" : `Buy for ${product.price}`}
              </button>
            </fieldset>
          </Form>
          <p class="m-0 text-[12px] opacity-50">
            Test mode: pay with card 4242 4242 4242 4242, any future date, any CVC.
          </p>
        </div>
      </section>
    </div>
  );
}
