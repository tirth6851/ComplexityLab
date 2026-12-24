import type { ReactNode } from "react";
import { AuthProvider } from "@/components/layout/auth-provider";

export default function SsoCallbackLayout({ children }: { children: ReactNode }) {
  return <AuthProvider>{children}</AuthProvider>;
}
