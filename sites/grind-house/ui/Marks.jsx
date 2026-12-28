import React from "react";
const cn = (...names) => names.filter(Boolean).join(" ");

const PALETTE = [
  "bg-sky-100 text-sky-700 dark:bg-sky-950 dark:text-sky-300",
  "bg-violet-100 text-violet-700 dark:bg-violet-950 dark:text-violet-300",
  "bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300",
  "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300",
  "bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300",
  "bg-indigo-100 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300",
];

function initials(name) {
  const words = name.replace(/[^\p{L}\p{N} ]/gu, " ").split(/\s+/).filter(Boolean);
  return (words.length > 1 ? words[0][0] + words[1][0] : (words[0] ?? "?").slice(0, 2)).toUpperCase();
}

function paletteFor(name) {
  let hash = 0;
  for (const char of name) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return PALETTE[hash % PALETTE.length];
}

export function CompanyLogo({ name, className }) {
  return (
    <span
      aria-hidden
      className={cn(
        "grid size-10 shrink-0 place-items-center rounded-lg text-sm font-semibold",
        paletteFor(name),
        className,
      )}
    >
      {initials(name)}
    </span>
  );
}

const TIER_COLORS = {
  strong: "text-emerald-500",
  good: "text-sky-500",
  fair: "text-amber-500",
  low: "text-slate-400",
};

const RADIUS = 18;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

export function ScoreRing({ score = null, tier, size = 'md', stage = '' }) {
  const scored = score !== null;
  const shown = scored ? Math.round(score) : null;
  const label = scored ? `Match score ${shown} of 100${tier ? `, ${tier}` : ""}` : `Not scored yet${stage && stage !== "not scored" ? `, ${stage}` : ""}`;
  return (
        <div
          role="img"
          aria-label={label}
          className={cn("relative grid shrink-0 place-items-center", size === "lg" ? "size-14" : "size-11")}
        >
          <svg viewBox="0 0 44 44" className="absolute inset-0 -rotate-90">
            <circle
              cx="22"
              cy="22"
              r={RADIUS}
              fill="none"
              strokeWidth="4"
              className="stroke-muted"
              strokeDasharray={scored ? undefined : "3 3"}
              stroke="currentColor"
            />
            {scored && (
              <circle
                cx="22"
                cy="22"
                r={RADIUS}
                fill="none"
                strokeWidth="4"
                strokeLinecap="round"
                stroke="currentColor"
                className={TIER_COLORS[tier ?? ""] ?? "text-primary"}
                strokeDasharray={CIRCUMFERENCE}
                strokeDashoffset={CIRCUMFERENCE * (1 - (shown ?? 0) / 100)}
              />
            )}
          </svg>
          <span className={cn("font-semibold tabular-nums", size === "lg" ? "text-base" : "text-xs", !scored && "text-muted-foreground")}>
            {scored ? shown : "–"}
          </span>
        </div>
  );
}
