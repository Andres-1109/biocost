"use client";

import { Download } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { promptInstall, useInstallState } from "@/lib/offline/install";

/** HU-27: "install the app" from the header when the browser allows it. */
export function InstallButton() {
  const install = useInstallState();
  if (install.kind === "installed" || install.kind === "unavailable") {
    return null;
  }

  return (
    <Button
      variant="outline"
      size="sm"
      onClick={() => {
        if (install.kind === "ios") {
          toast.info("Instala Biocost en tu iPhone o iPad", {
            description:
              "En Safari toca Compartir y luego «Agregar a pantalla de inicio».",
            duration: 10_000,
          });
          return;
        }
        void promptInstall().then((accepted) => {
          if (accepted) toast.success("Biocost quedó instalada");
        });
      }}
    >
      <Download data-icon="inline-start" />
      Instalar app
    </Button>
  );
}
