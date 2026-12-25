"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

const PAGES = [["/", "Offers"], ["/cities", "Best cities"], ["/what-if", "What if"], ["/method", "Method"]] as const;

export function SiteNav() {
  const path = (usePathname() ?? "/").replace(/(.)\/$/, "$1");
  return (
    <nav aria-label="Main" className="-mx-2 flex text-sm font-medium">
      {PAGES.map(([href, label]) => (
        <Link
          key={href} href={href} aria-current={path === href ? "page" : undefined}
          className="flex min-h-10 items-center border-b-[3px] border-transparent px-2 hover:underline aria-[current=page]:border-mark sm:px-3"
        >
          {label}
        </Link>
      ))}
    </nav>
  );
}
