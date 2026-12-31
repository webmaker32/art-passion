import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/db", () => ({ prisma: {} }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));

// jsdom has no ResizeObserver; the status tabs use one for their overflow hint.
vi.stubGlobal(
  "ResizeObserver",
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
);

import { AdminOrdersTable } from "@/components/admin/admin-orders-table";
import { OrdersFilterBar } from "@/components/admin/orders-filter-bar";
import type {
  AdminOrderListRow,
  AdminOrderStatusCounts,
} from "@/lib/queries/admin-orders";

const order: AdminOrderListRow = {
  id: "order-1",
  orderNumber: "AP-2026-0001",
  createdAt: new Date("2026-12-30T05:00:00.000Z"),
  customerName: "Ayesha Khan",
  customerPhone: "+923001234567",
  total: 4450,
  shipping: 550,
  status: "PENDING",
  deliveryMethod: "URGENT",
  paymentReportedAt: null,
  itemCount: 1,
  items: [{ productTitle: "Felt set", thumbnail: null }],
  extraItemCount: 0,
};

const UNPAID = "Not paid: do not ship";

/** The desktop row and the mobile card for the one order shown. */
function renderBoth(changes: Partial<AdminOrderListRow>) {
  render(<AdminOrdersTable orders={[{ ...order, ...changes }]} />);
  return [screen.getAllByRole("row")[1]!, screen.getByRole("listitem")].map(
    (element) => within(element),
  );
}

afterEach(() => {
  cleanup();
});

describe("urgent orders in the admin list", () => {
  it("marks an unpaid urgent order on the desktop row and the mobile card", () => {
    for (const view of renderBoth({ status: "PENDING" })) {
      expect(view.getByText("Urgent")).toBeInTheDocument();
      expect(view.getByText(UNPAID)).toBeInTheDocument();
    }
  });

  it("keeps the unpaid mark when the customer only reported a payment", () => {
    for (const view of renderBoth({ paymentReportedAt: new Date() })) {
      expect(view.getByText(UNPAID)).toBeInTheDocument();
    }
  });

  it.each(["PAID", "PROCESSING"] as const)(
    "shows Urgent without the unpaid mark once %s",
    (status) => {
      for (const view of renderBoth({ status })) {
        expect(view.getByText("Urgent")).toBeInTheDocument();
        expect(view.queryByText(UNPAID)).not.toBeInTheDocument();
      }
    },
  );

  it.each(["CANCELLED", "REFUNDED"] as const)(
    "never asks to ship or not ship a %s order",
    (status) => {
      for (const view of renderBoth({ status })) {
        expect(view.queryByText(UNPAID)).not.toBeInTheDocument();
      }
    },
  );

  it("puts neither mark on a standard order", () => {
    for (const view of renderBoth({ deliveryMethod: "STANDARD" })) {
      expect(view.queryByText("Urgent")).not.toBeInTheDocument();
      expect(view.queryByText(UNPAID)).not.toBeInTheDocument();
    }
  });
});

describe("Urgent, not shipped tab", () => {
  it("links to its filter and shows its count", () => {
    render(
      <OrdersFilterBar
        counts={{ URGENT_NOT_SHIPPED: 3 } as AdminOrderStatusCounts}
        dateRange="all"
        paymentReported={false}
        search=""
        status="ACTIVE"
      />,
    );
    const tab = screen.getByRole("link", { name: /Urgent, not shipped/ });
    expect(tab).toHaveAttribute("href", "/admin/orders?status=URGENT_NOT_SHIPPED");
    expect(tab).toHaveTextContent("3");
  });
});
