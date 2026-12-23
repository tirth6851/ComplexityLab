"use client";

import * as React from "react";
import { DataUnavailableNotice } from "@/components/ui/data-unavailable-notice";
import type { LanguageId } from "@/lib/analysis/languages";

export interface AnalyzerProfile {
  /** False when the database can't be reached, so nothing can be saved. */
  canSave: boolean;
  preferredLanguage: LanguageId | null;
}

/**
 * Applies the profile to the workbench once it arrives. Lives behind its own
 * Suspense boundary so a slow or dead database never holds up the editor.
 */
export function ProfileSync({
  profile,
  onLoaded,
}: {
  profile: Promise<AnalyzerProfile>;
  onLoaded: (profile: AnalyzerProfile) => void;
}) {
  const loaded = React.use(profile);
  const onLoadedRef = React.useRef(onLoaded);
  React.useEffect(() => {
    onLoadedRef.current = onLoaded;
  });
  React.useEffect(() => {
    onLoadedRef.current(loaded);
  }, [loaded]);

  if (loaded.canSave) return null;
  return (
    <DataUnavailableNotice>
      You can still analyze code, but results and snippets can&apos;t be saved
      until our database is back.
    </DataUnavailableNotice>
  );
}
