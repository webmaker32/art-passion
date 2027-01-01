import { readFileSync } from "node:fs";
import { join } from "node:path";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const { pathname, showIdeaLinks } = vi.hoisted(() => ({
  pathname: { current: "/products/felt-book" },
  showIdeaLinks: vi.fn(),
}));
vi.mock("next/navigation", () => ({ usePathname: () => pathname.current }));

// For SiteHeader, which looks up whether to show the Craft ideas link.
vi.mock("@/lib/queries/craft-ideas", () => ({ showIdeaLinks }));
vi.mock("@/lib/cart", () => ({ getCart: vi.fn() }));
vi.mock("@/lib/customer-auth", () => ({ getCurrentCustomer: vi.fn() }));
vi.mock("@/lib/customer-google", () => ({ isGoogleLoginEnabled: vi.fn() }));
vi.mock("@/lib/customer-admin-link", () => ({ customerSeesAdminLink: vi.fn() }));
vi.mock("@/components/storefront/site-header-presentation", () => ({
  SiteHeaderPresentation: () => null,
}));

import { HeaderNavLinks } from "@/components/storefront/header-nav-links";
import { SiteHeader } from "@/components/storefront/site-header";

afterEach(cleanup);

describe("HeaderNavLinks", () => {
  it("marks the section the visitor is in", () => {
    render(<HeaderNavLinks />);
    expect(screen.getByRole("link", { name: "Shop" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "Home" })).not.toHaveAttribute("aria-current");
  });

  it("links to Craft ideas only once one is published, and not on narrow laptops", () => {
    const { rerender } = render(<HeaderNavLinks />);
    expect(screen.queryByRole("link", { name: "Craft ideas" })).not.toBeInTheDocument();

    rerender(<HeaderNavLinks showIdeas />);
    const link = screen.getByRole("link", { name: "Craft ideas" });
    expect(link).toHaveAttribute("href", "/craft-ideas");
    expect(link).toHaveClass("hidden", "xl:inline-flex");
    expect(link).not.toHaveClass("inline-flex");
    expect(screen.getByRole("link", { name: "Shop" })).not.toHaveClass("hidden");
  });

  it.each([true, false])("gets showIdeas=%s from the header, also while it loads", async (shown) => {
    showIdeaLinks.mockResolvedValue(shown);
    const { fallback, children } = (await SiteHeader()).props;
    expect(fallback.props.showIdeas).toBe(shown);
    expect(children.props.showIdeas).toBe(shown);
  });

  it("is the only part of the header that reads the path", () => {
    // A usePathname() in the header itself would re-render the cart, account
    // menu, mobile menu and welcome popup on every link click.
    const header = readFileSync(
      join(process.cwd(), "components/storefront/site-header-presentation.tsx"),
      "utf8",
    );
    expect(header).not.toMatch(/usePathname/);
    expect(header).toMatch(/<HeaderNavLinks showIdeas=\{showIdeas\} \/>/);
  });
});
