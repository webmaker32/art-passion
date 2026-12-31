import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { actions, toast } = vi.hoisted(() => ({
  actions: { paid: vi.fn(), ship: vi.fn() },
  toast: { success: vi.fn(), error: vi.fn() },
}));

vi.mock("@/actions/admin-orders", () => ({
  markOrderPaid: actions.paid,
  shipOrder: actions.ship,
  markOrderProcessing: vi.fn(),
  markOrderDelivered: vi.fn(),
  cancelOrder: vi.fn(),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("sonner", () => ({ toast }));

import { OrderStatusPanel } from "@/components/admin/order-status-panel";

const whatsappHref = "https://wa.me/923001234567?text=Hello";
const linkName = "Message customer on WhatsApp";

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(() => {
  cleanup();
});

/** Presses a status button, then the same step's button in the dialog. */
async function confirm(user: ReturnType<typeof userEvent.setup>, name: RegExp) {
  await user.click(screen.getByRole("button", { name }));
  const dialog = await screen.findByRole("dialog");
  await user.click(within(dialog).getByRole("button", { name }));
}

describe("OrderStatusPanel after a status email", () => {
  it.each([
    [true, "Email failed: we could not confirm it was sent."],
    [false, "Email sent to the customer."],
  ])("offers WhatsApp beside the note: %s", async (offerWhatsApp, text) => {
    actions.paid.mockResolvedValue({
      success: true,
      message: "Order marked as paid.",
      email: { text, offerWhatsApp },
    });
    const user = userEvent.setup();
    render(
      <OrderStatusPanel
        deliveryMethod="STANDARD"
        orderNumber="AP-2026-0001"
        status="PENDING"
        whatsappHref={whatsappHref}
      />,
    );
    // Mounted before there is a note, so screen readers announce it.
    const status = screen.getByRole("status");
    expect(status).toBeEmptyDOMElement();

    await confirm(user, /paid/i);

    expect(await screen.findByText(text)).toBe(status);
    // The change itself is saved, so it is never shown as an error.
    expect(toast.success).toHaveBeenCalledWith("Order marked as paid.");
    expect(toast.error).not.toHaveBeenCalled();
    const link = screen.queryByRole("link", { name: linkName });
    if (offerWhatsApp) expect(link).toHaveAttribute("href", whatsappHref);
    else expect(link).not.toBeInTheDocument();
  });

  it("starts an urgent order on Leopards and sends the picked courier", async () => {
    actions.ship.mockResolvedValue({ success: true, message: "Order marked as shipped." });
    const user = userEvent.setup();
    render(
      <OrderStatusPanel
        deliveryMethod="URGENT"
        orderNumber="AP-2026-0001"
        status="PROCESSING"
        whatsappHref={whatsappHref}
      />,
    );

    await user.click(screen.getByRole("button", { name: /ship/i }));
    const dialog = within(await screen.findByRole("dialog"));
    expect(dialog.getByLabelText("Courier")).toHaveValue("LEOPARDS");
    expect(dialog.queryByText(/The customer chose/)).not.toBeInTheDocument();

    await user.selectOptions(dialog.getByLabelText("Courier"), "POSTEX");
    expect(dialog.getByText(/The customer chose/)).toHaveTextContent(
      "Urgent delivery (Leopards Courier)",
    );
    await user.selectOptions(dialog.getByLabelText("Courier"), "LEOPARDS");
    await user.type(dialog.getByLabelText(/Tracking number/), "LE123456");
    await user.click(dialog.getByRole("button", { name: /ship/i }));

    expect(actions.ship).toHaveBeenCalledWith({
      orderNumber: "AP-2026-0001",
      courier: "LEOPARDS",
      courierName: "",
      trackingNumber: "LE123456",
    });
  });
});

describe("cancelling an order", () => {
  it.each([
    ["PENDING", false],
    ["PAID", true],
    ["PROCESSING", true],
  ] as const)("a %s order shows the manual refund warning: %s", async (status, shown) => {
    const user = userEvent.setup();
    render(
      <OrderStatusPanel
        deliveryMethod="STANDARD"
        orderNumber="AP-2026-0001"
        status={status}
        whatsappHref={null}
      />,
    );
    await user.click(screen.getByRole("button", { name: /cancel/i }));
    const dialog = within(await screen.findByRole("dialog"));
    const warning = dialog.queryByText(/refund the customer automatically/);
    if (shown) expect(warning).toBeInTheDocument();
    else expect(warning).not.toBeInTheDocument();
  });
});
