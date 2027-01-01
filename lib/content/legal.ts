import { formatPrice } from "@/lib/format";
import { getSiteUrl } from "@/lib/seo/site-url";
import { getUrgentDelivery, isOwnerTodo, siteConfig } from "@/lib/site-config";
import { formatWhatsAppDisplay } from "@/lib/whatsapp";

/**
 * Shared dates, review notes and policy wording for the shipping, FAQ, terms
 * and privacy pages. Update the date when the policy text changes. A fixed
 * string keeps static prerendering deterministic.
 */
export const legalLastUpdated = "1 January 2027";
export const legalLastUpdatedIso = "2027-01-01";

/**
 * Launch blocker on the admin checklist. Set to true only after the owner has
 * read and approved the policy text below. This is not legal advice.
 */
// Re-approved by the owner on 29 December 2026, including the Google user data
// section, the customer account wording (account data, login cookie, Google
// login), account deletion from My account, visitor statistics, Customise choices, custom order
// details and the emails the shop sends. The "When we keep them longer" line was
// approved on 1 January 2027. Set back to false if the policy text changes.
export const ownerApprovedPolicyText = true;

/**
 * Policy copy may mark emphasis with **double asterisks**. Pages render it as
 * bold; plain-text uses (FAQ answers, metadata) strip the markers.
 */
export function plainPolicyText(text: string): string {
  return text.replaceAll("**", "");
}

function shopCityName(): string {
  return isOwnerTodo(siteConfig.city) ? "the shop's city" : siteConfig.city;
}

/** Contact details the policies quote. TODO placeholders become null. */
export function policyContact(): {
  whatsapp: string | null;
  email: string | null;
} {
  const whatsapp = formatWhatsAppDisplay(
    isOwnerTodo(siteConfig.whatsappNumber) ? undefined : siteConfig.whatsappNumber,
  );
  return {
    // Non-breaking spaces keep the number on one line.
    whatsapp: whatsapp?.replaceAll(" ", " ") ?? null,
    email: isOwnerTodo(siteConfig.contactEmail) ? null : siteConfig.contactEmail,
  };
}

/** "on WhatsApp at … or by email at …", or null when neither is set. */
function contactChannels(emailVerb: "by email at" | "email"): string | null {
  const { whatsapp, email } = policyContact();
  const parts = [
    whatsapp ? `on WhatsApp at ${whatsapp}` : null,
    email ? `${emailVerb} ${email}` : null,
  ].filter(Boolean);
  return parts.length ? parts.join(" or ") : null;
}

// ---------------------------------------------------------------------------
// Owner-approved wording, from "Art Passion privacy and exchange policies"
// (final, 8 December 2026). Keep it word for word.
// ---------------------------------------------------------------------------

export const exchangesIntro =
  "Every Art Passion item is made by hand and checked by hand before it is packed. Before we send your order, we send you a photo of your item on WhatsApp or by email. We do not accept returns. We only exchange items, within 7 days of delivery, and we always put right our own mistakes.";

const exchangeRules = [
  "You can ask for an exchange within **7 days of delivery**, for ready-made and made-to-order items. Personalised items cannot be exchanged, unless we sent the wrong item. This covers custom orders and any product you changed with Customise. An item that does not match the choices on your order counts as a wrong item.",
  "The item must be unused and in its original packing.",
  "**Message us before you send anything back.** Parcels sent without contacting us first may not be accepted.",
  "If you choose to exchange an item, you pay the delivery.",
];

const customOrderRules = [
  "Custom items are made to the details you confirm, so please check spellings, colours and sizes carefully before you confirm.",
  "You can cancel a custom order before work starts, and your advance is refunded in full.",
  "Once work has started, the order cannot be cancelled or refunded. Custom items cannot be exchanged, unless we sent the wrong item.",
  "We will fix any difference from the details you confirmed.",
];

const refundParagraphs = [
  "Refunds apply only to an advance for a custom order cancelled before work starts, to gift wrapping charges, to an order that is cancelled before it is sent, and to an item that becomes unavailable if we cannot agree on a replacement. We send refunds to your Easypaisa account within **7 days**. Please tell us the Easypaisa number and account name the refund should go to.",
  "If an order is cancelled before it is sent, the delivery charge is refunded with the rest. Delivery charges are not refunded once an order has been sent. This is the same for standard and urgent delivery. Custom orders follow the custom order rules above. Gift wrapping charges are refunded.",
];

