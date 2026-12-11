"use client";
import { useQuery } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import dynamic from "next/dynamic";
import { useState } from "react";
import { usePharmacy } from "@/components/pharmacy-provider";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { Skeleton } from "@/components/ui/skeleton";
import { productOptions, productOptionsQueryKey } from "../actions";
import formStyles from "./product-form.module.css";

const ProductForm = dynamic(
  () => import("./product-form").then((mod) => mod.ProductForm),
  { loading: () => <Skeleton style={{ height: 300 }} /> },
);

export function NewProductDialog({
  currentUserId,
  otros = false,
}: {
  currentUserId: number;
  otros?: boolean;
}) {
  const pharmacy = usePharmacy();
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const options = useQuery({
    queryKey: [...productOptionsQueryKey, currentUserId],
    queryFn: productOptions.bind(null, pharmacy),
    enabled: open,
  });
  return (
    <>
      <Button onClick={() => setOpen(true)}>
        Añadir productos
        <Plus size={16} />
      </Button>
      <Modal
        open={open}
        onOpenChange={(value) => {
          if (!saving) setOpen(value);
        }}
        title="Añadir producto"
        description={
          otros
            ? "Ingresa los datos del producto, su precio y su categoría."
            : "Ingresa el nombre y completa los datos disponibles de la presentación, el registro sanitario y la conservación."
        }
        className={otros ? undefined : formStyles.productModal}
      >
        {options.isPending ? (
          <Skeleton style={{ height: 300 }} />
        ) : options.isError ? (
          <div role="alert">
            <p>{options.error.message}</p>
            <Button variant="outline" onClick={() => void options.refetch()}>
              Reintentar
            </Button>
          </div>
        ) : (
          <ProductForm
            options={options.data}
            otros={otros}
            onSaved={() => setOpen(false)}
            onCancel={() => setOpen(false)}
            onSavingChange={setSaving}
          />
        )}
      </Modal>
    </>
  );
}
