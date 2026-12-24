import type { AnchorHTMLAttributes } from "react";

/**
 * Link from a public page into a signed-in or auth page. A full page load on
 * purpose: public pages do not run Clerk, so nothing there refreshes its
 * short-lived session token, and Clerk can only renew an expired one on a
 * document request. A client-side navigation would send a signed-in visitor to
 * the sign-in page.
 */
export function AppLink({
  href,
  ...props
}: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) {
  return <a href={href} {...props} />;
}
