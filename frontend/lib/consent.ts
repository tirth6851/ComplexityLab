/*
 * Plain module on purpose: the root layout (server) and ConsentGate (client)
 * both need these as real values, which a "use client" module cannot provide.
 */
export const CONSENT_COOKIE = "cl-consent";
/** Bump when the privacy policy / terms materially change to re-prompt. */
export const CONSENT_VERSION = "v1";
/** Set on <html>; globals.css hides the server-rendered dialog when present. */
export const CONSENTED_ATTRIBUTE = "data-consented";

/** Runs before first paint so returning visitors never see the dialog flash. */
export const CONSENT_BOOT_SCRIPT = `
try {
  if (document.cookie.split("; ").indexOf("${CONSENT_COOKIE}=${CONSENT_VERSION}") > -1) {
    document.documentElement.setAttribute("${CONSENTED_ATTRIBUTE}", "");
  }
} catch (e) {}
`;
