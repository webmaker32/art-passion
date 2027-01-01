import { Suspense } from "react";
import { getCart } from "@/lib/cart";
import { emptyCartView } from "@/lib/cart-types";
import { customerSeesAdminLink } from "@/lib/customer-admin-link";
import { getCurrentCustomer } from "@/lib/customer-auth";
import { isGoogleLoginEnabled } from "@/lib/customer-google";
import { showIdeaLinks } from "@/lib/queries/craft-ideas";
import { calculateShippingFee } from "@/lib/shipping";
import { getUrgentDelivery, siteConfig } from "@/lib/site-config";
import { SiteHeaderPresentation } from "@/components/storefront/site-header-presentation";

export async function SiteHeader() {
  const showIdeas = await showIdeaLinks();
  return (
    <Suspense
      fallback={
        <SiteHeaderPresentation
          cart={emptyCartView()}
          deliveryFee={0}
          freeDeliveryThreshold={siteConfig.freeDeliveryThreshold}
          showIdeas={showIdeas}
          urgentAvailable={getUrgentDelivery() !== null}
        />
      }
    >
      <HeaderWithCart showIdeas={showIdeas} />
    </Suspense>
  );
}

async function HeaderWithCart({ showIdeas }: { showIdeas: boolean }) {
  // A failed account lookup must never take the header down.
  const [cart, customer] = await Promise.all([
    getCart(),
    getCurrentCustomer().catch(() => null),
  ]);
  // Decided here on the server; the client only renders it.
  const showAdminLink = customer
    ? await customerSeesAdminLink(customer.id, customer.email).catch(() => false)
    : false;
  return (
    <SiteHeaderPresentation
      account={customer ? { name: customer.name, showAdminLink } : null}
      cart={cart}
      deliveryFee={calculateShippingFee(cart.subtotal, "STANDARD")}
      googleEnabled={isGoogleLoginEnabled()}
      showIdeas={showIdeas}
      freeDeliveryThreshold={siteConfig.freeDeliveryThreshold}
      urgentAvailable={getUrgentDelivery() !== null}
    />
  );
}
