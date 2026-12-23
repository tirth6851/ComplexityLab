import { TriangleAlert } from "lucide-react";
import { cn } from "@/lib/utils";

/** Shown wherever saved data can't be read or written because the DB is down. */
export function DataUnavailableNotice({
  title = "Saving is unavailable right now.",
  children,
  className,
}: {
  title?: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      role="status"
      className={cn(
        "flex items-start gap-2.5 rounded-ds-md border border-line bg-[var(--warn-bg)] px-4 py-3 text-sm text-ink-secondary",
        className,
      )}
    >
      <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0 text-warn" aria-hidden />
      <span>
        <span className="font-medium text-ink-primary">{title}</span> {children}
      </span>
    </div>
  );
}
