import {
  customRequestLines,
  type CustomRequestDetails,
} from "@/lib/custom-request-details";
import { customisationLines, readCustomisationSummary } from "@/lib/customisation";
import type { Courier, DeliveryMethod } from "@/generated/prisma/client";
import {
  DELIVERY_METHOD_LABELS,
  deliveryRowLabel,
  trackingLink,
} from "@/lib/delivery";
import type { EmailMessage } from "@/lib/email/send-email";
import { escapeHtml, rupees, type OwnerEmailOrder } from "@/lib/email/template";
import { formatPakistaniMobile } from "@/lib/phone";
import {
  EASYPAISA_MISSING_MESSAGE,
  hasEasypaisaDetails,
  isOwnerTodo,
  siteConfig,
} from "@/lib/site-config";
import {
  buildWhatsAppLink,
  formatWhatsAppLocal,
} from "@/lib/whatsapp";

/** The longest idea repeated in the "request received" email. */
const IDEA_SUMMARY_LENGTH = 200;

/**
 * Mail apps turn typed web addresses into links. Nobody has checked who owns
 * the address this email goes to, so words typed on the form must not become a
 * link in a shop email. A space is enough: "evil.example" reads "evil. example".
 */
function plainWords(value: string): string {
  return value.replace(/:\/\//g, ": //").replace(/\.(?=\p{L})/gu, ". ");
}

const styles = {
  heading: "margin: 24px 0 8px; color: #0a3533; font-size: 16px;",
  text: "margin: 0 0 8px; color: #111827; font-size: 15px; line-height: 1.6;",
  link: "color: #0f4c4a; font-weight: 600;",
};

/** Label on the left, value on the right. Wraps on narrow phones. */
function row(label: string, value: string, strong = false): string {
  const size = strong ? "16px" : "14px";
  return `
          <tr>
            <td style="padding: 4px 16px 4px 0; color: #4b5563; font-size: ${size}; vertical-align: top;">${escapeHtml(label)}</td>
            <td style="padding: 4px 0; color: #111827; font-size: ${size}; font-weight: 600; text-align: right; vertical-align: top; word-break: break-word;">${escapeHtml(value)}</td>
          </tr>`;
}

function table(rows: string): string {
  return `
      <table role="presentation" style="width: 100%; border-collapse: collapse;">
        <tbody>${rows}
        </tbody>
      </table>`;
}

/** The two ways to reach the shop: its email address and WhatsApp. */
function contactOptions(whatsappMessage: string): { html: string; text: string[] } {
  const email = isOwnerTodo(siteConfig.contactEmail)
    ? null
    : siteConfig.contactEmail;
  const whatsappNumber = isOwnerTodo(siteConfig.whatsappNumber)
    ? null
    : formatWhatsAppLocal(siteConfig.whatsappNumber);
  const whatsappHref = whatsappNumber
    ? buildWhatsAppLink({
        number: siteConfig.whatsappNumber,
        message: whatsappMessage,
      })
    : null;

  const html = [
    email
      ? `<p style="${styles.text}">Email: <a href="mailto:${escapeHtml(email)}" style="${styles.link}">${escapeHtml(email)}</a>, or reply to this email.</p>`
      : `<p style="${styles.text}">Email: reply to this email.</p>`,
    whatsappHref && whatsappNumber
      ? `<p style="${styles.text}">WhatsApp: <a href="${escapeHtml(whatsappHref)}" style="${styles.link}">${escapeHtml(whatsappNumber)}</a></p>`
      : "",
  ].join("\n      ");

  return {
    html: `
      <h2 style="${styles.heading}">Questions?</h2>
      ${html}`,
    text: [
      "Questions?",
      email ? `  Email: ${email}, or reply to this email.` : "  Email: reply to this email.",
      ...(whatsappNumber ? [`  WhatsApp: ${whatsappNumber}`] : []),
    ],
  };
}

function page(subject: string, heading: string, body: string): string {
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>${escapeHtml(subject)}</title>
  </head>
  <body style="margin: 0; padding: 16px; background-color: #f7f4ec; font-family: Arial, Helvetica, sans-serif;">
    <div style="max-width: 560px; margin: 0 auto; padding: 24px 20px; background-color: #ffffff; border: 1px solid #e5dcc3; border-radius: 12px;">
      <p style="margin: 0 0 4px; color: #8a6d1d; font-size: 13px; font-weight: 700; letter-spacing: 0.06em; text-transform: uppercase;">${escapeHtml(siteConfig.storeName)}</p>
      <h1 style="margin: 0 0 12px; color: #0a3533; font-size: 22px;">${escapeHtml(heading)}</h1>${body}
    </div>
  </body>
</html>`;
}

/**
 * Order confirmation. It never carries the private order link or its token:
 * the track link opens a page that also asks for the phone number.
 */
export function buildCustomerOrderEmail(
  order: OwnerEmailOrder,
  options: { trackUrl: string },
): EmailMessage {
  const subject = `Your ${siteConfig.storeName} order ${order.orderNumber}`;
  const total = rupees(order.total);
  const items = order.items.map((item) => ({
    title: item.productTitle,
    variant: item.variantLabel,
    quantity: `${item.quantity} × ${rupees(item.unitPrice)}`,
    lineTotal: rupees(item.unitPrice * item.quantity),
    choices: customisationLines(readCustomisationSummary(item.customisation)).map(
      ({ label, value }) => plainWords(`${label}: ${value.replace(/\u00a0/g, " ")}`),
    ),
  }));
  // No phone number: with the order number it is all the track page asks for,
  // and a mistyped email address would hand both to a stranger.
  const address = [
    order.customerName,
    order.addressLine1,
    order.addressLine2,
    [order.city, order.postalCode].filter(Boolean).join(" "),
    order.province,
    order.country,
  ]
    .filter((line): line is string => Boolean(line?.trim()))
    .map(plainWords);

  const canPay = hasEasypaisaDetails();
  const payIntro = "Send the total by Easypaisa wallet transfer.";
  const payDetails: Array<[string, string]> = canPay
    ? [
        ["Account name", siteConfig.easypaisaAccountName],
        ["Easypaisa number", formatPakistaniMobile(siteConfig.easypaisaNumber)],
        ["Amount", total],
        ["Payment note", order.orderNumber],
      ]
    : [];
  const paySteps = canPay
    ? "After paying, send us the screenshot or transaction ID with your order number, on WhatsApp or by replying to this email. If your order page is still open, you can add the transaction ID there instead. We start your order after we see the payment."
    : EASYPAISA_MISSING_MESSAGE;
  const contact = contactOptions(
    `Hello Art Passion! I have a question about order ${order.orderNumber}.`,
  );

  const itemRows = items
    .map(
      (item) => `
          <tr>
            <td style="padding: 10px 12px 10px 0; border-top: 1px solid #e5e7eb; color: #111827; font-size: 14px; line-height: 1.5; word-break: break-word;">
              <strong>${escapeHtml(item.title)}</strong><br>
              <span style="color: #4b5563;">${escapeHtml(item.variant)}</span>${item.choices
                .map((choice) => `<br>\n              ${escapeHtml(choice)}`)
                .join("")}<br>
              <span style="color: #4b5563;">${escapeHtml(item.quantity)}</span>
            </td>
            <td style="padding: 10px 0; border-top: 1px solid #e5e7eb; color: #111827; font-size: 14px; font-weight: 600; text-align: right; vertical-align: top; white-space: nowrap;">${escapeHtml(item.lineTotal)}</td>
          </tr>`,
    )
    .join("");

  const html = page(
    subject,
    "Thank you for your order",
    `
      <p style="${styles.text}">We have received your order. Your order number is <strong>${escapeHtml(order.orderNumber)}</strong>.</p>

      <h2 style="${styles.heading}">Your items</h2>${table(itemRows)}
      <div style="margin-top: 8px; padding-top: 8px; border-top: 2px solid #e6c875;">${table(
        row("Subtotal", rupees(order.subtotal)) +
          (order.giftWrap ? row("Gift wrapping", rupees(order.giftWrapFee)) : "") +
          row(deliveryRowLabel(order.deliveryMethod), order.shipping === 0 ? "Free" : rupees(order.shipping)) +
          row("Total", total, true),
      )}
      </div>

      <h2 style="${styles.heading}">How to pay</h2>
      ${canPay ? `<p style="${styles.text}">${escapeHtml(payIntro)}</p>${table(payDetails.map(([label, value]) => row(label, value)).join(""))}` : ""}
      <p style="margin: 8px 0 0; color: #111827; font-size: 15px; line-height: 1.6;">${escapeHtml(paySteps)}</p>

      <h2 style="${styles.heading}">Delivery address</h2>
      <p style="${styles.text} word-break: break-word;">${address.map(escapeHtml).join("<br>")}</p>

      <p style="margin: 24px 0 0;">
        <a href="${escapeHtml(options.trackUrl)}" style="display: inline-block; padding: 14px 22px; background-color: #0f4c4a; border-radius: 8px; color: #fbf8f1; font-size: 15px; font-weight: 700; text-decoration: none;">Track my order</a>
      </p>
      <p style="margin: 8px 0 0; color: #4b5563; font-size: 13px; line-height: 1.6;">You will need the phone number you used at checkout.</p>
${contact.html}`,
  );

  const text = [
    "Thank you for your order",
    "",
    `We have received your order. Your order number is ${order.orderNumber}.`,
    "",
    "Your items",
    ...items.flatMap((item) => [
      `  ${item.title} (${item.variant})`,
      ...item.choices.map((choice) => `    ${choice}`),
      `    ${item.quantity} = ${item.lineTotal}`,
    ]),
    "",
    `Subtotal: ${rupees(order.subtotal)}`,
    ...(order.giftWrap ? [`Gift wrapping: ${rupees(order.giftWrapFee)}`] : []),
    `${deliveryRowLabel(order.deliveryMethod)}: ${order.shipping === 0 ? "Free" : rupees(order.shipping)}`,
    `Total: ${total}`,
    "",
    "How to pay",
    ...(canPay ? [`  ${payIntro}`] : []),
    ...payDetails.map(([label, value]) => `  ${label}: ${value}`),
    `  ${paySteps}`,
    "",
    "Delivery address",
    ...address.map((line) => `  ${line}`),
    "",
    `Track my order: ${options.trackUrl}`,
    "You will need the phone number you used at checkout.",
    "",
    ...contact.text,
  ].join("\n");

  return { subject, html, text };
}

export type StatusEmailOrder = {
  orderNumber: string;
  total: number;
  deliveryMethod: DeliveryMethod;
  courier: Courier | null;
  courierName: string | null;
  trackingNumber: string | null;
};

/** The parts shared by the two status emails. No address and no gift message. */
function buildStatusEmail(
  order: StatusEmailOrder,
  {
    subject,
    heading,
    intro,
    rows,
    courierLink,
    trackUrl,
  }: {
    subject: string;
    heading: string;
    intro: string[];
    rows: Array<[string, string]>;
    courierLink?: { label: string; href: string; hint: string | null } | null;
    trackUrl: string;
  },
): EmailMessage {
  const details: Array<[string, string]> = [
    ["Order number", order.orderNumber],
    ["Delivery method", DELIVERY_METHOD_LABELS[order.deliveryMethod]],
    ...rows,
    ["Total", rupees(order.total)],
  ];
  const contact = contactOptions(
    `Hello Art Passion! I have a question about order ${order.orderNumber}.`,
  );
  const phoneHint = "You will need the phone number you used at checkout.";

  const html = page(
    subject,
    heading,
    `
      ${intro.map((line) => `<p style="${styles.text}">${escapeHtml(line)}</p>`).join("\n      ")}
      ${table(details.map(([label, value]) => row(label, value)).join(""))}
      ${
        courierLink
          ? `<p style="${styles.text} margin-top: 16px;"><a href="${escapeHtml(courierLink.href)}" rel="noopener noreferrer" target="_blank" style="${styles.link}">${escapeHtml(courierLink.label)}</a>${courierLink.hint ? `<br>${escapeHtml(courierLink.hint)}` : ""}</p>`
          : ""
      }
      <p style="margin: 24px 0 0;">
        <a href="${escapeHtml(trackUrl)}" style="display: inline-block; padding: 14px 22px; background-color: #0f4c4a; border-radius: 8px; color: #fbf8f1; font-size: 15px; font-weight: 700; text-decoration: none;">Track my order</a>
      </p>
      <p style="margin: 8px 0 0; color: #4b5563; font-size: 13px; line-height: 1.6;">${escapeHtml(phoneHint)}</p>
${contact.html}`,
  );

  const text = [
    heading,
    "",
    ...intro,
    "",
    ...details.map(([label, value]) => `${label}: ${value}`),
    ...(courierLink
      ? [
          "",
          `${courierLink.label}: ${courierLink.href}`,
          ...(courierLink.hint ? [courierLink.hint] : []),
        ]
      : []),
    "",
    `Track my order: ${trackUrl}`,
    phoneHint,
    "",
    ...contact.text,
  ].join("\n");

  return { subject, html, text };
}

/** Sent once, when the owner marks the order as paid. */
export function buildCustomerPaidEmail(
  order: StatusEmailOrder,
  options: { trackUrl: string },
): EmailMessage {
  return buildStatusEmail(order, {
    subject: `Payment received for order ${order.orderNumber}`,
    heading: "Payment received",
    intro: ["Thank you. We have received your payment and will prepare your order."],
    rows: [],
    trackUrl: options.trackUrl,
  });
}

/** Sent once, when the owner marks the order as shipped. */
export function buildCustomerShippedEmail(
  order: StatusEmailOrder,
  options: { trackUrl: string },
): EmailMessage {
  const link = trackingLink(order.courier, order.trackingNumber);
  return buildStatusEmail(order, {
    subject: `Your order ${order.orderNumber} is on its way`,
    heading: "Your order is on its way",
    intro: ["Your parcel is with the courier."],
    rows: [
      ...(order.courierName
        ? [["Courier", plainWords(order.courierName)] as [string, string]]
        : []),
      ...(order.trackingNumber
        ? [["Tracking number", plainWords(order.trackingNumber)] as [string, string]]
        : []),
    ],
    courierLink: link && {
      label: link.label,
      href: link.href,
      hint: link.includesNumber
        ? null
        : "Copy the tracking number above, then paste it on the courier's page.",
    },
    trackUrl: options.trackUrl,
  });
}

export type CustomerEmailRequest = CustomRequestDetails & {
  reference: string;
  customerName: string;
};

/** "We received your request": the reference and a short summary only. */
export function buildCustomerRequestEmail(
  request: CustomerEmailRequest,
): EmailMessage {
  const subject = `We received your custom order request ${request.reference}`;
  // Whole characters, so an emoji at the limit is never cut in half.
  const letters = Array.from(request.itemIdea);
  const idea =
    letters.length > IDEA_SUMMARY_LENGTH
      ? `${letters.slice(0, IDEA_SUMMARY_LENGTH).join("").trimEnd()}…`
      : request.itemIdea;
  const wanted = new Set(["Product type", "Starting from", "Idea", "Quantity", "Needed by"]);
  const summary = customRequestLines({ ...request, itemIdea: idea }).flatMap(
    ({ label, value }): Array<[string, string]> =>
      wanted.has(label) && value ? [[label, plainWords(value)]] : [],
  );
  const intro =
    "Thank you. We have received your custom order request. We will read it and contact you to talk about the details and the price.";
  const notice =
    "This is not an order yet, so please do not send any payment until we have agreed the price with you.";
  const contact = contactOptions(
    `Hello Art Passion! I have a question about my custom request ${request.reference}.`,
  );

  const html = page(
    subject,
    "We received your request",
    `
      <p style="${styles.text}">${escapeHtml(intro)}</p>
      <p style="${styles.text}">Your reference is <strong>${escapeHtml(request.reference)}</strong>.</p>

      <h2 style="${styles.heading}">Your request</h2>${table(summary.map(([label, value]) => row(label, value)).join(""))}

      <p style="margin: 20px 0 0; padding: 12px 16px; background-color: #f9f7f2; border-left: 3px solid #e6c875; color: #0a3533; font-size: 14px; line-height: 1.6;">${escapeHtml(notice)}</p>
${contact.html}`,
  );

  const text = [
    "We received your request",
    "",
    intro,
    "",
    `Your reference: ${request.reference}`,
    "",
    "Your request",
    ...summary.map(([label, value]) => `  ${label}: ${value}`),
    "",
    notice,
    "",
    ...contact.text,
  ].join("\n");

  return { subject, html, text };
}
