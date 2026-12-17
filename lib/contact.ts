// Public contact address for support and privacy questions. Mail to it is
// forwarded to the app owner's inbox; the owner's own address never appears
// in the app. Override per environment with NEXT_PUBLIC_SUPPORT_EMAIL.
export const SUPPORT_EMAIL = process.env.NEXT_PUBLIC_SUPPORT_EMAIL || "support@theworkoutbuddy.app";

// Privacy questions go to the same inbox unless a separate one is configured.
export const PRIVACY_EMAIL = process.env.NEXT_PUBLIC_PRIVACY_CONTACT || SUPPORT_EMAIL;
