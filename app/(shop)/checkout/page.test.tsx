import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CartView } from "@/lib/cart-types";

const { getCartMock, lastOrderMock, redirectMock, formMock } = vi.hoisted(() => {
  // siteConfig reads this once, when the page module is imported.
  process.env.CONTACT_EMAIL = "hello@example.test";
  return {
    getCartMock: vi.fn(),
    lastOrderMock: vi.fn(),
    formMock: vi.fn<(props: Record<string, unknown>) => null>(() => null),
    redirectMock: vi.fn((url: string) => {
      throw new Error(`NEXT_REDIRECT ${url}`);
    }),
  };
});

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({ redirect: redirectMock }));
vi.mock("next/server", () => ({ connection: vi.fn(async () => {}) }));
vi.mock("@/lib/cart", () => ({ getCart: getCartMock }));
vi.mock("@/lib/customer-auth", () => ({
  getCurrentCustomer: vi.fn(async () => null),
}));
vi.mock("@/lib/order-access", () => ({ getLastOrderNumber: lastOrderMock }));
vi.mock("@/components/storefront/checkout-form", () => ({
  CheckoutForm: formMock,
}));
vi.mock("@/components/storefront/checkout-summary", () => ({
  CheckoutSummary: () => null,
}));

import CheckoutPage from "@/app/(shop)/checkout/page";
import { siteConfig, type UrgentDeliverySettings } from "@/lib/site-config";

const emptyCart: CartView = {
  cartId: "cart-1",
  items: [],
  itemCount: 0,
  subtotal: 0,
  unavailableCount: 0,
};

beforeEach(() => {
  getCartMock.mockReset();
  lastOrderMock.mockReset();
  redirectMock.mockClear();
});

describe("CheckoutPage after an order is placed", () => {
  it("opens the order just placed instead of the cart when the cart is empty", async () => {
    // Placing the order empties the cart and refreshes /checkout before the
    // browser reaches the confirmation page.
    getCartMock.mockResolvedValue(emptyCart);
    lastOrderMock.mockResolvedValue("AP-2026-0001");

    await expect(CheckoutPage()).rejects.toThrow("NEXT_REDIRECT");

    expect(redirectMock).toHaveBeenCalledTimes(1);
    expect(redirectMock).toHaveBeenCalledWith("/order/AP-2026-0001");
  });

  it("still sends an empty cart to /cart when no order was just placed", async () => {
    getCartMock.mockResolvedValue(emptyCart);
    lastOrderMock.mockResolvedValue(null);

    await expect(CheckoutPage()).rejects.toThrow("NEXT_REDIRECT");

    expect(redirectMock).toHaveBeenCalledWith("/cart");
  });
});

describe("CheckoutPage delivery choice", () => {
  const mutableConfig = siteConfig as unknown as {
    urgentDelivery: UrgentDeliverySettings;
  };
  const original = mutableConfig.urgentDelivery;

  const item: CartView["items"][number] = {
    itemId: "item-1",
    variantId: "variant-1",
    productTitle: "Felt play set",
    productSlug: "felt-play-set",
    imageUrl: null,
    imageAlt: "Felt play set",
    variantLabel: "Rainbow",
    customisation: [],
    quantity: 1,
    unitPrice: 6000,
    stock: 4,
    madeToOrder: true,
    maxQuantity: 4,
    lineTotal: 6000,
    available: true,
    editable: true,
    message: null,
  };

  beforeEach(() => {
    formMock.mockClear();
    getCartMock.mockResolvedValue({
      ...emptyCart,
      items: [item],
      itemCount: 1,
      subtotal: 6000,
    });
  });

  afterEach(() => {
    mutableConfig.urgentDelivery = original;
  });

  it("gives the form both fees while urgent delivery is on", async () => {
    renderToStaticMarkup(await CheckoutPage());
    expect(formMock.mock.calls[0]?.[0].deliveryOptions).toMatchObject({
      standardFee: 0,
      urgentFee: 550,
      freeDeliveryThreshold: 5000,
      hasMadeToOrder: true,
    });
  });

  it("gives the form no choice while urgent delivery is off", async () => {
    mutableConfig.urgentDelivery = { ...original, enabled: false };
    renderToStaticMarkup(await CheckoutPage());
    expect(formMock).toHaveBeenCalled();
    expect(formMock.mock.calls[0]?.[0].deliveryOptions).toBeUndefined();
  });
});