const retentionRules = [
  "**Accounts:** until you delete your account.",
  "**Orders:** 6 months, for accounts and tax.",
  "**Custom requests we do not accept, and their photos:** up to 12 months. We delete them, photos included, whenever you ask.",
  "**Custom requests we accept, and their photos:** 6 months, like orders.",
  "**When we keep them longer:** we keep an order until it is delivered, cancelled or refunded. We may also keep an order or an accepted request for 30 days after we last update it, and an accepted request until the date you need it by.",
  "**Website error reports:** these are kept for a short time to fix problems. We remove personal details such as names, addresses and gift messages from them.",
];

const joinPlain = (lines: string[]) => lines.map(plainPolicyText).join(" ");

/** The urgent delivery time, with a leading space, or "" while it is off. */
function urgentTimingText(): string {
  const urgent = getUrgentDelivery();
  return urgent
    ? ` Urgent delivery: ${urgent.timing.charAt(0).toLowerCase()}${urgent.timing.slice(1)}. This does not include the time we need to make or pack your order.`
    : "";
}

/** Plain-text policy wording, shared so every page and the FAQ say the same thing. */
export const policyText = {
  /** Shown beside standard delivery at checkout. */
  standardTiming: () =>
    `Usually 2–4 working days in ${shopCityName()} and 4–7 working days elsewhere in Pakistan, after dispatch.`,
  /** What urgent delivery costs, or null while it is switched off. */
  urgentCharge: () => {
    const urgent = getUrgentDelivery();
    return urgent
      ? `Urgent delivery with Leopards Courier is ${formatPrice(urgent.fee)} per order anywhere in Pakistan. You pay this instead of the standard charge, not on top of it. It is always charged, even on orders of ${formatPrice(siteConfig.freeDeliveryThreshold)} or more.`
      : null;
  },
  deliveryAtCheckout: () =>
    getUrgentDelivery()
      ? "Choose standard or urgent delivery at checkout. The delivery charge is added there, and the full total is shown before you place the order."
      : "The delivery charge is added automatically at checkout, and the full total is shown before you place the order.",
  dispatch: () =>
    `Ready items are usually dispatched in 2–3 working days. After dispatch, ${getUrgentDelivery() ? "standard delivery" : "delivery"} usually takes 2–4 working days in ${shopCityName()} and 4–7 working days elsewhere in Pakistan.${urgentTimingText()} Made-to-order items also need the preparation time shown on the product page. Before we send your order, we send you a photo of your item on WhatsApp or by email. Tracking details are shown on the Track order page, and in the email we send when your order is on its way, if you gave an email address. They can also be sent to you on WhatsApp. These times are estimates, not guarantees.`,
  exchanges: joinPlain(["We do not accept returns.", ...exchangeRules]),
  wrongItem:
    "If we send the wrong item, message us within 7 days of delivery with your order number. We will exchange it and pay delivery both ways.",
  handmadeDifferences:
    "Because everything is handmade, small differences in colour, stitching, shape or finish are normal. They are not faults.",
  unavailableItems:
    "If an item you ordered becomes unavailable, we will contact you to agree on a replacement. If we cannot agree on a replacement, we refund what you paid for that item. If nothing else is left in the order, we refund the delivery charge too.",
  refunds: joinPlain(refundParagraphs),
  customItems: joinPlain(customOrderRules),
  cashOnDelivery:
    "Cash on delivery is not a checkout option. To arrange it, contact us on WhatsApp or by email before you order.",
  outsidePakistan:
    "The website takes orders for delivery in Pakistan. If you live in another country, contact us on WhatsApp or by email before you order. We will confirm whether we can take your order, and agree the delivery cost with you, case by case.",
  children:
    "Our craft kits are made for children, but orders must be placed by an adult. We do not knowingly collect information from children.",
  // The price comes from GIFT_WRAP_FEE, the same setting checkout charges.
  giftWrapping: `Gift wrapping costs ${formatPrice(siteConfig.giftWrapFee)} per order. Choose it at checkout, or on the custom order form, where it is added to the price we agree.`,
  responseTime: "We usually reply within 2 working days.",
  records: joinPlain(retentionRules),
  cookies:
    "We use a cookie to remember your cart and, after checkout, a cookie that lets you open your order page. Each lasts up to 30 days. If you create an account and log in, a cookie keeps you logged in until you log out. If you use Continue with Google, another cookie keeps that sign-in secure for up to 10 minutes. Your browser also remembers whether you chose the light or dark theme, and if you close the welcome popup, it remembers that for 7 days so the popup does not keep coming back. We do not use advertising or tracking cookies.",
} as const;

// ---------------------------------------------------------------------------
// Structured policies for the pages. Each section becomes a heading, an
// anchor and a table-of-contents entry.
// ---------------------------------------------------------------------------

export type PolicyBlock =
  | { type: "p"; text: string }
  | { type: "list"; items: string[] }
  /** A paragraph the page highlights, such as a safety warning. */
  | { type: "note"; text: string };

