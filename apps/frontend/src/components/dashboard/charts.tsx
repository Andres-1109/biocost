"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  type TooltipContentProps,
} from "recharts";
import type {
  NameType,
  ValueType,
} from "recharts/types/component/DefaultTooltipContent";
import { formatMoney } from "@/lib/cycles/format";
import type { CategorySlice, MonthPoint } from "@/lib/dashboard/types";

/*
 * Categorical palette, fixed order (dataviz reference palette, validated with
 * scripts/validate_palette.js for these 7 slots on the light surface: CVD and
 * normal-vision separation pass; slots 3–5 are below 3:1 contrast, so the pie
 * ships a value table as its relief). Color follows the ENTITY: each expense
 * category keeps its slot whatever the filter shows.
 */
const SERIES = {
  ingresos: "#2a78d6",
  egresos: "#eb6834",
};
export const CATEGORY_COLOR: Record<string, string> = {
  CONSUMO_INSUMOS: "#2a78d6",
  ALEVINOS: "#eb6834",
  MANO_DE_OBRA: "#1baf7a",
  MANTENIMIENTO: "#eda100",
  SERVICIOS: "#e87ba4",
  TRANSPORTE: "#008300",
  OTROS: "#6250d6",
};
const SURFACE = "#ffffff";
const GRID = "#e6e9ea";
const AXIS_TEXT = "#5b6468";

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
const monthLabel = (mes: string) => {
  const [y, m] = mes.split("-").map(Number);
  return `${MONTHS[m - 1]} ${String(y).slice(2)}`;
};
const compact = new Intl.NumberFormat("es-CO", {
  notation: "compact",
  maximumFractionDigits: 1,
});
const axisMoney = (v: number) =>
  `${v < 0 ? "-" : ""}$${compact.format(Math.abs(v))}`;

/** Values lead, series names follow; short line keys, not boxes. */
function ChartTooltip({
  active,
  payload,
  label,
}: TooltipContentProps<ValueType, NameType>) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-lg border bg-popover px-3 py-2 text-xs shadow-md">
      {label ? (
        <p className="mb-1 font-medium text-muted-foreground">
          {monthLabel(String(label))}
        </p>
      ) : null}
      <ul className="space-y-1">
        {payload.map((item) => (
          <li
            key={String(item.dataKey ?? item.name)}
            className="flex items-center gap-2"
          >
            <span
              className="h-0.5 w-3 rounded-full"
              style={{ backgroundColor: item.color ?? item.payload?.fill }}
              aria-hidden
            />
            <span className="font-semibold tabular-nums text-foreground">
              {formatMoney(Number(item.value))}
            </span>
            <span className="text-muted-foreground">{item.name}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

const axisProps = {
  tick: { fill: AXIS_TEXT, fontSize: 12 },
  tickLine: false,
  axisLine: false,
} as const;

/** HU-25 bar: ingresos vs egresos per month. */
export function IncomeExpenseChart({ data }: { data: MonthPoint[] }) {
  return (
    <ResponsiveContainer width="100%" height={280}>
      <BarChart
        data={data}
        barGap={2}
        barCategoryGap="28%"
        margin={{ top: 8, right: 8, left: 8, bottom: 0 }}
      >
        <CartesianGrid vertical={false} stroke={GRID} />
        <XAxis dataKey="mes" tickFormatter={monthLabel} {...axisProps} />
        <YAxis tickFormatter={axisMoney} width={64} {...axisProps} />
        <Tooltip
          content={ChartTooltip}
          cursor={{ fill: "rgba(79,159,214,0.08)" }}
        />
        <Legend
          iconType="rect"
          iconSize={10}
          wrapperStyle={{ fontSize: 12, color: AXIS_TEXT }}
        />
        <Bar
          dataKey="ingresos"
          name="Ingresos"
          fill={SERIES.ingresos}
          radius={[4, 4, 0, 0]}
          maxBarSize={32}
          isAnimationActive={false}
        />
        <Bar
          dataKey="egresos"
          name="Egresos"
          fill={SERIES.egresos}
          radius={[4, 4, 0, 0]}
          maxBarSize={32}
          isAnimationActive={false}
        />
      </BarChart>
    </ResponsiveContainer>
  );
}

/** HU-25 line: how the accumulated profit evolves month by month. */
export function ProfitTrendChart({ data }: { data: MonthPoint[] }) {
  return (
    <ResponsiveContainer width="100%" height={280}>
      <LineChart data={data} margin={{ top: 8, right: 16, left: 8, bottom: 0 }}>
        <CartesianGrid vertical={false} stroke={GRID} />
        <XAxis dataKey="mes" tickFormatter={monthLabel} {...axisProps} />
        <YAxis tickFormatter={axisMoney} width={64} {...axisProps} />
        <ReferenceLine y={0} stroke={AXIS_TEXT} strokeDasharray="4 4" />
        <Tooltip
          content={ChartTooltip}
          cursor={{ stroke: AXIS_TEXT, strokeWidth: 1 }}
        />
        <Line
          type="linear"
          isAnimationActive={false}
          dataKey="utilidadAcumulada"
          name="Utilidad acumulada"
          stroke={SERIES.ingresos}
          strokeWidth={2}
          dot={{ r: 4, strokeWidth: 2, stroke: SURFACE, fill: SERIES.ingresos }}
          activeDot={{ r: 6, strokeWidth: 2, stroke: SURFACE }}
        />
      </LineChart>
    </ResponsiveContainer>
  );
}

/**
 * HU-25 pie: share of egresos per category. The table beside it carries the
 * values and percentages (identity never by color alone; contrast relief).
 */
export function ExpenseDistributionChart({ data }: { data: CategorySlice[] }) {
  return (
    <div className="grid items-center gap-4 sm:grid-cols-[minmax(0,220px)_1fr]">
      <ResponsiveContainer width="100%" height={220}>
        <PieChart>
          <Tooltip
            content={({ active, payload }) =>
              active && payload?.length ? (
                <div className="rounded-lg border bg-popover px-3 py-2 text-xs shadow-md">
                  <span className="font-semibold tabular-nums">
                    {formatMoney(Number(payload[0].value))}
                  </span>{" "}
                  <span className="text-muted-foreground">
                    {payload[0].name}
                  </span>
                </div>
              ) : null
            }
          />
          <Pie
            data={data}
            dataKey="monto"
            nameKey="label"
            innerRadius="55%"
            outerRadius="95%"
            stroke={SURFACE}
            strokeWidth={2}
            isAnimationActive={false}
          >
            {data.map((slice) => (
              <Cell
                key={slice.categoria}
                fill={CATEGORY_COLOR[slice.categoria] ?? AXIS_TEXT}
              />
            ))}
          </Pie>
        </PieChart>
      </ResponsiveContainer>
      <table
        className="w-full text-sm"
        aria-label="Distribución de egresos por categoría"
      >
        <tbody>
          {data.map((slice) => (
            <tr key={slice.categoria} className="border-b last:border-0">
              <td className="py-1.5 pr-2">
                <span className="inline-flex items-center gap-2">
                  <span
                    className="size-2.5 shrink-0 rounded-sm"
                    style={{
                      backgroundColor:
                        CATEGORY_COLOR[slice.categoria] ?? AXIS_TEXT,
                    }}
                    aria-hidden
                  />
                  {slice.label}
                </span>
              </td>
              <td className="py-1.5 text-right tabular-nums text-muted-foreground">
                {slice.porcentaje.toLocaleString("es-CO")} %
              </td>
              <td className="py-1.5 pl-3 text-right font-medium tabular-nums">
                {formatMoney(slice.monto)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
