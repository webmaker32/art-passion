import { afterEach, describe, expect, it } from "vitest";
import {
  buildCustomerOrderEmail,
  buildCustomerPaidEmail,
  buildCustomerRequestEmail,
  buildCustomerShippedEmail,
  type StatusEmailOrder,
  type CustomerEmailRequest,
} from "@/lib/email/customer-templates";
import type { OwnerEmailOrder } from "@/lib/email/template";
import { EASYPAISA_MISSING_MESSAGE, siteConfig } from "@/lib/site-config";

// The builders read these settings when they run, so a test can change them.
const mutableConfig = siteConfig as unknown as Record<string, string>;
const originalConfig = { ...mutableConfig };

function useShopContact() {
  mutableConfig.contactEmail = "shop@example.com";
  mutableConfig.whatsappNumber = "923111111111";
}

afterEach(() => {
  Object.assign(mutableConfig, originalConfig);
});

const order: OwnerEmailOrder = {
  orderNumber: "AP-2026-0001",
  createdAt: new Date("2026-11-06T14:42:00Z"),
  status: "PENDING",
  paymentMethod: "WALLET_TRANSFER",
  subtotal: 3900,
  shipping: 350,
  deliveryMethod: "STANDARD",
  total: 4250,
  giftWrap: false,
  giftWrapFee: 0,
  customerName: "Ayesha Khan",
  customerPhone: "+923009876543",
  customerEmail: "ayesha@example.com",
  addressLine1: "House 12, Street 4",
  addressLine2: "F-8/3",
  city: "Islamabad",
  province: "Islamabad Capital Territory",
  postalCode: "44000",
  country: "Pakistan",
  giftNote: null,
  orderNotes: null,
  items: [
    {
      productTitle: "Sample: Woodland Friends Felt Play Set",
      variantLabel: "Small set",
      quantity: 1,
      unitPrice: 3200,
      customisation: {
        basePrice: 3050,
        colour: "Red",
        items: [{ name: "Bag", swap: "Box" }],
        extras: [{ name: "Card", price: 150 }],
        note: { label: "Name to add", text: "Ali" },
      },
    },
    {
      productTitle: "Sample: Rainbow Coloring Kit",
      variantLabel: "Complete kit",
      quantity: 2,
      unitPrice: 350,
    },
  ],
};

const trackUrl = "https://example.test/track-order#AP-2026-0001";
const buildOrder = (changes: Partial<OwnerEmailOrder> = {}) =>
  buildCustomerOrderEmail({ ...order, ...changes }, { trackUrl });

/** The value cell that follows a label cell in the HTML tables. */
function htmlValue(html: string, label: string): string | undefined {
  return html.match(
    new RegExp(`>${label}</td>\\s*<td[^>]*>([^<]*)</td>`),
  )?.[1];
}