export type PolicySection = {
  id: string;
  heading: string;
  blocks: PolicyBlock[];
};

const p = (text: string): PolicyBlock => ({ type: "p", text });
const list = (items: string[]): PolicyBlock => ({ type: "list", items });

/** "How to contact us" wording, shared by the contact box on every policy page. */
export function policyContactText(): string {
  const channels = contactChannels("email");
  return channels
    ? `Message us ${channels} with your order number. We reply within 2 working days.`
    : "Message us through the contact page with your order number. We reply within 2 working days.";
}

export function privacyPolicySections(): PolicySection[] {
  const city = isOwnerTodo(siteConfig.city) ? "" : `${siteConfig.city}, `;
  const channels = contactChannels("by email at");

  return [
    {
      id: "who-we-are",
      heading: "Who we are",
      blocks: [
        p(
          `${siteConfig.storeName} is a small handmade craft shop based in ${city}${siteConfig.country}. One person runs the shop, answers messages and packs every order. ${
            channels
              ? `You can reach us ${channels}.`
              : "You can reach us through the contact page."
          }`,
        ),
      ],
    },
    {
      id: "what-we-collect",
      heading: "What we collect",
      blocks: [
        p("When you place an order, we collect:"),
        list([
          "your name and phone number;",
          "your email address, if you give one;",
          "your delivery address and any delivery notes;",
          "what you ordered, the total, your delivery choice, whether you chose gift wrapping, and any gift message;",
          "your Customise choices, including any name or note;",
          "your Easypaisa transaction ID, and the payment screenshot you send us on WhatsApp or by email.",
        ]),
        p(
          "If you add a customised item to your cart, we save your choices, including any name or note, before you order.",
        ),
        p(
          "When you send a custom order request, we also collect what you tell us about it: product type, theme, idea, quantity, colours, size, items inside, any name or message, date, budget, notes and up to 3 photos. You can choose a child's age range so we can make the item suitable. We do not ask for a date of birth. Hidden details in photos, such as location, are removed when they are saved.",
        ),
        p(
          "With a custom order request, we also save your name, phone number, email address, if you gave one, the shop product you want to start from, if any, whether you want gift wrapping, and any gift message.",
        ),
        p(
          "When you message us on WhatsApp or by email, we keep the messages and anything you attach.",
        ),
        p(
          "If you create an account, we also keep your email address, your saved name, phone number and address, and a scrambled (hashed) copy of your password if you set one. We cannot see your password.",
        ),
        p(
          'If you use Continue with Google, we receive your name and email address from Google, and an account number that lets us recognise you next time. We do not receive your Google password. See "Google user data" below for the details.',
        ),
        {
          type: "note",
          text: "You do not need an account to shop. We never ask for card details, and we never ask for your Easypaisa PIN, password or one-time code. Never share these with anyone.",
        },
      ],
    },
    {
      id: "google-user-data",
      heading: "Google user data",
      blocks: [
        p(
          `Art Passion (${getSiteUrl()}) lets you create an account and log in with Continue with Google. This is optional. This section explains how we access, use, store, share and delete the information we get from Google.`,
        ),
        list([
          "**What we access:** your name, your email address and whether Google has verified it, and your Google account number (a unique ID). Google may also include your profile picture and language in what it sends us, but we do not use or save them. We do not ask for access to your Gmail, contacts, calendar, files or anything else in your Google account.",
          "**How we use it:** to create your Art Passion account, log you in, link Google to an account you already have with the same email address, show your orders, fill in your name and email address in your account and at checkout, process orders you place, send you emails about your order or account, recognise the shop owner's own account, and keep accounts secure. We do not use it for anything else.",
          "**How we store and protect it:** your name, email address and Google account number are saved in our database. Information travels between your browser and our website over an encrypted (HTTPS) connection, and only the shop owner, the developer who looks after the website, and the services that run our website can access it. We never receive your Google password, and we do not save the access tokens Google sends us.",
          "**Who we share it with:** only the services we need to run the shop (our website host, database, email service (Gmail), security services, and WhatsApp if we message each other there), the developer who looks after the website, or the authorities if Pakistani law requires it. If you place an order, the name on your order goes to the courier that delivers it, with your phone number and address. We do not sell Google user data. We do not use it or share it for advertising, credit checks, or training artificial intelligence.",
          "**How long we keep it:** in your account, until you delete it. Orders, custom requests and emails can keep your name and email address for longer, as explained below. Copies in our database backups are removed when those backups are deleted.",
          "**How to delete it:** choose Delete my account in My account, under Details, or message us and we will delete it for you. This deletes your account, with its saved name, email address and Google account number. Orders and custom requests you sent us keep the name and email address you gave with them. We keep order records for 6 months, and custom requests as described in the section on how long we keep details. Emails already sent stay in our Gmail until we delete them. You can also remove Art Passion's access at any time in your Google Account, at myaccount.google.com/connections. This does not delete your Art Passion account.",
        ]),
      ],
    },
    {
      id: "why-we-use-it",
      heading: "Why we use it",
      blocks: [
        p("We use your details only to:"),
        list([
          "confirm your payment and process your order;",
          "pack and deliver your parcel, show its tracking details on your order pages, send them to you by email if you gave an email address and, if you like, on WhatsApp;",
          "send you a photo of your item before dispatch, and reply to your questions, exchange requests and custom requests;",
          "send you emails about your order, custom request or account;",
          "create your account, log you in and show you your orders, if you choose to have an account;",
          "keep accounts and the website secure;",
          "keep a record of sales for accounts and tax.",
        ]),
        p("We do not send advertising or newsletters unless you ask us to."),
      ],
    },
    {
      id: "who-we-share-it-with",
      heading: "Who we share it with",
      blocks: [
        p(
          "We never sell your information. We share only what is needed to run the shop:",
        ),
        list([
          "**Couriers:** your name, phone number and address go to the courier that delivers your parcel. This is PostEx for standard delivery and Leopards Courier for urgent delivery. If we use another courier, it gets the same details.",
          "**Tracking links:** a tracking link opens the courier's own website, under its own privacy policy. A PostEx link has your tracking number in it.",
          "**Website services:** our website host, database, image storage, email and security services store or process data for us. Some of them keep data on servers outside Pakistan. They may only use it to provide their service to us.",
          '**Visitor statistics:** our website host, Vercel, counts page visits and measures how fast pages load, without using cookies. It receives the page address (with order numbers and anything after a "?" removed), the time, the site you came from, your approximate location (country, region and city), your device, browser and connection type, page speed details, and a visitor number that changes every 24 hours. We do not use this to find out who you are.',
          "**WhatsApp:** if you message us on WhatsApp, WhatsApp handles those messages under its own privacy policy.",
          "**Google:** if you use Continue with Google, Google knows you logged in to our shop, under its own privacy policy.",
          "**The law:** we share information if Pakistani law requires it.",
        ]),
      ],
    },
    { id: "cookies", heading: "Cookies", blocks: [p(policyText.cookies)] },
    {
      id: "how-long-we-keep-it",
      heading: "How long we keep it",
      blocks: [list(retentionRules)],
    },
    {
      id: "your-choices",
      heading: "Your choices",
      blocks: [
        p("You can ask us to:"),
        list([
          "tell you what information we hold about you;",
          "correct anything that is wrong;",
          "delete details we no longer need. We may have to keep order records for accounts and tax.",
          "delete your account (from My account).",
        ]),
        p("If you delete your account, we still keep your order records for 6 months."),
        p(
          "Message us with your order number or request number so we can find the right record. We reply within 2 working days.",
        ),
      ],
    },
    { id: "children", heading: "Children", blocks: [p(policyText.children)] },
    {
      id: "changes",
      heading: "Changes to this policy",
      blocks: [
        p(
          "If this policy changes, we update the date at the top of this page. If we change how we use Google user data, we will tell customers who log in with Google before the change takes effect.",
        ),
      ],
    },
  ];
}

export const privacyPolicyIntro =
  "This policy explains what information Art Passion collects when you shop with us, why we need it, who sees it and how long we keep it.";

export const exchangePolicySections: PolicySection[] = [
  { id: "exchanges", heading: "Exchanges", blocks: [list(exchangeRules)] },
  {
    id: "wrong-items",
    heading: "Wrong items",
    blocks: [p(policyText.wrongItem), p(policyText.handmadeDifferences)],
  },
  {
    id: "custom-orders",
    heading: "Custom orders",
    blocks: [list(customOrderRules)],
  },
  {
    id: "unavailable-items",
    heading: "Items that become unavailable",
    blocks: [p(policyText.unavailableItems)],
  },
  { id: "refunds", heading: "Refunds", blocks: refundParagraphs.map(p) },
  {
    id: "gift-wrapping",
    heading: "Gift wrapping",
    blocks: [p(policyText.giftWrapping)],
  },
  {
    id: "cash-on-delivery",
    heading: "Cash on delivery",
    blocks: [p(policyText.cashOnDelivery)],
  },
  {
    id: "outside-pakistan",
    heading: "Orders from outside Pakistan",
    blocks: [p(policyText.outsidePakistan)],
  },
];
