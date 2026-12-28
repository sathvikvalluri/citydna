/** Public address, for share previews and the sitemap. Vercel sets the second one by itself. */
const host = process.env.SITE_URL ?? process.env.VERCEL_PROJECT_PRODUCTION_URL ?? "http://localhost:3000";
export const SITE = new URL(/^https?:/.test(host) ? host : `https://${host}`);
