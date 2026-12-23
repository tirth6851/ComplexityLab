import type { Metadata } from "next";
import { AnalyzerWorkbench } from "@/components/analyzer/analyzer-workbench";
import type { AnalyzerProfile } from "@/components/analyzer/profile-sync";
import { getOrCreateProfile } from "@/lib/db/profiles";
import { isLanguageId } from "@/lib/analysis/languages";

/** Per-user page: the profile below is read from the signed-in session. */
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Analyzer · ComplexityLab",
  description:
    "Paste code, run the analyzer, and see its time and space complexity broken down on the gradient.",
};

async function loadAnalyzerProfile(): Promise<AnalyzerProfile> {
  const profile = await getOrCreateProfile();
  if (!profile.ok) return { canSave: false, preferredLanguage: null };
  const preferred = profile.data.preferredLanguage;
  return {
    canSave: true,
    preferredLanguage: isLanguageId(preferred) ? preferred : null,
  };
}

export default function AnalyzerPage() {
  // Deliberately not awaited: the editor renders at once and the workbench
  // applies the preferred language when (if) the profile arrives.
  return <AnalyzerWorkbench profile={loadAnalyzerProfile()} />;
}
