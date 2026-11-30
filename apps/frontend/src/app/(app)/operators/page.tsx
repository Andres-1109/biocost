"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useAuth } from "@/components/auth/auth-provider";
import { ROLE_LABEL } from "@/components/auth/membership-list";
import { RequireAdmin } from "@/components/auth/route-guards";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { DataBoundary } from "@/components/ui/data-boundary";
import { Switch } from "@/components/ui/switch";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { membershipsApi } from "@/lib/auth/auth-api";
import type { MemberView } from "@/lib/auth/types";
import { getErrorMessage } from "@/lib/http-client";
import { CreateOperatorForm, MEMBERS_QUERY_KEY } from "./create-operator-form";

function useMemberMutation<T>(
  fn: (vars: T) => Promise<unknown>,
  success: string,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () => {
      toast.success(success);
      void queryClient.invalidateQueries({ queryKey: MEMBERS_QUERY_KEY });
    },
    onError: (e) => toast.error(getErrorMessage(e)),
  });
}

function MemberRow({
  member,
  isSelf,
}: {
  member: MemberView;
  isSelf: boolean;
}) {
  const toggle = useMemberMutation(
    (value: boolean) => membershipsApi.setDashboardAccess(member.id, value),
    "Acceso al dashboard actualizado",
  );
  const deactivate = useMemberMutation(
    () => membershipsApi.deactivate(member.id),
    `${member.name} ya no tiene acceso a la empresa`,
  );
  const isOperator = member.role === "OPERADOR";

  return (
    <TableRow className={member.isActive ? undefined : "opacity-60"}>
      <TableCell>
        <span className="block font-medium">
          {member.name}
          {isSelf ? " (tú)" : ""}
        </span>
        <span className="block text-xs text-muted-foreground">
          {member.email}
        </span>
      </TableCell>
      <TableCell>
        <Badge variant={isOperator ? "secondary" : "default"}>
          {ROLE_LABEL[member.role]}
        </Badge>
      </TableCell>
      <TableCell>
        {member.isActive ? (
          <Badge variant="outline">Activo</Badge>
        ) : (
          <Badge variant="destructive">Desactivado</Badge>
        )}
      </TableCell>
      <TableCell>
        <Switch
          aria-label={`Acceso al dashboard de ${member.name}`}
          checked={member.puedeVerDashboard}
          disabled={!isOperator || !member.isActive || toggle.isPending}
          onCheckedChange={(checked) => toggle.mutate(checked)}
        />
      </TableCell>
      <TableCell className="text-right">
        {member.isActive && !isSelf ? (
          <AlertDialog>
            <AlertDialogTrigger
              render={<Button variant="destructive" size="sm" />}
            >
              Desactivar
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>
                  ¿Desactivar a {member.name}?
                </AlertDialogTitle>
                <AlertDialogDescription>
                  Perderá el acceso a esta empresa y se cerrarán sus sesiones.
                  Sus registros históricos se conservan con su nombre.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancelar</AlertDialogCancel>
                <AlertDialogAction
                  variant="destructive"
                  onClick={() => deactivate.mutate(undefined)}
                >
                  Desactivar
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        ) : null}
      </TableCell>
    </TableRow>
  );
}

export default function OperatorsPage() {
  const { membership } = useAuth();
  const members = useQuery({
    queryKey: MEMBERS_QUERY_KEY,
    queryFn: membershipsApi.list,
  });

  return (
    <RequireAdmin>
      <div className="space-y-6">
        <div>
          <h1 className="text-xl font-semibold text-primary">Operadores</h1>
          <p className="text-sm text-muted-foreground">
            Personas con acceso a {membership?.companyName}.
          </p>
        </div>

        <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
          <Card>
            <CardContent>
              <DataBoundary
                isLoading={members.isLoading}
                error={members.error}
                onRetry={() => void members.refetch()}
              >
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Persona</TableHead>
                      <TableHead>Rol</TableHead>
                      <TableHead>Estado</TableHead>
                      <TableHead>Ve dashboard</TableHead>
                      <TableHead />
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {members.data?.map((member) => (
                      <MemberRow
                        key={member.id}
                        member={member}
                        isSelf={member.id === membership?.membershipId}
                      />
                    ))}
                  </TableBody>
                </Table>
              </DataBoundary>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Agregar operador</CardTitle>
              <CardDescription>
                Los operadores registran transacciones; no pueden editarlas ni
                eliminarlas.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <CreateOperatorForm />
            </CardContent>
          </Card>
        </div>
      </div>
    </RequireAdmin>
  );
}
