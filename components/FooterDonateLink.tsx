"use client";

import { Link, usePathname } from "@/i18n/navigation";
import { donateFromPath } from "@/lib/donate/path";

/**
 * The footer's Donate link. Like the header's button it gives to the page
 * it is on: on a fundraiser's page, to that fundraiser, so a gift started
 * from the foot of someone's page is credited to them and not to the cause.
 */
export function FooterDonateLink({ className, children }: { className: string; children: React.ReactNode }) {
  const pathname = usePathname();
  return (
    <Link href={donateFromPath(pathname).href} className={className}>
      {children}
    </Link>
  );
}
