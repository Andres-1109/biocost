"use client";

import { motion } from "framer-motion";

interface FishSpinnerProps {
  /** Diameter of the circular loop, in px. */
  size?: number;
  label?: string;
  className?: string;
}

/**
 * Silver-gray jumping fish (charcoal fins/eye, scale lines) leaping around a
 * circular loop, echoing the fish carved on the Biocost sign. Replaces every
 * generic spinner in the app.
 */
export function FishSpinner({
  size = 72,
  label = "Cargando…",
  className = "",
}: FishSpinnerProps) {
  const fishSize = Math.round(size * 0.42);

  return (
    <div
      role="status"
      aria-live="polite"
      className={`inline-flex flex-col items-center gap-2 ${className}`}
    >
      <div className="relative" style={{ width: size, height: size }}>
        <div
          className="absolute inset-0 rounded-full border-2 border-dashed border-bubble"
          aria-hidden
        />
        <motion.div
          className="absolute inset-0"
          animate={{ rotate: 360 }}
          transition={{ duration: 1.8, ease: "linear", repeat: Infinity }}
        >
          {/* The fish sits at the top of the orbit and is tilted along the path */}
          <motion.div
            className="absolute left-1/2 top-0"
            style={{
              width: fishSize,
              height: fishSize,
              marginLeft: -fishSize / 2,
              marginTop: -fishSize / 2,
            }}
            animate={{ y: [0, -4, 0] }}
            transition={{ duration: 0.9, ease: "easeInOut", repeat: Infinity }}
          >
            <Fish />
          </motion.div>
        </motion.div>
      </div>
      <span className="sr-only">{label}</span>
      {label ? (
        <span aria-hidden className="text-sm text-primary-dark">
          {label}
        </span>
      ) : null}
    </div>
  );
}

function Fish() {
  return (
    <svg viewBox="0 0 48 32" className="h-full w-full" aria-hidden>
      {/* tail + fins */}
      <path d="M4 16 L0 6 L11 13 Z" className="fill-fish-charcoal" />
      <path d="M4 16 L0 26 L11 19 Z" className="fill-fish-charcoal-soft" />
      <path d="M20 9 L26 2 L30 10 Z" className="fill-fish-charcoal" />
      {/* body */}
      <path
        d="M8 16 C14 4 32 3 42 14 C43 15 43 17 42 18 C32 29 14 28 8 16 Z"
        className="fill-fish stroke-fish-charcoal-soft"
        strokeWidth="1"
      />
      {/* scale lines */}
      <g
        className="stroke-fish-charcoal-soft"
        strokeWidth="0.8"
        fill="none"
        strokeLinecap="round"
      >
        <path d="M16 12 q3 4 0 8" />
        <path d="M21 10.5 q3.5 5.5 0 11" />
        <path d="M26 10.5 q3.5 5.5 0 11" />
        <path d="M31 12 q3 4 0 8" />
      </g>
      {/* gill + eye */}
      <path
        d="M34 11 q-3 5 0 10"
        className="stroke-fish-charcoal"
        strokeWidth="1.3"
        fill="none"
      />
      <circle cx="38.5" cy="14" r="1.6" className="fill-fish-charcoal" />
      <circle cx="39" cy="13.5" r="0.5" className="fill-ink" />
    </svg>
  );
}
