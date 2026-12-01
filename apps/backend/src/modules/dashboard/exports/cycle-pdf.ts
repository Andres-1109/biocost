import {
  Document,
  Image,
  Page,
  renderToBuffer,
  StyleSheet,
  Text,
  View,
} from '@react-pdf/renderer';
import {
  createElement as h,
  type ComponentProps,
  type ReactElement,
} from 'react';
import type { CycleReport } from '../reports.service.js';

// Brand palette (INSTRUCTIONS.md Section 15).
const BLUE = '#2B78AD';
const SIGN_BLUE = '#4F9FD6';
const CHARCOAL = '#2E2E2E';
const MUTED = '#5B6468';
const LINE = '#D6DADC';
const BUBBLE = '#DFF0FA';

const MONTHS = [
  'ene',
  'feb',
  'mar',
  'abr',
  'may',
  'jun',
  'jul',
  'ago',
  'sep',
  'oct',
  'nov',
  'dic',
];
const date = (iso: string | null) => {
  if (!iso) return '-';
  const [y, m, d] = iso.split('-').map(Number);
  return `${d} ${MONTHS[m - 1]} ${y}`;
};
// Built-in PDF fonts only cover Latin-1: plain "-" instead of a typographic
// minus, and the thousands separator written out explicitly.
const money = (v: number) =>
  `${v < 0 ? '-' : ''}$${Math.abs(v).toLocaleString('es-CO', { maximumFractionDigits: 0 })}`;
const pct = (v: number | null) =>
  v === null
    ? 'Sin ingresos'
    : `${v.toLocaleString('es-CO', { maximumFractionDigits: 1 })} %`;

const s = StyleSheet.create({
  page: {
    padding: 36,
    paddingBottom: 48,
    fontSize: 9,
    color: CHARCOAL,
    fontFamily: 'Helvetica',
  },
  letterhead: {
    flexDirection: 'row',
    alignItems: 'center',
    borderBottom: `2 solid ${BLUE}`,
    paddingBottom: 10,
    marginBottom: 14,
  },
  logo: { width: 64, height: 64, objectFit: 'contain', marginRight: 12 },
  companyName: { fontSize: 15, fontFamily: 'Helvetica-Bold', color: BLUE },
  companyLine: { fontSize: 9, color: MUTED, marginTop: 2 },
  title: { fontSize: 13, fontFamily: 'Helvetica-Bold', marginBottom: 2 },
  subtitle: { fontSize: 9, color: MUTED, marginBottom: 12 },
  sectionTitle: {
    fontSize: 11,
    fontFamily: 'Helvetica-Bold',
    color: BLUE,
    marginTop: 14,
    marginBottom: 6,
  },
  kpiGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  kpi: { width: '32%', border: `1 solid ${LINE}`, borderRadius: 4, padding: 6 },
  kpiLabel: { fontSize: 8, color: MUTED },
  kpiValue: { fontSize: 12, fontFamily: 'Helvetica-Bold', marginTop: 2 },
  barRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 4 },
  barLabel: { width: '34%', fontSize: 8 },
  barTrack: {
    width: '44%',
    height: 9,
    backgroundColor: BUBBLE,
    borderRadius: 2,
  },
  barFill: { height: 9, backgroundColor: SIGN_BLUE, borderRadius: 2 },
  barValue: { width: '22%', fontSize: 8, textAlign: 'right' },
  th: {
    flexDirection: 'row',
    backgroundColor: BLUE,
    color: '#FFFFFF',
    fontFamily: 'Helvetica-Bold',
    paddingVertical: 4,
  },
  tr: {
    flexDirection: 'row',
    borderBottom: `0.5 solid ${LINE}`,
    paddingVertical: 3,
  },
  cell: { paddingHorizontal: 3 },
  right: { textAlign: 'right' },
  footer: {
    position: 'absolute',
    bottom: 20,
    left: 36,
    right: 36,
    flexDirection: 'row',
    justifyContent: 'space-between',
    fontSize: 7,
    color: MUTED,
  },
});

type PdfStyle = ComponentProps<typeof Text>['style'];

const text = (style: PdfStyle, value: string) =>
  h(Text, { style } as ComponentProps<typeof Text>, value);

function table(
  columns: { label: string; width: string; right?: boolean }[],
  rows: string[][],
): ReactElement {
  return h(
    View,
    null,
    h(
      View,
      { style: s.th, fixed: true },
      ...columns.map((c) =>
        text([s.cell, { width: c.width }, c.right ? s.right : {}], c.label),
      ),
    ),
    ...rows.map((row, i) =>
      h(
        View,
        { key: i, style: s.tr, wrap: false },
        ...row.map((value, j) =>
          text(
            [
              s.cell,
              { width: columns[j].width },
              columns[j].right ? s.right : {},
            ],
            value,
          ),
        ),
      ),
    ),
  );
}

/**
 * HU-26 PDF: company letterhead (Stage 4 logo and data), KPI summary,
 * expense-distribution chart, transaction table and FIFO consumptions.
 * Rendered in-process with @react-pdf/renderer (no headless browser).
 */
