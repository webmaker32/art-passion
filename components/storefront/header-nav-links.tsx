"use client";

import { Suspense } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  craftIdeasLink,
  getNavigationLinks,
  isNavigationLinkActive,
} from "@/components/storefront/navigation-links";

/**
 * The path is not known while Next prepares the page for a dynamic address
 * such as /categories/[slug]. Without this boundary that page fails with an
 * error once its saved copy is refreshed. The fallback is the same links with
 * none marked as current.
 */
export function HeaderNavLinks({ showIdeas = false }: { showIdeas?: boolean }) {
  return (
    <Suspense fallback={<NavLinks pathname="" showIdeas={showIdeas} />}>
      <CurrentNavLinks showIdeas={showIdeas} />
    </Suspense>
  );
}

/**
 * Desktop header links. This is the only part of the header that reads the
 * current path, so a route change re-renders these few links and not the
 * cart, account menu, mobile menu and welcome popup next to them (which made
 * header clicks slow to respond, as Vercel's toolbar showed).
 */
function CurrentNavLinks({ showIdeas }: { showIdeas: boolean }) {
  return <NavLinks pathname={usePathname()} showIdeas={showIdeas} />;
}

function NavLinks({ pathname, showIdeas }: { pathname: string; showIdeas: boolean }) {
  return (
    <nav
      aria-label="Main navigation"
      className="hidden items-center gap-5 lg:flex xl:gap-7"
    >
      {getNavigationLinks(showIdeas).map(({ href, label }) => {
        const active = isNavigationLinkActive(href, pathname);
        // The row is already full on narrow laptops, so this one waits for 1280px.
        const display = href === craftIdeasLink.href ? "hidden xl:inline-flex" : "inline-flex";
        return (
          <Link
            aria-current={active ? "page" : undefined}
            className={`${display} focus-visible:outline-gold-light after:bg-gold-light motion-safe:after:duration-interaction motion-safe:after:ease-interaction relative min-h-11 items-center rounded-sm py-2 text-sm font-medium transition-colors after:absolute after:inset-x-0 after:-bottom-0.5 after:h-0.5 after:origin-left after:scale-x-0 after:rounded-full hover-fine:hover:after:scale-x-100 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:after:scale-x-100 motion-safe:after:transition-transform motion-reduce:after:transition-none ${
              active
                ? "text-gold-light after:scale-x-100"
                : "text-brand-foreground hover-fine:hover:text-gold-light"
            }`}
            href={href}
            key={label}
          >
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
