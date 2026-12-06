"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { type ReactNode, useState } from "react";
import { toast } from "sonner";
import styles from "@/components/admin-table.module.css";
import { AyudaModulo } from "@/components/ayuda-modulo";
import { DeleteRecordDialog } from "@/components/delete-record-dialog";
import {
  type Action,
  InventarioActionDialog,
} from "@/components/inventario-action-dialog";
import { TableSkeleton } from "@/components/table-skeleton";
import { Button } from "@/components/ui/button";
import buttons from "@/components/ui/ui.module.css";
import { enviar } from "@/lib/client-api";
import type {
  SucursalAlmacen as Branch,
  ConfiguracionAlmacenDatos,
  UbicacionInventarioAlmacen as Ubicacion,
  UbicacionGeograficaAlmacen,
} from "@/lib/types/almacen";
import layout from "./configuracion-almacen.module.css";
import { descripcionAlmacen } from "./descripcion-almacen";

type Configuracion = ConfiguracionAlmacenDatos;

const encabezados = {
  geograficas: ["Ubicación geográfica", "Sucursales", "Estado", "Acciones"],
  sucursales: [
    "Sucursal",
    "Ubicación geográfica",
    "Ubicaciones",
    "Alertas",
    "Excepciones FEFO",
    "Reingreso",
    "Estado",
    "Acciones",
  ],
  ubicaciones: [
    "Bodega o vitrina",
    "Tipo",
    "Sucursal",
    "Estado",
    "Equipo de frío",
    "Acciones",
  ],
};

type Seccion = keyof typeof encabezados;

function Almacen({ children }: { children: ReactNode }) {
  return (
    <section className={styles.page}>
      <header>
        <h1 className={styles.title}>
          Sucursales y Ubicaciones
          <AyudaModulo modulo="sucursales-y-ubicaciones" />
        </h1>
        <p className={styles.note}>{descripcionAlmacen}</p>
      </header>
      {children}
    </section>
  );
}

function AlmacenSection({
  id,
  action,
  children,
}: {
  id: Seccion;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className={layout.section} id={id} aria-labelledby={`${id}-title`}>
      <header className={layout.sectionHeader}>
        <h2 id={`${id}-title`}>
          {id === "sucursales"
            ? "Sucursales"
            : id === "geograficas"
              ? "Ubicaciones geográficas"
              : "Ubicaciones de inventario"}
        </h2>
        {action}
      </header>
      {children}
    </section>
  );
}

export function ConfiguracionAlmacenLoading() {
  return (
    <Almacen>
      <AlmacenSection id="geograficas">
        <TableSkeleton headers={encabezados.geograficas} />
      </AlmacenSection>
      <AlmacenSection id="sucursales">
        <TableSkeleton headers={encabezados.sucursales} />
      </AlmacenSection>
      <AlmacenSection id="ubicaciones">
        <TableSkeleton headers={encabezados.ubicaciones} />
      </AlmacenSection>
    </Almacen>
  );
}

