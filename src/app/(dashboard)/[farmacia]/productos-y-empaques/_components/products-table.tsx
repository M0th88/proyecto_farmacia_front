"use client";
import { useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { Barcode } from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import styles from "@/components/admin-table.module.css";
import { AyudaModulo } from "@/components/ayuda-modulo";
import { DataTable } from "@/components/data-table";
import { DeleteRecordDialog } from "@/components/delete-record-dialog";
import { usePharmacy } from "@/components/pharmacy-provider";
import { RecordActions } from "@/components/record-actions";
import {
  type ProductMetrics as Metrics,
  type ProductRow,
  saleConditions,
} from "@/lib/types/productos";
import {
  stockOptionsQueryKey,
  stockQueryKey,
} from "../../stocks-y-lotes/actions";
import {
  listProducts,
  type ProductPage,
  productsQueryKey,
  removeProduct,
} from "../actions";
import { NewProductDialog } from "./new-product-dialog";
import { ProductMetrics } from "./product-metrics";

const ProductRecordDialog = dynamic(
  () =>
    import("./product-record-dialog").then((mod) => mod.ProductRecordDialog),
  { loading: () => <p role="status">Abriendo ficha...</p> },
);

export const productHeaders = [
  "Estado",
  "ID",
  "Producto",
  "Código de barras",
  "Código de catálogo",
  "Categoría",
  "Principio activo",
  "Concentración",
  "Forma farmacéutica",
  "Condición de venta",
  "Precio venta",
  "Código ATC",
  "Fuente del catálogo",
] as const;
const columns: ColumnDef<ProductRow>[] = [
  {
    accessorKey: "activo",
    header: "Estado",
    size: 110,
    cell: ({ getValue }) => (
      <span className={styles.badge}>
        {getValue<boolean>() ? "Activo" : "Inactivo"}
      </span>
    ),
  },
  { accessorKey: "id", header: "ID", size: 70 },
  { accessorKey: "nombre", header: "Producto", size: 300 },
  ...(
    [
      ["codigoBarra", "Código de barras", 160],
      ["codigoCatalogo", "Código de catálogo", 170],
      ["categoria", "Categoría", 180],
      ["principioActivo", "Principio activo", 220],
      ["concentracion", "Concentración", 170],
      ["formaFarmaceutica", "Forma farmacéutica", 190],
    ] as const
  ).map(([accessorKey, header, size]) => ({
    accessorKey,
    header,
    size,
    cell: ({ getValue }: { getValue: () => unknown }) =>
      String(getValue() || "—"),
  })),
  {
    accessorKey: "condicionVenta",
    header: "Condición de venta",
    size: 190,
    cell: ({ getValue }) => (
      <span className={styles.badge}>
        {saleConditions.find(
          (condition) => condition.value === getValue<string>(),
        )?.label ?? getValue<string>()}
      </span>
    ),
  },
  {
    accessorKey: "precioVenta",
    header: "Precio venta",
    size: 140,
    cell: ({ getValue }) => {
      const price = getValue<number | null>();
      return price === null
        ? "Pendiente"
        : new Intl.NumberFormat("es-CL", {
            style: "currency",
            currency: "CLP",
            maximumFractionDigits: 0,
          }).format(price);
    },
  },
  {
    accessorKey: "codigoAtc",
    header: "Código ATC",
    size: 130,
    cell: ({ getValue }) => getValue<string>() || "—",
  },
  {
    accessorKey: "fuenteCatalogo",
    header: "Fuente del catálogo",
    size: 240,
    cell: ({ getValue }) => getValue<string>() || "—",
  },
];
const otrosColumns: ColumnDef<ProductRow>[] = [
  ...columns.filter((column) =>
    [
      "activo",
      "nombre",
      "codigoBarra",
      "codigoCatalogo",
      "categoria",
      "precioVenta",
    ].some((key) => "accessorKey" in column && column.accessorKey === key),
  ),
  { accessorKey: "stock", header: "Stock físico", size: 125 },
];

export function ProductsTable({
  currentUserId,
  initialMetrics,
  isAdmin,
  otros = false,
  canManageProducts,
}: {
  currentUserId: number;
  initialMetrics: Metrics;
  isAdmin: boolean;
  otros?: boolean;
  canManageProducts: boolean;
}) {
  const pharmacy = usePharmacy();
  const [selected, setSelected] = useState<{
    id: number;
    editing: boolean;
  } | null>(null);
  const [deleted, setDeleted] = useState<ProductRow | null>(null);
  const client = useQueryClient();
  const router = useRouter();
  const actionColumns: ColumnDef<ProductRow>[] = [
    ...(otros ? otrosColumns : columns),
  ];
  if (canManageProducts) {
    actionColumns.push({
      id: "acciones",
      header: "Acciones",
      enableSorting: false,
      size: 100,
      cell: ({ row }) => (
        <RecordActions
          name={row.original.nombre}
          canDelete={isAdmin}
          onView={() => setSelected({ id: row.original.id, editing: false })}
          onEdit={() => setSelected({ id: row.original.id, editing: true })}
          onDelete={() => setDeleted(row.original)}
          onLabel={() =>
            router.push(
              `/${pharmacy}/generador-de-etiquetas?producto=${row.original.id}`,
            )
          }
        />
      ),
    });
  }
  return (
    <section className={styles.page}>
      <h1 className={styles.title}>
        {otros ? "Otros Productos" : "Productos y Empaques"}
        <AyudaModulo
          modulo={otros ? "otros-productos" : "productos-y-empaques"}
        />
      </h1>
      <DataTable<ProductRow>
        columns={actionColumns}
        queryKey={
          otros
            ? [...productsQueryKey, "otros", pharmacy, currentUserId]
            : [...productsQueryKey, currentUserId]
        }
        queryFn={(options) => listProducts(pharmacy, options, otros)}
        entityLabel="productos"
        placeholder={
          otros
            ? "Filtrar por nombre, código o categoría"
            : "Filtrar por nombre, código, categoría o principio activo"
        }
        emptyTitle="No hay productos registrados. Añade un producto para comenzar."
        createButton={
          canManageProducts && (
            <>
              <Link
                className={styles.actionLink}
                href={`/${pharmacy}/generador-de-etiquetas`}
              >
                <Barcode size={18} aria-hidden="true" />
                Generador de etiquetas
              </Link>
              <NewProductDialog currentUserId={currentUserId} otros={otros} />
            </>
          )
        }
        getRowId={(product) => String(product.id)}
        renderSummary={(page) => (
          <ProductMetrics
            metrics={
              (page as ProductPage | undefined)?.metrics ?? initialMetrics
            }
          />
        )}
      />
      {selected && (
        <ProductRecordDialog
          key={`${selected.id}-${selected.editing}`}
          id={selected.id}
          editing={selected.editing}
          currentUserId={currentUserId}
          onClose={() => setSelected(null)}
        />
      )}
      {deleted && (
        <DeleteRecordDialog
          title="Eliminar producto"
          description={`¿Estás seguro de eliminar ${deleted.nombre}? Solo se pueden eliminar productos sin lotes ni ventas. Esta acción es permanente.`}
          onClose={() => setDeleted(null)}
          onDelete={async (password) => {
            await removeProduct(pharmacy, deleted.id, password);
            await Promise.all(
              [productsQueryKey, stockQueryKey, stockOptionsQueryKey].map(
                (queryKey) => client.invalidateQueries({ queryKey }),
              ),
            );
            router.refresh();
          }}
        />
      )}
    </section>
  );
}
