"use client";

import { useEffect, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { requestPasswordReset } from "@/actions/customer-auth";
import {
  AuthField,
  FormAlert,
  SubmitButton,
} from "@/components/account/auth-fields";
import { useAuthSubmit } from "@/components/account/use-auth-submit";
import {
  forgotPasswordSchema,
  type ForgotPasswordInput,
} from "@/lib/customer-schema";

export function ForgotPasswordForm() {
  const [sent, setSent] = useState(false);
  const sentRef = useRef<HTMLDivElement>(null);
  // The form and its focused button are gone, so move focus to the message.
  useEffect(() => {
    if (sent) sentRef.current?.focus();
  }, [sent]);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<ForgotPasswordInput>({
    mode: "onTouched",
    resolver: zodResolver(forgotPasswordSchema),
    defaultValues: { email: "" },
  });
  const { pending, alert, run } = useAuthSubmit(setError);

  if (sent) {
    // The same message whether or not the email has an account.
    return (
      <div
        className="focus-visible:outline-ring rounded-xl focus-visible:outline-2 focus-visible:outline-offset-2"
        ref={sentRef}
        tabIndex={-1}
      >
        <FormAlert tone="success">
          <p className="font-semibold">Check your email</p>
          <p className="text-muted-foreground mt-1">
            If an account uses that address, we have sent a link to choose a new
            password. It works for 1 hour. Check your spam folder if it does not
            arrive in a few minutes.
          </p>
        </FormAlert>
        {/* Next keeps this page's state when the customer leaves and comes
            back, so there must be a way to return to the form. */}
        <button
          className="text-brand dark:text-gold-light hover-fine:hover:underline focus-visible:outline-ring mx-auto mt-3 flex min-h-11 items-center rounded-sm text-sm font-semibold underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2"
          onClick={() => setSent(false)}
          type="button"
        >
          Use a different email
        </button>
      </div>
    );
  }

  return (
    <form
      aria-busy={pending}
      className="space-y-5"
      method="post"
      noValidate
      onSubmit={handleSubmit((values) =>
        run(() => requestPasswordReset(values), () => setSent(true)),
      )}
    >
      <AuthField
        autoCapitalize="none"
        autoComplete="email"
        error={errors.email?.message}
        id="forgot-email"
        inputMode="email"
        label="Email"
        spellCheck={false}
        type="email"
        {...register("email")}
      />
      {alert ? <FormAlert tone={alert.tone}>{alert.message}</FormAlert> : null}
      <SubmitButton pending={pending} pendingLabel="Sending…">
        Send reset link
      </SubmitButton>
    </form>
  );
}