function TablaAlmacen({
  seccion,
  children,
}: {
  seccion: Seccion;
  children: ReactNode;
}) {
  return (
    <div className={styles.card}>
      {children ? (
        <div className={styles.configurationTable}>
          <table aria-labelledby={`${seccion}-title`}>
            <thead>
              <tr>
                {encabezados[seccion].map((columna) => (
                  <th key={columna} scope="col">
                    {columna}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>{children}</tbody>
          </table>
        </div>
      ) : (
        <p role="status">No hay {seccion} registradas.</p>
      )}
    </div>
  );
}

function sucursalAction(
  sucursal?: Branch,
  geograficas: UbicacionGeograficaAlmacen[] = [],
  administrador = false,
): Action {
  return {
    title: sucursal ? "Editar sucursal" : "Nueva sucursal",
    body: {
      accion: "SUCURSAL",
      ...(sucursal && { id: sucursal.id }),
      nombre: sucursal?.nombre ?? "",
      ...(administrador && {
        ubicacionGeograficaId: sucursal?.ubicacionGeograficaId ?? null,
      }),
      alertasDias: sucursal?.alertasDias.join(", ") ?? "7, 30",
      permiteExcepcion: sucursal?.permiteExcepcion ?? false,
      permiteReingreso: sucursal?.permiteReingreso ?? false,
      procedimiento: sucursal?.procedimiento ?? "",
    },
    fields: [
      { key: "nombre", label: "Nombre real de la sucursal" },
      ...(administrador
        ? [
            {
              key: "ubicacionGeograficaId",
              label: "Ubicación geográfica (ciudad o zona)",
              type: "number",
              optional: true,
              options: geograficas
                .filter(
                  (geo) =>
                    geo.activa || geo.id === sucursal?.ubicacionGeograficaId,
                )
                .map((geo) => ({
                  value: geo.id,
                  label: `${geo.nombre}${geo.activa ? "" : " · Inactiva"}`,
                })),
            },
          ]
        : []),
      {
        key: "alertasDias",
        label: "Umbrales de alerta en días, separados por comas",
      },
      {
        key: "procedimiento",
        label: "Referencia de procedimiento validado por director técnico",
        optional: true,
      },
      {
        key: "permiteExcepcion",
        label: "El procedimiento permite excepciones FEFO",
        type: "checkbox",
      },
      {
        key: "permiteReingreso",
        label: "El procedimiento permite reincorporar devoluciones revisadas",
        type: "checkbox",
      },
    ],
  };
}

function ubicacionAction(
  sucursales: Branch[],
  {
    ubicacion,
    sucursalId,
  }: { ubicacion?: Ubicacion; sucursalId?: number } = {},
): Action {
  return {
    title: ubicacion
      ? `Editar ubicación: ${ubicacion.nombre}`
      : "Nueva ubicación de inventario",
    body: {
      ...(ubicacion
        ? { accion: "EDITAR_UBICACION", ubicacionId: ubicacion.id }
        : { accion: "CREAR_UBICACION" }),
      nombre: ubicacion?.nombre ?? "",
      tipo: ubicacion?.tipo ?? "BODEGA",
      sucursalId: ubicacion ? (ubicacion.sucursalId ?? "") : (sucursalId ?? ""),
    },
    fields: [
      ...[
        { key: "nombre", label: "Nombre" },
        {
          key: "tipo",
          label: "Tipo",
          options: [
            { value: "BODEGA", label: "Bodega" },
            { value: "VITRINA", label: "Vitrina" },
          ],
        },
      ],
      {
        key: "sucursalId",
        label: "Sucursal",
        type: "number",
        options: sucursales
          .filter(
            (sucursal) =>
              sucursal.activa || sucursal.id === ubicacion?.sucursalId,
          )
          .filter(
            (sucursal) =>
              !ubicacion?.sucursalId || sucursal.id === ubicacion.sucursalId,
          )
          .map(({ id, nombre }) => ({
            value: id,
            label: nombre,
          })),
      },
    ],
  };
}

function geograficaAction(
  sucursales: Branch[],
  geografica?: UbicacionGeograficaAlmacen,
): Action {
  return {
    title: geografica
      ? "Editar ubicación geográfica"
      : "Nueva ubicación geográfica",
    body: {
      accion: "UBICACION_GEOGRAFICA",
      ...(geografica && { id: geografica.id }),
      nombre: geografica?.nombre ?? "",
      sucursalIds: geografica?.sucursalIds ?? [],
    },
    fields: [
      { key: "nombre", label: "Ciudad o zona (por ejemplo, Temuco)" },
      {
        key: "sucursalIds",
        label: "Sucursales de esta ubicación (selecciona varias)",
        type: "multiselect",
        options: sucursales.map((sucursal) => ({
          value: sucursal.id,
          label: `${sucursal.nombre}${sucursal.activa ? "" : " · Inactiva"}${sucursal.ubicacionGeograficaId && sucursal.ubicacionGeograficaId !== geografica?.id ? " · Asignada a otra ciudad o zona" : ""}`,
        })),
      },
    ],
  };
}

const destino = "/api/privada/fefo";

export function ConfiguracionAlmacen() {
  const client = useQueryClient();
  const [action, setAction] = useState<Action | null>(null);
  const [deleting, setDeleting] = useState<{
    id: number;
    nombre: string;
    tipo: "sucursal" | "ubicacion";
  } | null>(null);
  const query = useQuery<Configuracion>({
    queryKey: ["fefo-configuracion"],
    queryFn: async ({ signal }) => {
      const respuesta = await fetch(`${destino}?configuracion=1`, {
        signal,
        cache: "no-store",
      });
      if (!respuesta.ok)
        throw new Error("No se pudo cargar la configuración de Almacén.");
      return respuesta.json();
    },
  });
  const cambio = useMutation({
    mutationFn: async (values: Record<string, unknown>) => {
      const body = { ...values };
      if (typeof body.alertasDias === "string")
        body.alertasDias = body.alertasDias
          .split(",")
          .map((valor) => (valor.trim() === "" ? null : Number(valor)));
      const respuesta = await fetch(destino, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!respuesta.ok) {
        const error = await respuesta.json().catch(() => null);
        throw new Error(error?.error ?? "No se pudo guardar el cambio.");
      }
    },
    onSuccess: async () => {
      await client.invalidateQueries();
      setAction(null);
      toast.success("Configuración guardada.");
    },
  });

  if (query.isPending) return <ConfiguracionAlmacenLoading />;
  if (query.isError)
    return (
      <Almacen>
        <p role="alert">{query.error.message}</p>
        <div>
          <Button onClick={() => void query.refetch()}>Reintentar</Button>
        </div>
      </Almacen>
    );

  const {
    sucursales,
    ubicaciones,
    geograficas,
    puedeConfigurar,
    puedeEliminar,
  } = query.data;
  const sucursalesPorId = new Map(
    sucursales.map((item) => [item.id, item.nombre]),
  );
  const cantidadPorSucursal = new Map<number, number>();
  for (const { sucursalId } of ubicaciones)
    if (sucursalId !== null)
      cantidadPorSucursal.set(
        sucursalId,
        (cantidadPorSucursal.get(sucursalId) ?? 0) + 1,
      );

  function abrir(nuevaAccion: Action) {
    cambio.reset();
    setAction(nuevaAccion);
  }

  function estado(
    id: number,
    nombre: string,
    tipo: "sucursal" | "ubicacion" | "geografica",
    activa: boolean,
  ) {
    return (
      <Button
        variant="outline"
        aria-label={`${activa ? "Desactivar" : "Reactivar"} ${nombre}`}
        onClick={() =>
          abrir({
            title: `${activa ? "Desactivar" : "Reactivar"} ${nombre}`,
            body: { accion: "ESTADO_ALMACEN", tipo, id, activa: !activa },
            fields: [],
          })
        }
      >
        {activa ? "Desactivar" : "Reactivar"}
      </Button>
    );
  }

  return (
    <Almacen>
      <AlmacenSection
        id="geograficas"
        action={
          puedeConfigurar &&
          puedeEliminar && (
            <Button onClick={() => abrir(geograficaAction(sucursales))}>
              Nueva ubicación geográfica
            </Button>
          )
        }
      >
        <p className={styles.note}>
          Una ciudad o zona, como Temuco, puede agrupar varias sucursales.
          Selecciónalas al crear o editar la ubicación.
        </p>
        <TablaAlmacen seccion="geograficas">
          {geograficas.length
            ? geograficas.map((geo) => (
                <tr key={geo.id}>
                  <td>
                    <strong>{geo.nombre}</strong>
                  </td>
                  <td>
                    {geo.sucursalIds
                      .map((id) => sucursalesPorId.get(id))
                      .filter(Boolean)
                      .join(", ") || "Sin sucursales asignadas"}
                  </td>
                  <td>{geo.activa ? "Activa" : "Inactiva"}</td>
                  <td>
                    {puedeConfigurar && puedeEliminar && (
                      <div className={styles.inline}>
                        <Button
                          variant="outline"
                          aria-label={`Editar ${geo.nombre}`}
                          onClick={() =>
                            abrir(geograficaAction(sucursales, geo))
                          }
                        >
                          Editar
                        </Button>
                        {estado(geo.id, geo.nombre, "geografica", geo.activa)}
                      </div>
                    )}
                  </td>
                </tr>
              ))
            : null}
        </TablaAlmacen>
      </AlmacenSection>
      <AlmacenSection
        id="sucursales"
        action={
          puedeEliminar &&
          puedeConfigurar && (
            <Button
              onClick={() =>
                abrir(sucursalAction(undefined, geograficas, puedeEliminar))
              }
            >
              Nueva sucursal
            </Button>
          )
        }
      >
        <TablaAlmacen seccion="sucursales">
          {sucursales.length > 0
            ? sucursales.map((sucursal) => (
                <tr key={sucursal.id}>
                  <td>
                    <strong>{sucursal.nombre}</strong>
                  </td>
                  <td>
                    {geograficas.find(
                      (geo) => geo.id === sucursal.ubicacionGeograficaId,
                    )?.nombre ?? "Sin ubicación geográfica"}
                  </td>
                  <td>{cantidadPorSucursal.get(sucursal.id) ?? 0}</td>
                  <td>{sucursal.alertasDias.join(", ")} días</td>
                  <td>
                    {sucursal.permiteExcepcion
                      ? "Con permiso y motivo"
                      : "Deshabilitadas"}
                  </td>
                  <td>
                    {sucursal.permiteReingreso
                      ? "Tras revisión"
                      : "Deshabilitado"}
                  </td>
                  <td>{sucursal.activa ? "Activa" : "Inactiva"}</td>
                  <td>
                    <div className={styles.inline}>
                      {puedeConfigurar && (
                        <Button
                          variant="outline"
                          onClick={() =>
                            abrir(
                              sucursalAction(
                                sucursal,
                                geograficas,
                                puedeEliminar,
                              ),
                            )
                          }
                          aria-label={`Editar ${sucursal.nombre}`}
                        >
                          Editar
                        </Button>
                      )}
                      {puedeConfigurar &&
                        estado(
                          sucursal.id,
                          sucursal.nombre,
                          "sucursal",
                          sucursal.activa,
                        )}
                      {puedeConfigurar && (
                        <Button
                          variant="outline"
                          disabled={!sucursal.activa}
                          aria-label={`Añadir ubicación a ${sucursal.nombre}`}
                          onClick={() =>
                            abrir(
                              ubicacionAction(sucursales, {
                                sucursalId: sucursal.id,
                              }),
                            )
                          }
                        >
                          Añadir ubicación
                        </Button>
                      )}
                      {puedeEliminar && (
                        <Button
                          variant="outline"
                          onClick={() =>
                            setDeleting({
                              id: sucursal.id,
                              nombre: sucursal.nombre,
                              tipo: "sucursal",
                            })
                          }
                          aria-label={`Eliminar sucursal ${sucursal.nombre}`}
                        >
                          Eliminar
                        </Button>
                      )}
                    </div>
                  </td>
                </tr>
              ))
            : null}
        </TablaAlmacen>
      </AlmacenSection>
      <AlmacenSection
        id="ubicaciones"
        action={
          <div className={layout.sectionActions}>
            <Link
              href="/privada/cadena-de-frio"
              className={`${buttons.button} ${buttons.outline}`}
            >
              Configurar cadena de frío
            </Link>
            {puedeConfigurar && (
              <Button
                disabled={!sucursales.some((sucursal) => sucursal.activa)}
                onClick={() => abrir(ubicacionAction(sucursales))}
              >
                Nueva ubicación de inventario
              </Button>
            )}
          </div>
        }
      >
        <p className={styles.note}>
          Bodegas y vitrinas pertenecen a una sola sucursal y mantienen sus
          existencias separadas.
        </p>
        {puedeConfigurar && !sucursales.length && (
          <p className={styles.note}>
            Crea una sucursal para poder crear o asignar ubicaciones.
          </p>
        )}
        <TablaAlmacen seccion="ubicaciones">
          {ubicaciones.length > 0
            ? ubicaciones.map((ubicacion) => (
                <tr key={ubicacion.id}>
                  <td>
                    <strong>{ubicacion.nombre}</strong>
                  </td>
                  <td>
                    {ubicacion.tipo === "BODEGA"
                      ? "Bodega"
                      : ubicacion.tipo === "VITRINA"
                        ? "Vitrina"
                        : ubicacion.tipo}
                  </td>
                  <td>
                    {ubicacion.sucursalId
                      ? sucursalesPorId.get(ubicacion.sucursalId)
                      : "Sin sucursal asignada"}
                    {ubicacion.sucursalId &&
                    sucursales.find(
                      (sucursal) => sucursal.id === ubicacion.sucursalId,
                    )?.activa === false
                      ? " · Sucursal inactiva"
                      : ""}
                  </td>
                  <td>{ubicacion.activa ? "Activa" : "Inactiva"}</td>
                  <td>{ubicacion.equipoFrio?.nombre ?? "—"}</td>
                  <td>
                    <div className={styles.inline}>
                      {puedeConfigurar && (
                        <Button
                          variant="outline"
                          onClick={() =>
                            abrir(ubicacionAction(sucursales, { ubicacion }))
                          }
                        >
                          Editar
                        </Button>
                      )}
                      {puedeConfigurar &&
                        estado(
                          ubicacion.id,
                          ubicacion.nombre,
                          "ubicacion",
                          ubicacion.activa,
                        )}
                      {puedeEliminar && (
                        <Button
                          variant="outline"
                          onClick={() =>
                            setDeleting({
                              id: ubicacion.id,
                              nombre: ubicacion.nombre,
                              tipo: "ubicacion",
                            })
                          }
                          aria-label={`Eliminar ubicación ${ubicacion.nombre}`}
                        >
                          Eliminar
                        </Button>
                      )}
                    </div>
                  </td>
                </tr>
              ))
            : null}
        </TablaAlmacen>
      </AlmacenSection>
      {deleting && (
        <DeleteRecordDialog
          title={
            deleting.tipo === "sucursal"
              ? "Eliminar sucursal"
              : "Eliminar ubicación"
          }
          description={`¿Estás seguro de eliminar ${deleting.nombre}? Esta acción es permanente.`}
          onClose={() => setDeleting(null)}
          onDelete={async (password) => {
            await enviar(destino, "DELETE", {
              id: deleting.id,
              tipo: deleting.tipo,
              password,
            });
            await client.invalidateQueries();
          }}
        />
      )}
      {action && (
        <InventarioActionDialog
          action={action}
          onChange={(nueva) => {
            if (!cambio.isPending) setAction(nueva);
          }}
          onSubmit={(body) => cambio.mutate(body)}
          pending={cambio.isPending}
          error={cambio.error?.message}
          description={
            action.body.accion === "ESTADO_ALMACEN"
              ? action.body.activa
                ? "El registro volverá a estar disponible para nuevas operaciones."
                : "Se conserva el historial. Las sucursales y bodegas inactivas no se utilizan en nuevas recepciones ni ventas. Para desactivar una ciudad, desactiva o reasigna primero sus sucursales."
              : action.body.accion === "UBICACION_GEOGRAFICA"
                ? "Selecciona todas las sucursales de esta ciudad o zona. Las sucursales elegidas se asignarán a esta ubicación geográfica."
                : action.body.accion === "SUCURSAL"
                  ? "Configura las alertas y los permisos de operación de esta sucursal."
                  : "Edita el nombre y tipo de la bodega o vitrina. Sus existencias conservan la sucursal propietaria."
          }
        />
      )}
    </Almacen>
  );
}
