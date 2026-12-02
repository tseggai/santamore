import type { DonateRequest } from "@/lib/donate/types";

const FUNDRAISER = /^\/f\/([a-z0-9-]{1,100})(?:\/|$)/;

/**
 * What the Donate button in the site header gives to, from the page it is
 * on (the path without its locale). On a fundraiser's page it gives to that
 * page, like the page's own button, so a gift made from the header lands
 * where the visitor is looking. Everywhere else it is the open cause.
 */
export function donateFromPath(pathname: string): { request: DonateRequest; href: string } {
  const fundraiser = FUNDRAISER.exec(pathname);
  if (fundraiser) {
    const slug = fundraiser[1]!;
    return { request: { kind: "fundraiser", slug }, href: `/f/${slug}/podrzi` };
  }
  return { request: { kind: "campaign" }, href: "/podrzi" };
}
