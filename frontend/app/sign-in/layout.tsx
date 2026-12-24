import type { ReactNode } from "react";
import { AuthProvider } from "@/components/layout/auth-provider";

export default function SignInLayout({ children }: { children: ReactNode }) {
  return <AuthProvider>{children}</AuthProvider>;
}
