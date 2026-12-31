import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { OrderTracking } from "@/components/storefront/order-tracking";

afterEach(() => {
  cleanup();
});

describe("OrderTracking", () => {
  it("links to PostEx in a new tab without telling it where the customer came from", () => {
    render(
      <OrderTracking
        courier="POSTEX"
        courierName="PostEx"
        trackingNumber="PX-12345"
      />,
    );
    const link = screen.getByRole("link", { name: /^Track with PostEx/ });
    expect(link).toHaveAttribute("href", "https://postex.pk/tracking?cn=PX-12345");
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
    expect(screen.getByText("Courier: PostEx")).toBeInTheDocument();
    expect(screen.getByText("Tracking number: PX-12345")).toBeInTheDocument();
    expect(screen.queryByText(/paste it/)).not.toBeInTheDocument();
  });

  it("asks the customer to paste the number on the Leopards page", () => {
    render(
      <OrderTracking
        courier="LEOPARDS"
        courierName="Leopards Courier"
        trackingNumber="LE123456"
      />,
    );
    expect(
      screen.getByRole("link", { name: /^Track with Leopards/ }),
    ).toHaveAttribute("href", "https://pk.leopardscourier.com/tracking");
    expect(screen.getByText(/paste it on the courier's page/)).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Copy tracking number" }),
    ).toBeInTheDocument();
  });

  it.each([null, "OTHER"] as const)(
    "shows a typed courier name as plain text when the courier is %s",
    (courier) => {
      render(
        <OrderTracking
          courier={courier}
          courierName="PostEx https://evil.example"
          trackingNumber="PX-12345"
        />,
      );
      expect(
        screen.getByText("Courier: PostEx https://evil.example"),
      ).toBeInTheDocument();
      expect(screen.getByText("Tracking number: PX-12345")).toBeInTheDocument();
      expect(screen.queryByRole("link")).not.toBeInTheDocument();
    },
  );

  it("shows nothing before there are courier details", () => {
    const { container } = render(
      <OrderTracking courier={null} courierName={null} trackingNumber={null} />,
    );
    expect(container).toBeEmptyDOMElement();
  });
});
