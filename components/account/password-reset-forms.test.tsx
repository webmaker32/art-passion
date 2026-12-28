import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { requestPasswordReset, resetPassword } = vi.hoisted(() => ({
  requestPasswordReset: vi.fn(),
  resetPassword: vi.fn(),
}));
vi.mock("@/actions/customer-auth", () => ({ requestPasswordReset, resetPassword }));

import { ForgotPasswordForm } from "@/components/account/forgot-password-form";
import { ResetPasswordForm } from "@/components/account/reset-password-form";

beforeEach(() => {
  requestPasswordReset.mockReset();
  resetPassword.mockReset();
});
afterEach(cleanup);

describe("ForgotPasswordForm", () => {
  it("shows the same message for every address and moves focus to it", async () => {
    requestPasswordReset.mockResolvedValue({ success: true });
    const user = userEvent.setup();
    render(<ForgotPasswordForm />);
    await user.type(screen.getByLabelText("Email"), "anyone@example.com");
    await user.click(screen.getByRole("button", { name: "Send reset link" }));

    const message = await screen.findByText(/If an account uses that address/);
    expect(document.activeElement).toContainElement(message);

    await user.click(screen.getByRole("button", { name: "Use a different email" }));
    expect(screen.getByLabelText("Email")).toBeInTheDocument();
  });
});

describe("ResetPasswordForm", () => {
  async function submit(result: unknown) {
    resetPassword.mockResolvedValue(result);
    const user = userEvent.setup();
    render(<ResetPasswordForm token={"a".repeat(64)} />);
    await user.type(screen.getByLabelText("New password"), "new password");
    await user.click(screen.getByRole("button", { name: "Save new password" }));
    await screen.findByRole("alert");
  }

  it("offers a new link when this one has expired", async () => {
    await submit({ success: false, message: "Expired.", linkExpired: true });
    expect(screen.getByRole("link", { name: "Send me a new link" })).toHaveAttribute(
      "href",
      "/forgot-password",
    );
  });

  it("does not offer one for other errors", async () => {
    await submit({ success: false, message: "Something went wrong." });
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });
});
