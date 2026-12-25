const whole = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
const cents = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 2 });

export const usd = (n: number) => whole.format(Math.round(n) || 0);
export const usdCents = (n: number) => cents.format(n);
export const usdShort = (n: number) =>
  Math.abs(n) >= 1000 ? `${n < 0 ? "-" : ""}$${Math.round(Math.abs(n) / 1000)}K` : usd(n);
export const pct = (n: number, digits = 0) => `${(n * 100).toFixed(digits)}%`;
export const bedroomLabel = (n: number) => (n === 0 ? "Studio" : `${n} bedroom`);
