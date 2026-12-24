import type { ReactNode } from "react";
import { ClerkProvider } from "@clerk/nextjs";

/**
 * Mounted only by the layouts that need Clerk, not the root layout, so public
 * pages do not download it.
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  return (
    <ClerkProvider
      signInUrl="/sign-in"
      signUpUrl="/sign-up"
      afterSignOutUrl="/"
    >
      {children}
    </ClerkProvider>
  );
}
