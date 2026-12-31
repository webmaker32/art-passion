import { describe, expect, it } from "vitest";
import {
  defaultCourier,
  deliveryRowLabel,
  trackingLink,
} from "@/lib/delivery";

describe("trackingLink", () => {
  it("puts a plain number in the PostEx link", () => {
    expect(trackingLink("POSTEX", " PX-12345 ")).toEqual({
      label: "Track with PostEx",
      href: "https://postex.pk/tracking?cn=PX-12345",
      includesNumber: true,
    });
  });

  it.each([
    "12 345",
    "123&cn=999",
    "../admin",
    "123#x",
    "javascript:alert(1)",
    '"><script>',
    "۱۲۳۴۵",
    "123",
    "1".repeat(41),
  ])("opens the plain PostEx page for the odd number %j", (number) => {
    expect(trackingLink("POSTEX", number)).toEqual({
      label: "Track with PostEx",
      href: "https://postex.pk/tracking",
      includesNumber: false,
    });
  });

  it("opens the Leopards page without the number", () => {
    expect(trackingLink("LEOPARDS", "LE123456")).toEqual({
      label: "Track with Leopards",
      href: "https://pk.leopardscourier.com/tracking",
      includesNumber: false,
    });
  });

  it.each([null, undefined, "", "   "])(
    "gives no link when the number is %j",
    (number) => {
      expect(trackingLink("POSTEX", number)).toBeNull();
      expect(trackingLink("LEOPARDS", number)).toBeNull();
    },
  );

  it.each(["OTHER", null, undefined] as const)(
    "gives no link when the courier is %s",
    (courier) => {
      expect(trackingLink(courier, "PX-12345")).toBeNull();
    },
  );
});

describe("delivery labels", () => {
  it("names urgent delivery on the fee row and keeps the plain label otherwise", () => {
    expect(deliveryRowLabel("URGENT")).toBe("Urgent delivery (Leopards Courier)");
    expect(deliveryRowLabel("STANDARD")).toBe("Delivery");
  });

  it("starts with the courier for the chosen method", () => {
    expect(defaultCourier("URGENT")).toBe("LEOPARDS");
    expect(defaultCourier("STANDARD")).toBe("POSTEX");
  });
});