export async function buildCyclePdf(report: CycleReport): Promise<Buffer> {
  const { company, cycle, dashboard } = report;
  const { kpis } = dashboard;

  const letterhead = h(
    View,
    { style: s.letterhead },
    company.logo
      ? h(Image, {
          style: s.logo,
          src: { data: company.logo.data, format: company.logo.format },
        })
      : null,
    h(
      View,
      null,
      text(s.companyName, company.name),
      company.nit ? text(s.companyLine, `NIT ${company.nit}`) : null,
      [company.address, company.phone].some(Boolean)
        ? text(
            s.companyLine,
            [company.address, company.phone].filter(Boolean).join('  ·  '),
          )
        : null,
    ),
  );

  const kpiCards: [string, string][] = [
    ['Ingresos', money(kpis.ingresos)],
    ['Egresos totales', money(kpis.egresos)],
    ['Utilidad neta', money(kpis.utilidadNeta)],
    ['Margen', pct(kpis.margen)],
    ['Costo de insumos (FIFO)', money(kpis.costoConsumoInsumos)],
    [
      'Costo por kg',
      kpis.costoPorKg === null ? 'Sin ventas por kg' : money(kpis.costoPorKg),
    ],
  ];

  const maxCategory = Math.max(
    ...dashboard.egresosPorCategoria.map((c) => c.monto),
    1,
  );
  const distribution = dashboard.egresosPorCategoria.length
    ? dashboard.egresosPorCategoria.map((c) =>
        h(
          View,
          { key: c.categoria, style: s.barRow },
          text(s.barLabel, c.label),
          h(
            View,
            { style: s.barTrack },
            h(View, {
              style: [
                s.barFill,
                { width: `${(c.monto / maxCategory) * 100}%` },
              ],
            }),
          ),
          text(
            s.barValue,
            `${money(c.monto)} (${c.porcentaje.toLocaleString('es-CO')} %)`,
          ),
        ),
      )
    : [text(s.subtitle, 'Sin egresos registrados.')];

  const doc = h(
    Document,
    {
      title: `Informe ${cycle.name}`,
      author: company.name,
      creator: 'Biocost',
      producer: 'Biocost',
    },
    h(
      Page,
      { size: 'A4', style: s.page },
      letterhead,
      text(s.title, `Informe del ciclo «${cycle.name}»`),
      text(
        s.subtitle,
        `${cycle.farmName}  ·  Siembra ${date(cycle.fechaSiembra)}  ·  ${
          cycle.status === 'CERRADO'
            ? `Cosecha ${date(cycle.fechaCosecha)}`
            : 'Ciclo activo'
        }  ·  Generado el ${date(report.generatedOn)}`,
      ),

      text(s.sectionTitle, 'Resumen'),
      h(
        View,
        { style: s.kpiGrid },
        ...kpiCards.map(([label, value]) =>
          h(
            View,
            { key: label, style: s.kpi },
            text(s.kpiLabel, label),
            text(s.kpiValue, value),
          ),
        ),
      ),
      text(
        [s.subtitle, { marginTop: 6 }],
        'Los egresos suman los gastos del ciclo y el costo real (FIFO) del alimento y los químicos que consumió; las compras al inventario no se cargan directamente al ciclo.',
      ),

      text(s.sectionTitle, 'Distribución de egresos'),
      ...distribution,

      text(s.sectionTitle, `Transacciones (${report.transactions.length})`),
      report.transactions.length
        ? table(
            [
              { label: 'Fecha', width: '13%' },
              { label: 'Categoría', width: '20%' },
              { label: 'Detalle', width: '30%' },
              { label: 'Proveedor', width: '19%' },
              { label: 'Monto', width: '18%', right: true },
            ],
            report.transactions.map((t) => [
              date(t.fecha),
              t.categoria,
              [
                t.detalle,
                t.cantidadPeces ? `${t.cantidadPeces} peces` : null,
                t.cantidad && t.unidad ? `${t.cantidad} ${t.unidad}` : null,
              ]
                .filter(Boolean)
                .join(' · '),
              t.proveedor ?? '-',
              `${t.type === 'INGRESO' ? '+' : '-'}${money(t.monto)}`,
            ]),
          )
        : text(s.subtitle, 'Sin transacciones.'),

      text(s.sectionTitle, `Consumo de insumos (${report.consumos.length})`),
      report.consumos.length
        ? table(
            [
              { label: 'Fecha', width: '13%' },
              { label: 'Insumo', width: '24%' },
              { label: 'Cantidad', width: '13%', right: true },
              { label: 'Lotes', width: '32%' },
              { label: 'Costo FIFO', width: '18%', right: true },
            ],
            report.consumos.map((c) => [
              date(c.fecha),
              c.insumo,
              `${c.cantidad} ${c.unidad}`,
              c.lotes,
              money(c.costo),
            ]),
          )
        : text(s.subtitle, 'Sin consumos registrados.'),

      h(
        View,
        { style: s.footer, fixed: true },
        text({}, `${company.name} · Biocost`),
        h(Text, {
          render: ({
            pageNumber,
            totalPages,
          }: {
            pageNumber: number;
            totalPages: number;
          }) => `Página ${pageNumber} de ${totalPages}`,
        }),
      ),
    ),
  );

  return renderToBuffer(doc as Parameters<typeof renderToBuffer>[0]);
}
