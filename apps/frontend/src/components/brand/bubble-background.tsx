interface Bubble {
  left: string;
  size: number;
  duration: number;
  delay: number;
  opacity: number;
  drift: number;
}

// Fixed values (not Math.random) so server and client render identically.
const BUBBLES: Bubble[] = [
  { left: "6%", size: 14, duration: 16, delay: 0, opacity: 0.5, drift: 14 },
  { left: "18%", size: 9, duration: 12, delay: 4, opacity: 0.4, drift: -10 },
  { left: "31%", size: 20, duration: 20, delay: 2, opacity: 0.35, drift: 18 },
  { left: "47%", size: 11, duration: 14, delay: 7, opacity: 0.5, drift: -14 },
  { left: "62%", size: 16, duration: 18, delay: 1, opacity: 0.4, drift: 12 },
  { left: "76%", size: 8, duration: 13, delay: 5, opacity: 0.45, drift: -8 },
  { left: "89%", size: 18, duration: 19, delay: 3, opacity: 0.35, drift: 16 },
];

/**
 * A handful of slow, low-opacity bubbles rising behind the content. Ambience
 * for login/register and the dashboard header; parent must be `relative`.
 */
export function BubbleBackground({ className = "" }: { className?: string }) {
  return (
    <div
      aria-hidden
      className={`pointer-events-none absolute inset-0 overflow-hidden ${className}`}
    >
      {BUBBLES.map((b, i) => (
        <span
          key={i}
          className="animate-bubble-rise absolute bottom-0 rounded-full border border-white/70 bg-bubble"
          style={
            {
              left: b.left,
              width: b.size,
              height: b.size,
              animationDelay: `${b.delay}s`,
              "--bubble-duration": `${b.duration}s`,
              "--bubble-opacity": b.opacity,
              "--bubble-drift": `${b.drift}px`,
            } as React.CSSProperties
          }
        />
      ))}
    </div>
  );
}
