import { afterEach, describe, expect, it, vi } from "vitest";
import { calculateShippingFee } from "@/lib/shipping";
import { formatPrice } from "@/lib/format";
import {
  deliveryInfoLine,
  EASYPAISA_MISSING_MESSAGE,
  getUrgentDelivery,
  hasEasypaisaDetails,
  isOwnerTodo,
  siteConfig,
} from "@/lib/site-config";

describe("siteConfig delivery values", () => {
  it("keeps the agreed flat fee and free-delivery threshold", () => {
    expect(siteConfig.deliveryFee).toBe(350);
    expect(siteConfig.freeDeliveryThreshold).toBe(5000);
  });

  it("charges the configured fee one rupee below the threshold", () => {
    expect(calculateShippingFee(siteConfig.freeDeliveryThreshold - 1, "STANDARD")).toBe(
      siteConfig.deliveryFee,
    );
  });

  it("waives delivery at the configured threshold", () => {
    expect(calculateShippingFee(siteConfig.freeDeliveryThreshold, "STANDARD")).toBe(0);
  });

  it("builds the delivery line from the same values", () => {
    expect(deliveryInfoLine).toBe(
      `Standard delivery ${formatPrice(siteConfig.deliveryFee)}, free on orders of ${formatPrice(siteConfig.freeDeliveryThreshold)} or more`,
    );
    expect(deliveryInfoLine).toContain(
      `free on orders of ${formatPrice(siteConfig.freeDeliveryThreshold)} or more`,
    );
    expect(isOwnerTodo(deliveryInfoLine)).toBe(false);
  });
});

describe("delivery line while urgent delivery is off", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.resetModules();
  });

  it("keeps the older flat wording", async () => {
    // The line is built once, when the file loads, from a constant in the same
    // file. Refusing the fee during that load is the same as switching it off.
    vi.resetModules();
    vi.spyOn(Number, "isSafeInteger").mockReturnValue(false);
    const fresh = await import("@/lib/site-config");
    expect(fresh.getUrgentDelivery()).toBeNull();
    expect(fresh.deliveryInfoLine).toBe(
      `Flat ${formatPrice(350)} delivery, free delivery on orders of ${formatPrice(5000)} or more`,
    );
  });
});

describe("getUrgentDelivery", () => {
  const settings = { enabled: true, fee: 550, timing: "Within 48 hours" };

  it("offers urgent delivery for Rs 550", () => {
    expect(siteConfig.urgentDelivery.enabled).toBe(true);
    expect(getUrgentDelivery()).toEqual({
      fee: 550,
      timing:
        "Usually within 48 hours after we hand your parcel to Leopards Courier",
    });
    expect(getUrgentDelivery({ urgentDelivery: settings })).toEqual({
      fee: 550,
      timing: "Within 48 hours",
    });
  });

  it("is null when switched off, even with a fee", () => {
    expect(
      getUrgentDelivery({ urgentDelivery: { ...settings, enabled: false } }),
    ).toBeNull();
  });

  it.each([null, 0, -550, 550.5, Number.NaN, Number.POSITIVE_INFINITY])(
    "is null when the fee is %s",
    (fee) => {
      expect(getUrgentDelivery({ urgentDelivery: { ...settings, fee } })).toBeNull();
    },
  );
});

describe("siteConfig owner placeholders", () => {
  it("recognises the TODO(owner) marker", () => {
    expect(isOwnerTodo("TODO(owner): add the phone number")).toBe(true);
    expect(isOwnerTodo("Art Passion")).toBe(false);
  });

  it("leaves a non-empty value for every owner-supplied field", () => {
    const ownerSupplied = [
      siteConfig.whatsappNumber,
      siteConfig.contactEmail,
      siteConfig.instagramUrl,
      siteConfig.facebookUrl,
      siteConfig.city,
      siteConfig.easypaisaAccountName,
      siteConfig.easypaisaNumber,
    ];

    for (const value of ownerSupplied) {
      expect(value.trim().length).toBeGreaterThan(0);
    }
  });
});

describe("hasEasypaisaDetails", () => {
  it("is true only when both the account name and number are set", () => {
    const name = "Art Passion";
    const number = "03001234567";
    const todo = "TODO(owner): add the Easypaisa mobile number";
    expect(
      hasEasypaisaDetails({ easypaisaAccountName: name, easypaisaNumber: number }),
    ).toBe(true);
    expect(
      hasEasypaisaDetails({ easypaisaAccountName: name, easypaisaNumber: todo }),
    ).toBe(false);
    expect(
      hasEasypaisaDetails({ easypaisaAccountName: todo, easypaisaNumber: number }),
    ).toBe(false);
  });

  it("gives customers a safe instruction instead of placeholder text", () => {
    expect(EASYPAISA_MISSING_MESSAGE).toBe(
      "Please message us for payment details before sending money.",
    );
    expect(EASYPAISA_MISSING_MESSAGE).not.toContain("TODO");
  });
});
