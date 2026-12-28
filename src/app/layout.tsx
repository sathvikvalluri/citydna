import type { Metadata, Viewport } from "next";
import Link from "next/link";
import { dataset } from "@/lib/dataset";
import { SITE } from "@/lib/site";
import { DataAge } from "@/components/DataAge";
import { SiteNav } from "@/components/SiteNav";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: SITE,
  openGraph: { type: "website", siteName: "CityDNA" },
  twitter: { card: "summary_large_image" },
  title: "CityDNA: find where your pay and your life fit",
  description: "Compare job offers and find cities that fit you, after taxes, rent and everyday costs. Built on public data.",
};
export const viewport: Viewport = { themeColor: "#14262d" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <header className="bg-ink text-white">
          <div className="mx-auto flex max-w-[1400px] flex-wrap items-center justify-between gap-x-6 gap-y-1 px-4 py-3 md:px-6">
            <Link href="/" className="wide flex items-center gap-2 text-xl">
              <span aria-hidden className="flex h-5 items-stretch gap-[2px]">
                {["#00b894", "#f47230", "#257de0", "#f2a600"].map((c, i) => (
                  <span key={c} style={{ background: c, width: [4, 7, 11, 5][i] }} />
                ))}
              </span>
              CityDNA
            </Link>
            <SiteNav />
          </div>
        </header>
        {dataset.synthetic && (
          <p role="status" className="bg-short px-4 py-2 text-center text-sm font-semibold text-white">
            Development build. City prices shown here are made up for testing.
          </p>
        )}
        {children}
        <footer className="mx-auto max-w-[1400px] px-4 py-8 text-sm text-soft md:px-6">
          Estimates for planning, not tax or financial advice. Your numbers stay in this browser. <DataAge />
        </footer>
      </body>
    </html>
  );
}
