"use client";

import { useState } from "react";
import { FileSpreadsheet, FileText } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { downloadCycleReport, type ExportFormat } from "@/lib/dashboard/api";
import { getErrorMessage } from "@/lib/http-client";

/** HU-26: downloads the cycle's PDF report or Excel detail. */
export function ExportButtons({
  cycleId,
  cycleName,
}: {
  cycleId: string;
  cycleName: string;
}) {
  const [busy, setBusy] = useState<ExportFormat | null>(null);

  async function download(format: ExportFormat) {
    setBusy(format);
    try {
      await downloadCycleReport(cycleId, cycleName, format);
    } catch (e) {
      toast.error(getErrorMessage(e, "No se pudo generar el archivo"));
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="flex flex-wrap gap-2">
      <Button
        variant="outline"
        disabled={busy !== null}
        onClick={() => void download("pdf")}
      >
        <FileText data-icon="inline-start" />
        {busy === "pdf" ? "Generando PDF…" : "Exportar PDF"}
      </Button>
      <Button
        variant="outline"
        disabled={busy !== null}
        onClick={() => void download("excel")}
      >
        <FileSpreadsheet data-icon="inline-start" />
        {busy === "excel" ? "Generando Excel…" : "Exportar Excel"}
      </Button>
    </div>
  );
}
