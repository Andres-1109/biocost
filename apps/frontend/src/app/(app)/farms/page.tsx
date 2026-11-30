"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Pencil, Plus } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/components/auth/auth-provider";
import { EmptyState } from "@/components/brand/empty-state";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { DataBoundary } from "@/components/ui/data-boundary";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { farmsApi } from "@/lib/companies/api";
import type { Farm } from "@/lib/companies/types";
import { getErrorMessage } from "@/lib/http-client";
import { FARMS_QUERY_KEY, FarmFormDialog } from "./farm-form-dialog";

export default function FarmsPage() {
  const { membership } = useAuth();
  const isAdmin = membership?.role === "ADMIN";
  const queryClient = useQueryClient();

  const [showInactive, setShowInactive] = useState(false);
  const [editing, setEditing] = useState<Farm | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [toDeactivate, setToDeactivate] = useState<Farm | null>(null);
  // Shown inside the confirmation dialog when the server refuses.
  const [blockedMessage, setBlockedMessage] = useState<string | null>(null);

  const farms = useQuery({
    queryKey: [...FARMS_QUERY_KEY, { showInactive }],
    queryFn: () => farmsApi.list(showInactive),
  });

  const deactivate = useMutation({
    mutationFn: (farm: Farm) => farmsApi.deactivate(farm.id),
    onSuccess: (farm) => {
      toast.success(`Finca «${farm.name}» desactivada`);
      void queryClient.invalidateQueries({ queryKey: FARMS_QUERY_KEY });
      closeDeactivate();
    },
    // Keep the dialog open and explain why, instead of a fleeting toast.
    onError: (e) => setBlockedMessage(getErrorMessage(e)),
  });

  function openCreate() {
    setEditing(null);
    setFormOpen(true);
  }

  function openEdit(farm: Farm) {
    setEditing(farm);
    setFormOpen(true);
  }

  function closeDeactivate() {
    setToDeactivate(null);
    setBlockedMessage(null);
  }

  const createButton = isAdmin ? (
    <Button onClick={openCreate}>
      <Plus data-icon="inline-start" />
      Nueva finca
    </Button>
  ) : null;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-primary">Fincas</h1>
          <p className="text-sm text-muted-foreground">
            Unidades de producción de {membership?.companyName}.
          </p>
        </div>
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-2">
            <Switch
              id="show-inactive"
              checked={showInactive}
              onCheckedChange={setShowInactive}
            />
            <Label htmlFor="show-inactive">Mostrar desactivadas</Label>
          </div>
          {createButton}
        </div>
      </div>

      <Card>
        <CardContent>
          <DataBoundary
            isLoading={farms.isLoading}
            error={farms.error}
            onRetry={() => void farms.refetch()}
          >
            {farms.data && farms.data.length === 0 ? (
              <EmptyState
                title="Aún no hay fincas"
                description={
                  isAdmin
                    ? "Crea tu primera finca para empezar a registrar ciclos de producción."
                    : "Un administrador debe crear la primera finca."
                }
                action={createButton}
              />
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Nombre</TableHead>
                    <TableHead>Ubicación</TableHead>
                    <TableHead>Estado</TableHead>
                    {isAdmin ? <TableHead /> : null}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {farms.data?.map((farm) => (
                    <TableRow
                      key={farm.id}
                      className={farm.isActive ? undefined : "opacity-60"}
                    >
                      <TableCell className="font-medium">{farm.name}</TableCell>
                      <TableCell>{farm.location}</TableCell>
                      <TableCell>
                        {farm.isActive ? (
                          <Badge variant="outline">Activa</Badge>
                        ) : (
                          <Badge variant="destructive">Desactivada</Badge>
                        )}
                      </TableCell>
                      {isAdmin ? (
                        <TableCell className="space-x-2 text-right">
                          {farm.isActive ? (
                            <>
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => openEdit(farm)}
                              >
                                <Pencil data-icon="inline-start" />
                                Editar
                              </Button>
                              <Button
                                variant="destructive"
                                size="sm"
                                onClick={() => setToDeactivate(farm)}
                              >
                                Desactivar
                              </Button>
                            </>
                          ) : null}
                        </TableCell>
                      ) : null}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </DataBoundary>
        </CardContent>
      </Card>

      <FarmFormDialog
        farm={editing}
        open={formOpen}
        onOpenChange={setFormOpen}
      />

      <AlertDialog
        open={toDeactivate !== null}
        onOpenChange={(open) => {
          if (!open) closeDeactivate();
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              ¿Desactivar «{toDeactivate?.name}»?
            </AlertDialogTitle>
            <AlertDialogDescription>
              La finca dejará de aparecer al crear ciclos. Su historial se
              conserva. Solo es posible si no tiene un ciclo activo.
            </AlertDialogDescription>
          </AlertDialogHeader>

          {blockedMessage ? (
            <Alert variant="destructive" role="alert">
              <AlertTitle>No se pudo desactivar</AlertTitle>
              <AlertDescription>{blockedMessage}</AlertDescription>
            </Alert>
          ) : null}

          <AlertDialogFooter>
            <AlertDialogCancel>
              {blockedMessage ? "Entendido" : "Cancelar"}
            </AlertDialogCancel>
            {blockedMessage ? null : (
              <Button
                variant="destructive"
                disabled={deactivate.isPending}
                onClick={() => toDeactivate && deactivate.mutate(toDeactivate)}
              >
                {deactivate.isPending ? "Desactivando…" : "Desactivar"}
              </Button>
            )}
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
