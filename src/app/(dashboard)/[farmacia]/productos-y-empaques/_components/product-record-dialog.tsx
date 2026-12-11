"use client";
import { useQuery } from "@tanstack/react-query";
import dynamic from "next/dynamic";
import { useState } from "react";
import { usePharmacy } from "@/components/pharmacy-provider";
import { RecordDetails } from "@/components/record-details";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { Skeleton } from "@/components/ui/skeleton";
import {
  chileFields,
  productTextFields,
  saleConditions,
} from "@/lib/types/productos";
import {
  getProduct,
  productOptions,
  productOptionsQueryKey,
  productsQueryKey,
} from "../actions";
import formStyles from "./product-form.module.css";

const ProductForm = dynamic(
  () => import("./product-form").then((mod) => mod.ProductForm),
  { loading: () => <Skeleton style={{ height: 300 }} /> },
);

export function ProductRecordDialog({
  id,
  editing,
  currentUserId,
  onClose,
}: {
  id: number;
  editing: boolean;
  currentUserId: number;
  onClose: () => void;
}) {
  const pharmacy = usePharmacy();
  const [saving, setSaving] = useState(false);
  const query = useQuery({
    queryKey: [...productsQueryKey, "detail", currentUserId, id],
    queryFn: () => getProduct(pharmacy, id),
  });
  const options = useQuery({
    queryKey: [...productOptionsQueryKey, currentUserId],
    queryFn: productOptions.bind(null, pharmacy),
  });
  const profile = query.data?.profile;
  return (
    <Modal
      open
      onOpenChange={(open) => {
        if (!open && !saving) onClose();
      }}
      title={editing ? "Editar producto" : "Detalle del producto"}
      className={
        editing && !query.data?.otros ? formStyles.productModal : undefined
      }
      description={
        editing
          ? "Actualiza los datos del producto y su ficha."
          : "Datos registrados del producto."
      }
    >
      {query.isPending || options.isPending ? (
        <Skeleton style={{ height: 300 }} />
      ) : query.isError || options.isError ? (
        <div role="alert">
          <p>{query.error?.message ?? options.error?.message}</p>
          <Button
            onClick={() => {
              if (query.isError) void query.refetch();
              if (options.isError) void options.refetch();
            }}
          >
            Reintentar
          </Button>
        </div>
      ) : (
        profile &&
        (editing ? (
          <ProductForm
            product={query.data}
            otros={query.data.otros}
            options={options.data}
            onSaved={onClose}
            onCancel={onClose}
            onSavingChange={setSaving}
          />
        ) : (
          <>
            <RecordDetails
              fields={{
                ID: id,
                ...Object.fromEntries(
                  productTextFields.map((field) => [
                    field.label,
                    profile[field.name] || "—",
                  ]),
                ),
                Categoría:
                  options.data.categorias.find(
                    (category) => category.id === profile.categoriaId,
                  )?.nombre ?? "Sin categoría",
                "Condición de venta": saleConditions.find(
                  (condition) => condition.value === profile.condicionVenta,
                )?.label,
                "Precio de venta (CLP)": profile.precioVenta || "Pendiente",
                "Stock mínimo": profile.stockMinimo,
                Estado: profile.activo ? "Activo" : "Inactivo",
                ...Object.fromEntries(
                  chileFields.map((field) => [
                    field.label,
                    profile.fichaChile[field.name] || "—",
                  ]),
                ),
                Creado: new Date(query.data.creadoEn).toLocaleString("es-CL", {
                  timeZone: "America/Santiago",
                }),
                Actualizado: new Date(query.data.actualizadoEn).toLocaleString(
                  "es-CL",
                  { timeZone: "America/Santiago" },
                ),
              }}
            />
            <Button variant="outline" onClick={onClose}>
              Cerrar
            </Button>
          </>
        ))
      )}
    </Modal>
  );
}
