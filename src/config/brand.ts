// Single source of truth for how Techno Vision appears in emails.
// Mirrors technovision-client/src/constants/contact.ts — keep the two in sync.

// Email images are embedded in each message as inline (CID) attachments, so
// they display in every environment (localhost, staging, production) without
// depending on a hosted URL. Files live in src/app/templates/assets/ and are
// attached by sendEmail() — see BRAND_INLINE_IMAGES below.
export const BRAND_INLINE_IMAGES = [
  { cid: "tv-logo", filename: "logo.png" },
  { cid: "tv-facebook", filename: "facebook.png" },
  { cid: "tv-instagram", filename: "instagram.png" },
] as const;

export const brand = {
  name: "Techno Vision",
  tagline: "Premium refurbished technology",
  logoUrl: "cid:tv-logo",

  colors: {
    primary: "#7f22fe", // violet-600 — matches the storefront --primary
    primaryDark: "#7008e7", // violet-700 — headings, prices
    primarySoft: "#f5f3ff", // violet-50 — highlight panels
    text: "#1f2937",
    muted: "#6b7280",
    border: "#e5e7eb",
    page: "#f3f4f6",
    danger: "#b91c1c",
  },

  website: {
    label: "localhost:3000",
    url: "http://localhost:3000",
  },
  phone: { label: "+44 20 0000 0000", url: "tel:+442000000000" },
  email: {
    label: "rahathssn@gmail.com",
    url: "mailto:rahathssn@gmail.com",
  },
  address: "123 Example Street, London, England, EC1A 1AA",
  addressLines: ["123 Example Street", "London, England, EC1A 1AA"],
  returnsUrl: "http://localhost:3000/returns-refunds-cancellation",
  returnsLabel: "localhost:3000/returns-refunds-cancellation",
  registrationNo: "00000000",
  vatNo: "000000000",
  registration: "Registered in England and Wales No. 00000000",
  vat: "VAT No. 000000000",

  // Bank details printed in the invoice footer (every page).
  invoice: {
    bank: {
      name: "Techno Vision",
      accountNumber: "12345678",
      sortCode: "00-00-00",
    },
  },

  socials: [
    {
      label: "Facebook",
      url: "https://www.facebook.com/people/Express-Gadgets-Limited/61592828986785/",
      icon: "cid:tv-facebook",
    },
    {
      label: "Instagram",
      url: "https://www.instagram.com/expressgadgetsltd",
      icon: "cid:tv-instagram",
    },
  ],
} as const;

export type Brand = typeof brand;
