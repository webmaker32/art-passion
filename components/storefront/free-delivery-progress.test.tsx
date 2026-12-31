import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { FreeDeliveryProgress } from "@/components/storefront/free-delivery-progress";

afterEach(cleanup);

describe("FreeDeliveryProgress", () => {
  it.each([
    [true, "free standard delivery"],
    [false, "free delivery"],
  ])("when urgent delivery is available: %s, it offers %s", (urgentAvailable, words) => {
    const { container, rerender } = render(
      <FreeDeliveryProgress
        deliveryFee={350}
        subtotal={3000}
        threshold={5000}
        urgentAvailable={urgentAvailable}
      />,
    );
    expect(container).toHaveTextContent(`Add Rs 2,000 more for ${words}.`);

    rerender(
      <FreeDeliveryProgress
        deliveryFee={0}
        subtotal={5000}
        threshold={5000}
        urgentAvailable={urgentAvailable}
      />,
    );
    expect(container).toHaveTextContent(`Your order qualifies for ${words}.`);
  });
});
