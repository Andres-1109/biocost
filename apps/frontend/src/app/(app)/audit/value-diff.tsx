import type { AuditEntry } from "@/lib/audit/api";

/** Human-readable value: objects/arrays as compact JSON, null as a dash. */
function show(value: unknown): string {
  if (value === null || value === undefined) return "—";
  if (typeof value === "boolean") return value ? "Sí" : "No";
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

const same = (a: unknown, b: unknown) =>
  JSON.stringify(a) === JSON.stringify(b);

/**
 * Before/after view of one audit entry (HU-32): every field of either
 * snapshot, changed ones highlighted. A creation has no "before" and a
 * deletion no "after".
 */
export function ValueDiff({ entry }: { entry: AuditEntry }) {
  const before = entry.previousValue ?? {};
  const after = entry.newValue ?? {};
  const keys = [...new Set([...Object.keys(before), ...Object.keys(after)])];
  const hasBefore = entry.previousValue !== null;
  const hasAfter = entry.newValue !== null;

  if (keys.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">Sin valores registrados.</p>
    );
  }

  return (
    <div className="overflow-x-auto rounded-lg border">
      <table className="w-full text-sm">
        <thead className="bg-muted/50 text-left">
          <tr>
            <th className="px-3 py-2 font-medium">Campo</th>
            {hasBefore ? (
              <th className="px-3 py-2 font-medium">Antes</th>
            ) : null}
            {hasAfter ? (
              <th className="px-3 py-2 font-medium">Después</th>
            ) : null}
          </tr>
        </thead>
        <tbody>
          {keys.map((key) => {
            const changed =
              hasBefore && hasAfter && !same(before[key], after[key]);
            return (
              <tr
                key={key}
                data-changed={changed || undefined}
                className={`border-t align-top ${changed ? "bg-amber-50" : ""}`}
              >
                <td className="px-3 py-1.5 font-mono text-xs whitespace-nowrap text-muted-foreground">
                  {key}
                </td>
                {hasBefore ? (
                  <td
                    className={`px-3 py-1.5 break-all ${changed ? "text-red-800 line-through decoration-1" : ""}`}
                  >
                    {show(before[key])}
                  </td>
                ) : null}
                {hasAfter ? (
                  <td
                    className={`px-3 py-1.5 break-all ${changed ? "font-medium text-emerald-800" : ""}`}
                  >
                    {show(after[key])}
                  </td>
                ) : null}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
