"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

const PAGES = [["/", "Offers"], ["/cities", "Best cities"], ["/neighborhoods", "Neighborhoods"], ["/what-if", "What if"], ["/method", "Method"]] as const;

export function SiteNav() {
  const path = (usePathname() ?? "/").replace(/(.)\/$/, "$1");
  return (
    <nav aria-label="Main" className="-mx-1.5 flex flex-wrap text-[13px] font-medium sm:-mx-2 sm:text-sm">
      {PAGES.map(([href, label]) => (
        <Link
          key={href} href={href} aria-current={path === href ? "page" : undefined}
          className="flex min-h-10 items-center border-b-[3px] border-transparent px-1.5 hover:underline aria-[current=page]:border-mark sm:px-3"
        >
          {label}
        </Link>
      ))}
    </nav>
  );
}
