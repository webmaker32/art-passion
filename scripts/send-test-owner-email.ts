/**
 * Sends one clearly labelled TEST email to ORDER_NOTIFY_EMAIL (or GMAIL_USER)
 * so the Gmail setup can be checked without placing a real order.
 *
 *   pnpm email:test-owner
 */
import dotenv from "dotenv";
import { createGmailTransport } from "../lib/email/client";
import { buildOwnerNewOrderEmail, type OwnerEmailOrder } from "../lib/email/template";

dotenv.config({ path: [".env.local", ".env"] });

const user = process.env.GMAIL_USER?.trim();
const appPassword = process.env.GMAIL_APP_PASSWORD?.replace(/\s+/g, "");
const to = process.env.ORDER_NOTIFY_EMAIL?.trim() || user;

const sampleOrder: OwnerEmailOrder = {
  orderNumber: "TEST-0000",
  createdAt: new Date(),
  status: "PENDING",
  paymentMethod: "WALLET_TRANSFER",
  subtotal: 3900,
  shipping: 350,
  deliveryMethod: "STANDARD",
  total: 4250,
  giftWrap: false,
  giftWrapFee: 0,
  customerName: "Test Customer",
  customerPhone: "03001234567",
  customerEmail: "test@example.com",
  addressLine1: "House 1, Test Street",
  addressLine2: "Test Block",
  city: "Islamabad",
  province: "Islamabad Capital Territory",
  postalCode: "44000",
  country: "Pakistan",
  giftNote: "This is a test gift note.",
  orderNotes: "This is a test order note. No real order was placed.",
  items: [
    {
      productTitle: "Test Felt Play Set",
      variantLabel: "Small set",
      quantity: 1,
      unitPrice: 3200,
    },
    {
      productTitle: "Test Coloring Kit",
      variantLabel: "One kit",
      quantity: 1,
      unitPrice: 700,
    },
  ],
};

async function main(): Promise<void> {
  if (!user || !appPassword || !to) {
    console.error(
      "Refusing to send: GMAIL_USER and GMAIL_APP_PASSWORD must both be set (in .env.local).",
    );
    process.exit(1);
  }

  const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000").replace(
    /\/+$/,
    "",
  );
  const message = buildOwnerNewOrderEmail(sampleOrder, {
    adminOrderUrl: `${siteUrl}/admin/orders/${sampleOrder.orderNumber}`,
  });

  console.log("Sending a TEST owner email from GMAIL_USER to ORDER_NOTIFY_EMAIL (or GMAIL_USER) ...");

  await createGmailTransport({ user, appPassword }).sendMail({
    from: { name: "Art Passion", address: user },
    to: { name: "", address: to },
    subject: `[TEST] ${message.subject}`,
    html: message.html,
    text: message.text,
  });

  console.log("TEST email sent. Check that inbox.");
}

main().catch((error: unknown) => {
  // The code only: Gmail's full reply can repeat the account address.
  const code = (error as { code?: unknown } | null)?.code;
  console.error(
    code === "EAUTH"
      ? "Gmail refused the login. Check GMAIL_USER and the app password."
      : `The TEST email could not be sent (${typeof code === "string" ? code : "unknown error"}).`,
  );
  process.exitCode = 1;
});
