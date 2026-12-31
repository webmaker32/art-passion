import { afterEach, describe, expect, it } from "vitest";
import {
  calculateShippingFee,
  UrgentDeliveryUnavailable,
} from "@/lib/shipping";
import {
  siteConfig,
  type UrgentDeliverySettings,
} from "@/lib/site-config";

// The fee is read when it is needed, so a test can change the setting.
const mutableConfig = siteConfig as unknown as {
  urgentDelivery: UrgentDeliverySettings;
};
const originalUrgent = mutableConfig.urgentDelivery;

afterEach(() => {
  mutableConfig.urgentDelivery = originalUrgent;
});

describe("calculateShippingFee", () => {
  it("charges Rs 350 below the free delivery threshold", () => {
    expect(calculateShippingFee(4999, "STANDARD")).toBe(350);
  });

  it("waives delivery at exactly Rs 5,000", () => {
    expect(calculateShippingFee(5000, "STANDARD")).toBe(0);
  });

  it("charges nothing for an empty cart", () => {
    expect(calculateShippingFee(0, "STANDARD")).toBe(0);
  });

  it("rejects negative or fractional subtotals", () => {
    expect(() => calculateShippingFee(-1, "STANDARD")).toThrow(RangeError);
    expect(() => calculateShippingFee(12.5, "STANDARD")).toThrow(RangeError);
  });
});

describe("urgent delivery fee", () => {
  it.each([1, 4999, 5000, 6000])(
    "charges the full Rs 550 on a subtotal of %i, with no free delivery",
    (subtotal) => {
      expect(calculateShippingFee(subtotal, "URGENT")).toBe(550);
    },
  );

  it("charges nothing for an empty cart", () => {
    expect(calculateShippingFee(0, "URGENT")).toBe(0);
  });

  it.each<[string, Partial<UrgentDeliverySettings>]>([
    ["switched off", { enabled: false }],
    ["fee missing", { fee: null }],
    ["fee zero", { fee: 0 }],
    ["fee negative", { fee: -550 }],
    ["fee fractional", { fee: 550.5 }],
  ])("throws, and never charges the standard fee, when %s", (_name, change) => {
    mutableConfig.urgentDelivery = { ...originalUrgent, ...change };
    for (const subtotal of [4999, 5000]) {
      expect(() => calculateShippingFee(subtotal, "URGENT")).toThrow(
        UrgentDeliveryUnavailable,
      );
    }
    expect(calculateShippingFee(4999, "STANDARD")).toBe(350);
    expect(calculateShippingFee(5000, "STANDARD")).toBe(0);
  });
});