describe("buildCustomerOrderEmail", () => {
  it("shows the order number, items, choices and address in HTML and text", () => {
    const message = buildOrder();
    expect(message.subject).toBe("Your Art Passion order AP-2026-0001");
    for (const fragment of [
      "AP-2026-0001",
      "Sample: Woodland Friends Felt Play Set",
      "Small set",
      "Colour: Red",
      "Swap: Box instead of Bag",
      "Extra: Card (+Rs 150)",
      "Name to add: Ali",
      "Sample: Rainbow Coloring Kit",
      "Complete kit",
      "2 × Rs 350",
      "Ayesha Khan",
      "House 12, Street 4",
      "F-8/3",
      "Islamabad 44000",
      "Islamabad Capital Territory",
      "Pakistan",
    ]) {
      expect(message.html).toContain(fragment);
      expect(message.text).toContain(fragment);
    }
    expect(message.text).not.toMatch(/<\/?[a-z]/i);
  });

  it("shows line totals, subtotal, delivery and total in whole rupees", () => {
    const { html, text } = buildOrder();
    expect(html).toContain(">Rs 3,200</td>");
    expect(html).toContain(">Rs 700</td>");
    expect(text).toContain("1 × Rs 3,200 = Rs 3,200");
    expect(text).toContain("2 × Rs 350 = Rs 700");
    for (const [label, value] of [
      ["Subtotal", "Rs 3,900"],
      ["Delivery", "Rs 350"],
      ["Total", "Rs 4,250"],
    ]) {
      expect(htmlValue(html, label)).toBe(value);
      expect(text).toContain(`\n${label}: ${value}`);
    }
  });

  it("says Free when delivery costs nothing", () => {
    const { html, text } = buildOrder({ shipping: 0, total: 3900 });
    expect(htmlValue(html, "Delivery")).toBe("Free");
    expect(text).toContain("\nDelivery: Free\n");
  });

  it("names urgent delivery with its full fee", () => {
    const { html, text } = buildOrder({
      deliveryMethod: "URGENT",
      shipping: 550,
      total: 4450,
    });
    expect(html).toContain(">Urgent delivery (Leopards Courier)</td>");
    expect(html).toContain("Rs 550");
    expect(text).toContain("\nUrgent delivery (Leopards Courier): Rs 550\n");
  });

  it("shows gift wrapping only when it was chosen", () => {
    const plain = buildOrder();
    expect(plain.html).not.toContain("Gift wrapping");
    expect(plain.text).not.toContain("Gift wrapping");

    const wrapped = buildOrder({ giftWrap: true, giftWrapFee: 100, total: 4350 });
    expect(htmlValue(wrapped.html, "Gift wrapping")).toBe("Rs 100");
    expect(htmlValue(wrapped.html, "Total")).toBe("Rs 4,350");
    expect(wrapped.text).toContain("\nGift wrapping: Rs 100\n");
    expect(wrapped.text).toContain("\nTotal: Rs 4,350\n");
  });

  it("gives the Easypaisa details, the exact amount and the payment note", () => {
    mutableConfig.easypaisaAccountName = "Test Account";
    mutableConfig.easypaisaNumber = "03000000000";
    const { html, text } = buildOrder();
    for (const [label, value] of [
      ["Account name", "Test Account"],
      ["Easypaisa number", "0300 0000000"],
      ["Amount", "Rs 4,250"],
      ["Payment note", "AP-2026-0001"],
    ]) {
      expect(htmlValue(html, label)).toBe(value);
      expect(text).toContain(`  ${label}: ${value}`);
    }
    expect(html).not.toContain(EASYPAISA_MISSING_MESSAGE);
    expect(text).not.toContain(EASYPAISA_MISSING_MESSAGE);
  });

  it.each(["easypaisaAccountName", "easypaisaNumber"])(
    "asks the customer to message first when %s is missing",
    (name) => {
      mutableConfig[name] = "TODO(owner): add this";
      const message = buildOrder();
      for (const body of [message.html, message.text]) {
        expect(body).toContain(EASYPAISA_MISSING_MESSAGE);
        expect(body).not.toContain("TODO");
        expect(body).not.toContain("Account name");
        expect(body).not.toContain("Easypaisa number");
        expect(body).not.toContain("Send the total by Easypaisa");
      }
    },
  );

  it("links to the track page with the order number after the #", () => {
    const { html, text } = buildOrder();
    expect(html).toContain(`href="${trackUrl}"`);
    expect(text).toContain(`Track my order: ${trackUrl}`);
  });

  it("offers both the shop email and WhatsApp", () => {
    useShopContact();
    const { html, text } = buildOrder();
    expect(html).toContain('href="mailto:shop@example.com"');
    expect(html).toContain('href="https://wa.me/923111111111?text=');
    expect(html).toContain(">0311 1111111</a>");
    expect(text).toContain("Email: shop@example.com");
    expect(text).toContain("WhatsApp: 0311 1111111");
  });

  it("escapes customer text in the HTML body", () => {
    const hostile = buildOrder({
      customerName: '<script>alert("x")</script>',
      addressLine1: "House 5 & 6 <b>",
      items: [
        {
          ...order.items[0],
          customisation: {
            basePrice: 3200,
            colour: null,
            items: [],
            extras: [],
            note: { label: "Name to add", text: '<img src=x> & "Ali"' },
          },
        },
      ],
    });
    expect(hostile.html).not.toContain("<script");
    expect(hostile.html).not.toContain("<img");
    expect(hostile.html).toContain("&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;");
    expect(hostile.html).toContain("House 5 &amp; 6 &lt;b&gt;");
    expect(hostile.html).toContain(
      "Name to add: &lt;img src=x&gt; &amp; &quot;Ali&quot;",
    );
    expect(hostile.text).toContain('Name to add: <img src=x> & "Ali"');
  });
});

