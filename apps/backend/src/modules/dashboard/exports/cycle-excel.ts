import ExcelJS from 'exceljs';
import type { CycleReport } from '../reports.service.js';

const MONEY_FMT = '"$"#,##0.00;[Red]-"$"#,##0.00';
const QTY_FMT = '#,##0.###';
const HEADER_FILL: ExcelJS.Fill = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: 'FF2B78AD' },
};

/** 'YYYY-MM-DD' → a UTC date so Excel shows the same calendar day. */
const asDate = (iso: string) => new Date(`${iso}T00:00:00Z`);

function styleHeader(row: ExcelJS.Row) {
  row.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  row.fill = HEADER_FILL;
  row.alignment = { vertical: 'middle' };
}

/**
 * HU-26 Excel export: a summary sheet plus line-by-line transaction detail
 * and the FIFO consumptions. Amounts are real numbers (not text), so the
 * file can be summed and filtered in Excel.
 */
export async function buildCycleExcel(report: CycleReport): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Biocost';
  wb.created = new Date();
  const { kpis } = report.dashboard;

  // --- Resumen -------------------------------------------------------------
  const summary = wb.addWorksheet('Resumen');
  summary.columns = [
    { key: 'label', width: 34 },
    { key: 'value', width: 28 },
  ];
  summary.addRow(['Biocost — Informe del ciclo']).font = {
    bold: true,
    size: 14,
  };
  summary.addRow([]);
  const info: [string, string | number | Date | null][] = [
    ['Empresa', report.company.name],
    ['NIT', report.company.nit],
    ['Ciclo', report.cycle.name],
    ['Finca', report.cycle.farmName],
    ['Estado', report.cycle.status === 'ACTIVO' ? 'Activo' : 'Cerrado'],
    ['Fecha de siembra', asDate(report.cycle.fechaSiembra)],
    [
      'Fecha de cosecha',
      report.cycle.fechaCosecha ? asDate(report.cycle.fechaCosecha) : null,
    ],
    ['Generado el', asDate(report.generatedOn)],
  ];
  for (const [label, value] of info) {
    const row = summary.addRow([label, value ?? '—']);
    row.getCell(1).font = { bold: true };
    if (value instanceof Date) row.getCell(2).numFmt = 'dd/mm/yyyy';
  }
  summary.addRow([]);
  styleHeader(summary.addRow(['Indicador', 'Valor']));
  const kpiRows: [string, number | null, string][] = [
    ['Ingresos', kpis.ingresos, MONEY_FMT],
    ['Egresos directos del ciclo', kpis.egresosDirectos, MONEY_FMT],
    ['Costo de insumos consumidos (FIFO)', kpis.costoConsumoInsumos, MONEY_FMT],
    ['Egresos totales', kpis.egresos, MONEY_FMT],
    ['Utilidad neta', kpis.utilidadNeta, MONEY_FMT],
    ['Margen (%)', kpis.margen, '0.00"%"'],
    ['Kg vendidos', kpis.kgVendidos, QTY_FMT],
    ['Costo por kg', kpis.costoPorKg, MONEY_FMT],
    ['Peces vendidos', kpis.pecesVendidos, '#,##0'],
  ];
  for (const [label, value, fmt] of kpiRows) {
    const row = summary.addRow([label, value ?? '—']);
    if (value !== null) row.getCell(2).numFmt = fmt;
  }
  summary.addRow([]);
  styleHeader(summary.addRow(['Egresos por categoría', 'Monto']));
  for (const c of report.dashboard.egresosPorCategoria) {
    summary
      .addRow([`${c.label} (${c.porcentaje}%)`, c.monto])
      .getCell(2).numFmt = MONEY_FMT;
  }

  // --- Transacciones -------------------------------------------------------
  const tx = wb.addWorksheet('Transacciones', {
    views: [{ state: 'frozen', ySplit: 1 }],
  });
  tx.columns = [
    {
      header: 'Fecha',
      key: 'fecha',
      width: 12,
      style: { numFmt: 'dd/mm/yyyy' },
    },
    { header: 'Tipo', key: 'type', width: 10 },
    { header: 'Categoría', key: 'categoria', width: 22 },
    { header: 'Detalle', key: 'detalle', width: 28 },
    { header: 'Proveedor', key: 'proveedor', width: 24 },
    {
      header: 'Cantidad',
      key: 'cantidad',
      width: 11,
      style: { numFmt: QTY_FMT },
    },
    { header: 'Unidad', key: 'unidad', width: 9 },
    { header: 'Peces', key: 'peces', width: 9, style: { numFmt: '#,##0' } },
    { header: 'Monto', key: 'monto', width: 16, style: { numFmt: MONEY_FMT } },
    { header: 'Descripción', key: 'descripcion', width: 36 },
    { header: 'Registró', key: 'registradoPor', width: 18 },
    { header: 'Factura', key: 'factura', width: 9 },
  ];
  styleHeader(tx.getRow(1));
  for (const t of report.transactions) {
    tx.addRow({
      fecha: asDate(t.fecha),
      type: t.type === 'INGRESO' ? 'Ingreso' : 'Egreso',
      categoria: t.categoria,
      detalle: t.detalle,
      proveedor: t.proveedor,
      cantidad: t.cantidad,
      unidad: t.unidad,
      peces: t.cantidadPeces,
      // Egresos negative so a plain SUM gives the cycle's net cash flow.
      monto: t.type === 'INGRESO' ? t.monto : -t.monto,
      descripcion: t.descripcion,
      registradoPor: t.registradoPor,
      factura: t.tieneFactura ? 'Sí' : 'No',
    });
  }
  if (report.transactions.length) {
    tx.autoFilter = { from: 'A1', to: `L${report.transactions.length + 1}` };
  }

  // --- Consumos FIFO ---------------------------------------------------------
  const cons = wb.addWorksheet('Consumo de insumos', {
    views: [{ state: 'frozen', ySplit: 1 }],
  });
  cons.columns = [
    {
      header: 'Fecha',
      key: 'fecha',
      width: 12,
      style: { numFmt: 'dd/mm/yyyy' },
    },
    { header: 'Insumo', key: 'insumo', width: 28 },
    {
      header: 'Cantidad',
      key: 'cantidad',
      width: 11,
      style: { numFmt: QTY_FMT },
    },
    { header: 'Unidad', key: 'unidad', width: 9 },
    {
      header: 'Costo FIFO',
      key: 'costo',
      width: 16,
      style: { numFmt: MONEY_FMT },
    },
    { header: 'Lotes (cantidad x precio)', key: 'lotes', width: 48 },
  ];
  styleHeader(cons.getRow(1));
  for (const c of report.consumos) {
    cons.addRow({ ...c, fecha: asDate(c.fecha) });
  }

  return Buffer.from(await wb.xlsx.writeBuffer());
}
