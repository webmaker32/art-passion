export const navigationLinks = [
  { href: "/", label: "Home" },
  { href: "/products", label: "Shop" },
  { href: "/#categories", label: "Categories" },
  { href: "/custom-order", label: "Custom order" },
  { href: "/about", label: "About" },
  { href: "/contact", label: "Contact" },
  { href: "/track-order", label: "Track order" },
];

/** Shown only once an idea is published. */
export const craftIdeasLink = { href: "/craft-ideas", label: "Craft ideas" };

/** The menu links, with Craft ideas after "Custom order" when it has any. */
export function getNavigationLinks(showIdeas: boolean) {
  return showIdeas
    ? navigationLinks.flatMap((link) =>
        link.href === "/custom-order" ? [link, craftIdeasLink] : [link],
      )
    : navigationLinks;
}

export function isNavigationLinkActive(href: string, pathname: string) {
  if (href === "/#categories") {
    return pathname.startsWith("/categories");
  }
  if (href === "/products") {
    return pathname === "/products" || pathname.startsWith("/products/");
  }
  if (href === craftIdeasLink.href) {
    return pathname === href || pathname.startsWith(`${href}/`);
  }
  return pathname === href;
}