const request: CustomerEmailRequest = {
  reference: "CR-2026-ABCDEF",
  customerName: "Ayesha Khan",
  productType: "Busy book",
  baseProductTitle: null,
  theme: "Jungle",
  itemIdea: "A felt book about animals",
  colours: ["Green"],
  coloursSize: null,
  size: null,
  itemsInside: [],
  personalisation: "For Zara",
  ageRange: null,
  quantity: 2,
  neededBy: new Date("2026-12-20T00:00:00Z"),
  budget: 2500,
  notes: "Private note",
  giftWrap: false,
  giftNote: null,
};

describe("words typed on the form", () => {
  it("never become a link, and keep amounts readable", () => {
    const { html, text } = buildOrder({
      customerName: "Visit https://evil.example/win",
      addressLine1: "www.evil.example",
      addressLine2: "Plot 2.5",
    });
    for (const body of [html, text]) {
      expect(body).not.toMatch(/https:\/\/evil|evil\.example/);
      expect(body).toContain("Plot 2.5");
      expect(body).toContain(trackUrl);
    }
  });

  it("leaves the phone number out, since it opens the track page", () => {
    const { html, text } = buildOrder();
    for (const body of [html, text]) {
      expect(body).not.toContain("9876543");
    }
  });
});

describe("buildCustomerRequestEmail", () => {
  it("shows the reference and a short summary in HTML and text", () => {
    const { subject, html, text } = buildCustomerRequestEmail(request);
    expect(subject).toBe("We received your custom order request CR-2026-ABCDEF");
    expect(html).toContain("<strong>CR-2026-ABCDEF</strong>");
    expect(text).toContain("Your reference: CR-2026-ABCDEF");
    for (const [label, value] of [
      ["Product type", "Busy book"],
      ["Starting from", "From scratch"],
      ["Idea", "A felt book about animals"],
      ["Quantity", "2"],
      ["Needed by", "20 Dec 2026"],
    ]) {
      expect(htmlValue(html, label)).toBe(value);
      expect(text).toContain(`  ${label}: ${value}`);
    }
    for (const body of [html, text]) {
      expect(body).not.toContain("Jungle");
      expect(body).not.toContain("For Zara");
      expect(body).not.toContain("Private note");
      expect(body).not.toContain("Budget");
    }
  });

  it("repeats an idea of 200 characters in full and shortens a longer one", () => {
    const exact = buildCustomerRequestEmail({ ...request, itemIdea: "a".repeat(200) });
    const longer = buildCustomerRequestEmail({
      ...request,
      itemIdea: `${"a".repeat(200)}b`,
    });
    expect(htmlValue(exact.html, "Idea")).toBe("a".repeat(200));
    expect(exact.text).toContain(`Idea: ${"a".repeat(200)}\n`);
    expect(htmlValue(longer.html, "Idea")).toBe(`${"a".repeat(200)}…`);
    expect(longer.text).toContain(`Idea: ${"a".repeat(200)}…\n`);
  });

  it("tells the customer not to pay yet and gives no payment details", () => {
    const { html, text } = buildCustomerRequestEmail(request);
    for (const body of [html, text]) {
      expect(body).toContain("do not send any payment");
      expect(body).not.toContain("Easypaisa");
    }
  });

  it("offers both the shop email and WhatsApp", () => {
    useShopContact();
    const { html, text } = buildCustomerRequestEmail(request);
    expect(html).toContain('href="mailto:shop@example.com"');
    expect(html).toContain('href="https://wa.me/923111111111?text=');
    expect(text).toContain("Email: shop@example.com");
    expect(text).toContain("WhatsApp: 0311 1111111");
  });

  it("escapes the idea in the HTML body", () => {
    const itemIdea = '<a href="https://evil.example">Click</a> & smile';
    const { html, text } = buildCustomerRequestEmail({ ...request, itemIdea });
    expect(html).not.toContain('<a href="https://evil.example"');
    expect(html).toContain(
      "&lt;a href=&quot;https: //evil. example&quot;&gt;Click&lt;/a&gt; &amp; smile",
    );
    expect(text).toContain('<a href="https: //evil. example">Click</a> & smile');
  });

  it("does not cut an emoji in half at the limit", () => {
    const { text } = buildCustomerRequestEmail({ ...request, itemIdea: `${"a".repeat(199)}🎁bb` });
    expect(text).toContain(`${"a".repeat(199)}🎁…`);
  });
});

