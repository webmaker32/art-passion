import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

// While Next prepares a dynamic page such as /categories/[slug], the path is
// not known and usePathname() suspends. Anything without its own <Suspense>
// made the whole page fail with a 500 after something was added to a cart.
const { unknown } = vi.hoisted(() => ({ unknown: new Promise<never>(() => {}) }));
vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({
  usePathname: () => {
    throw unknown;
  },
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
}));
vi.mock("@/actions/customer-auth", () => ({ logOut: vi.fn() }));
vi.mock("@/actions/cart", () => ({}));
vi.mock("@/lib/queries/categories", () => ({ getAllCategories: vi.fn(async () => []) }));
vi.mock("@/components/storefront/site-header", () => ({ SiteHeader: () => null }));
vi.mock("@/components/storefront/site-footer", () => ({ SiteFooter: () => null }));

import { SiteHeaderPresentation } from "@/components/storefront/site-header-presentation";
import { StorefrontChrome } from "@/components/storefront/storefront-chrome";
import { emptyCartView } from "@/lib/cart-types";

afterEach(cleanup);

describe("while the page address is not known yet", () => {
  it("still shows the header, with no link marked as current", () => {
    render(
      <SiteHeaderPresentation
        account={null}
        cart={emptyCartView()}
        deliveryFee={0}
        freeDeliveryThreshold={5000}
        urgentAvailable
      />,
    );
    expect(screen.getByRole("button", { name: "Open navigation menu" })).toBeVisible();
    const shop = screen.getByRole("link", { name: "Shop" });
    expect(shop).toBeVisible();
    expect(shop).not.toHaveAttribute("aria-current");
  });

  it("still shows the page when the WhatsApp button has to wait", () => {
    vi.stubEnv("WHATSAPP_NUMBER", "923001234567");
    const { type: Fragment, props } = StorefrontChrome({ children: <p>Page content</p> });
    // The footer loads its own data on the server, so leave it out here.
    const parts = props.children.filter(
      (part: { type?: { name?: string } }) => part?.type?.name !== "StorefrontFooter",
    );
    render(<Fragment>{parts}</Fragment>);
    expect(screen.getByText("Page content")).toBeVisible();
    vi.unstubAllEnvs();
  });
});
