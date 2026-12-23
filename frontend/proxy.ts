import { clerkMiddleware, createRouteMatcher } from "@clerk/nextjs/server";
import { NextResponse, type NextFetchEvent, type NextRequest } from "next/server";

/**
 * Route protection (Next.js 16 "proxy" convention — replaces middleware.ts).
 * Everything is public by default; routes matched below require an authenticated
 * Clerk session. `auth.protect()` redirects signed-out users to the sign-in URL.
 *
 * "Public by default" means any new route you add is automatically public until
 * you list it here. If you add an authenticated page, add its pattern to
 * PROTECTED_ROUTES or it will be accessible without signing in.
 */

/** Route patterns that require an authenticated session (exported for tests). */
export const PROTECTED_ROUTES = [
  "/dashboard(.*)",
  "/analyzer(.*)",
  "/analyses(.*)",
  "/snippets(.*)",
  "/playground(.*)",
  "/progress(.*)",
  "/settings(.*)",
  "/chat(.*)",
  "/learning(.*)",
] as const;

const isProtectedRoute = createRouteMatcher([...PROTECTED_ROUTES]);

/**
 * Only these need Clerk on the server: signed-in pages, the two auth pages
 * (which call `auth()`), and the API. Running it on public pages made Clerk
 * redirect cookieless visitors, search crawlers included, to its handshake
 * host before they saw any content.
 */
const needsClerk = createRouteMatcher([
  ...PROTECTED_ROUTES,
  "/sign-in(.*)",
  "/sign-up(.*)",
  "/sso-callback(.*)",
  "/(api|trpc)(.*)",
]);

const withClerk = clerkMiddleware(async (auth, req) => {
  if (isProtectedRoute(req)) {
    // Send signed-out visitors to the branded in-app sign-in page rather
    // than Clerk's hosted accounts.dev page.
    await auth.protect({
      unauthenticatedUrl: new URL("/sign-in", req.url).toString(),
    });
  }
});

export default function proxy(req: NextRequest, event: NextFetchEvent) {
  return needsClerk(req) ? withClerk(req, event) : NextResponse.next();
}

export const config = {
  matcher: [
    // Run on everything except Next internals and static assets...
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    // ...and always run on API routes.
    "/(api|trpc)(.*)",
  ],
};