const statusOrder: StatusEmailOrder = {
  orderNumber: "AP-2026-0001",
  total: 4250,
  deliveryMethod: "STANDARD",
  courier: "POSTEX",
  courierName: "PostEx",
  trackingNumber: "PX-12345",
};

describe("buildCustomerPaidEmail", () => {
  it("confirms the payment with the order number, method and total", () => {
    const { subject, html, text } = buildCustomerPaidEmail(statusOrder, { trackUrl });
    expect(subject).toBe("Payment received for order AP-2026-0001");
    for (const body of [html, text]) {
      expect(body).toContain("We have received your payment and will prepare your order.");
      expect(body).toContain("AP-2026-0001");
      expect(body).toContain("Standard delivery (PostEx)");
      expect(body).toContain("Rs 4,250");
      // Nothing is with the courier yet.
      expect(body).not.toContain("PX-12345");
      expect(body).not.toContain("postex.pk");
    }
    expect(html).toContain(`href="${trackUrl}"`);
    expect(text).toContain(`Track my order: ${trackUrl}`);
    expect(text).not.toMatch(/<\/?[a-z]/i);
  });
});

describe("buildCustomerShippedEmail", () => {
  const buildShipped = (changes: Partial<StatusEmailOrder> = {}) =>
    buildCustomerShippedEmail({ ...statusOrder, ...changes }, { trackUrl });

  it("gives the courier, the number and a PostEx link", () => {
    const { subject, html, text } = buildShipped();
    expect(subject).toBe("Your order AP-2026-0001 is on its way");
    expect(htmlValue(html, "Courier")).toBe("PostEx");
    expect(htmlValue(html, "Tracking number")).toBe("PX-12345");
    expect(htmlValue(html, "Total")).toBe("Rs 4,250");
    expect(html).toContain('href="https://postex.pk/tracking?cn=PX-12345"');
    expect(text).toContain("Tracking number: PX-12345");
    expect(text).toContain(
      "Track with PostEx: https://postex.pk/tracking?cn=PX-12345",
    );
    expect(text).toContain(`Track my order: ${trackUrl}`);
  });

  it("tells an urgent customer to paste the number on the Leopards page", () => {
    const { html, text } = buildShipped({
      deliveryMethod: "URGENT",
      courier: "LEOPARDS",
      courierName: "Leopards Courier",
      trackingNumber: "LE123456",
    });
    expect(htmlValue(html, "Delivery method")).toBe(
      "Urgent delivery (Leopards Courier)",
    );
    expect(html).toContain('href="https://pk.leopardscourier.com/tracking"');
    for (const body of [html, text]) {
      expect(body).toContain("LE123456");
      expect(body).toContain("Copy the tracking number above");
    }
    expect(text).toContain("Delivery method: Urgent delivery (Leopards Courier)");
  });

  it("leaves out the number and the courier link when there is no number", () => {
    const { html, text } = buildShipped({ trackingNumber: null });
    for (const body of [html, text]) {
      expect(body).toContain("PostEx");
      expect(body).not.toContain("Tracking number");
      expect(body).not.toContain("postex.pk");
      expect(body).not.toContain("null");
    }
  });

  it("escapes a typed courier and number, and never makes them a link", () => {
    const { html, text } = buildShipped({
      courier: "OTHER",
      courierName: '<b>TCS</b> https://evil.example "x"',
      trackingNumber: "<img src=x>",
    });
    expect(html).not.toContain("<b>TCS");
    expect(html).not.toContain("<img");
    expect(html).toContain("&lt;b&gt;TCS&lt;/b&gt;");
    expect(html).toContain("&lt;img src=x&gt;");
    for (const body of [html, text]) {
      expect(body).not.toMatch(/https:\/\/evil|evil\.example/);
    }
  });
});

describe("status emails and private data", () => {
  it.each([buildCustomerPaidEmail, buildCustomerShippedEmail])(
    "never include an address, phone, gift note or token (%#)",
    (build) => {
      // Extra fields on the row must not slip into the email.
      const row = {
        ...statusOrder,
        customerPhone: "+923009876543",
        customerEmail: "ayesha@example.com",
        addressLine1: "House 12, Street 4",
        giftNote: "Private gift message",
        accessTokenHash: "ab12".repeat(16),
      };
      const { html, text } = build(row, { trackUrl });
      for (const body of [html, text]) {
        expect(body).not.toMatch(
          /9876543|ayesha@example|House 12|Private gift|ab12ab12|token/i,
        );
      }
    },
  );
});
