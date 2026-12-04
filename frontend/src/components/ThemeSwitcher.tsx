"use client";

import { Check } from "lucide-react";
import { THEMES, setTheme, useTheme, type ThemeId } from "@/lib/theme";

// Preview colours for each theme button: [background, gradient start, gradient end].
const SWATCHES: Record<ThemeId, [string, string, string]> = {
  midnight: ["#11121e", "#7c3aed", "#c026d3"],
  daylight: ["#ffffff", "#4f46e5", "#9333ea"],
  ocean: ["#0a1b26", "#22d3ee", "#34d399"],
};

/** Three round buttons to pick a theme. `compact` hides the labels (phone top bar). */
export function ThemeSwitcher({ compact = false }: { compact?: boolean }) {
  const active = useTheme();

  return (
    <div role="radiogroup" aria-label="Colour theme" className={compact ? "flex gap-1.5" : "grid grid-cols-3 gap-1.5"}>
      {THEMES.map((theme) => {
        const [base, from, to] = SWATCHES[theme.id];
        const selected = active === theme.id;

        return (
          <button
            key={theme.id}
            type="button"
            role="radio"
            aria-checked={selected}
            aria-label={`${theme.label} theme (${theme.description})`}
            title={`${theme.label} · ${theme.description}`}
            onClick={() => setTheme(theme.id)}
            className={`flex min-w-0 flex-col items-center gap-1.5 rounded-xl text-[11px] font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 ${
              compact ? "p-0.5" : "border px-1 py-2"
            } ${
              selected
                ? compact
                  ? ""
                  : "border-accent/50 bg-accent/10 text-fg"
                : compact
                  ? ""
                  : "border-line text-muted hover:border-line-strong hover:text-fg"
            }`}
          >
            <span
              className={`relative flex h-6 w-6 items-center justify-center rounded-full ring-2 ${
                selected ? "ring-accent" : "ring-line-strong"
              }`}
              style={{ background: `linear-gradient(135deg, ${base} 45%, ${from} 46%, ${to})` }}
            >
              {selected && <Check size={12} strokeWidth={3} className="text-white drop-shadow" />}
            </span>
            {!compact && <span className="w-full truncate text-center">{theme.label}</span>}
          </button>
        );
      })}
    </div>
  );
}
