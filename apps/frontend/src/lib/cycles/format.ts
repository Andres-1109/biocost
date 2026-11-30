// Same business time zone as the backend (apps/backend/src/common/utils/dates.ts).
const APP_TIME_ZONE = "America/Bogota";

/** Today's calendar date ('YYYY-MM-DD') in the business time zone. */
export function today(): string {
  return new Date().toLocaleDateString("en-CA", { timeZone: APP_TIME_ZONE });
}

const MONTHS = [
  "ene",
  "feb",
  "mar",
  "abr",
  "may",
  "jun",
  "jul",
  "ago",
  "sep",
  "oct",
  "nov",
  "dic",
];

/**
 * '2026-03-01' → '1 mar 2026'. Parsed by hand: `new Date('2026-03-01')` is
 * UTC midnight and would show the previous day west of Greenwich.
 */
export function formatDate(value: string | null): string {
  if (!value) return "—";
  const [year, month, day] = value.split("-").map(Number);
  return `${day} ${MONTHS[month - 1]} ${year}`;
}

const currency = new Intl.NumberFormat("es-CO", {
  style: "currency",
  currency: "COP",
  maximumFractionDigits: 0,
});

export const formatMoney = (value: number) => currency.format(value);

export const formatPercent = (value: number) =>
  `${new Intl.NumberFormat("es-CO", { maximumFractionDigits: 1 }).format(value)} %`;
