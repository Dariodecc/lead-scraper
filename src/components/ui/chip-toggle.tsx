import { Check } from "@phosphor-icons/react";
import { cn } from "@/lib/utils";

/** Pulsante a chip on/off per scegliere campi (colonne, payload webhook). */
export function ChipToggle({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        "inline-flex h-8 items-center gap-1.5 rounded-md border px-3 text-[13px] font-medium transition-colors",
        active
          ? "border-brand/40 bg-brand-soft text-brand"
          : "border-border bg-card text-muted-foreground hover:border-foreground/25 hover:text-foreground",
      )}
    >
      {active && <Check size={13} weight="bold" aria-hidden />}
      {children}
    </button>
  );
}
