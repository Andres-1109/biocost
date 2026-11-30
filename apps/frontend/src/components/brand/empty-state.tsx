import type { ReactNode } from "react";

interface EmptyStateProps {
  title: string;
  description?: string;
  /** Call to action, e.g. a "Crear" button. */
  action?: ReactNode;
}

/**
 * Pond-themed empty state (brand motif, INSTRUCTIONS.md Section 15): a silver
 * fish resting under a few bubbles instead of a generic "no data" icon.
 */
export function EmptyState({ title, description, action }: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center gap-3 px-4 py-10 text-center">
      <svg
        viewBox="0 0 120 100"
        className="w-32"
        role="img"
        aria-label="Pez plateado entre burbujas"
      >
        {/* water line */}
        <path
          d="M4 48 q14 -8 28 0 t28 0 t28 0 t28 0"
          className="fill-none stroke-bubble"
          strokeWidth="3"
          strokeLinecap="round"
        />
        {/* bubbles */}
        <circle
          cx="30"
          cy="22"
          r="5"
          className="fill-bubble stroke-sign-blue"
          strokeWidth="1"
        />
        <circle
          cx="40"
          cy="12"
          r="3"
          className="fill-bubble stroke-sign-blue"
          strokeWidth="1"
        />
        <circle
          cx="86"
          cy="18"
          r="4"
          className="fill-bubble stroke-sign-blue"
          strokeWidth="1"
        />
        {/* fish */}
        <g transform="translate(26 44)">
          <path d="M4 16 L0 6 L11 13 Z" className="fill-fish-charcoal" />
          <path d="M4 16 L0 26 L11 19 Z" className="fill-fish-charcoal-soft" />
          <path d="M20 9 L26 2 L30 10 Z" className="fill-fish-charcoal" />
          <path
            d="M8 16 C14 4 32 3 42 14 C43 15 43 17 42 18 C32 29 14 28 8 16 Z"
            className="fill-fish stroke-fish-charcoal-soft"
            strokeWidth="1"
            transform="scale(1.6) translate(0 -2)"
          />
          <circle cx="61" cy="22" r="2.4" className="fill-fish-charcoal" />
        </g>
      </svg>
      <h2 className="text-base font-semibold">{title}</h2>
      {description ? (
        <p className="max-w-sm text-sm text-muted-foreground">{description}</p>
      ) : null}
      {action}
    </div>
  );
}
