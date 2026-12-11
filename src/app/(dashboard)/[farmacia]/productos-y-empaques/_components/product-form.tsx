"use client";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { LoaderCircle } from "lucide-react";
import { useRouter } from "next/navigation";
import { useId, useRef } from "react";
import { useForm, useWatch } from "react-hook-form";
import { toast } from "sonner";
import styles from "@/components/admin-table.module.css";
import { usePharmacy } from "@/components/pharmacy-provider";
import { Button } from "@/components/ui/button";
import {
  type ChileField,
  chileFields,
  emptyChileFields,
  type ProductOptions,
  type ProductProfile,
  productProfileSchema,
  productTextFields,
  saleConditions,
} from "@/lib/types/productos";
import {
  stockOptionsQueryKey,
  stockQueryKey,
} from "../../stocks-y-lotes/actions";
import {
  productOptionsQueryKey,
  productsQueryKey,
  saveProduct,
} from "../actions";
import formStyles from "./product-form.module.css";
import {
  administrationRoutes,
  ispRegistrationStates,
  pharmaceuticalForms,
  storageTypes,
} from "./product-form-options";
import {
  ProductTextControl,
  type ProductTextOptions,
} from "./product-text-control";

export function ProductForm({
  options,
  onSaved,
  onCancel,
  onSavingChange,
  product,
  otros = false,
}: {
  options: ProductOptions;
  onSaved: () => void;
  onCancel: () => void;
  onSavingChange: (saving: boolean) => void;
  product?: { id: number; profile: ProductProfile };
  otros?: boolean;
}) {
  const pharmacy = usePharmacy();
  const id = useId();
  const referenceDetails = useRef<HTMLDetailsElement>(null);
  const client = useQueryClient();
  const router = useRouter();
  const form = useForm<ProductProfile>({
    resolver: zodResolver(productProfileSchema),
    mode: "onBlur",
    defaultValues: product?.profile ?? {
      nombre: "",
      codigoBarra: "",
      codigoCatalogo: "",
      codigoAtc: "",
      fuenteCatalogo: "",
      principioActivo: "",
      concentracion: "",
      formaFarmaceutica: "",
      precioVenta: "",
      condicionVenta: otros ? "VENTA_DIRECTA" : "SIN_CLASIFICAR",
      stockMinimo: 0,
      activo: true,
      categoriaId: 0,
      categoriaNombre: "",
      categoriaDescripcion: "",
      fichaChile: { ...emptyChileFields },
    },
  });
  const categoryId = useWatch({ control: form.control, name: "categoriaId" });
  const mutation = useMutation({
    mutationFn: (values: ProductProfile) =>
      saveProduct(
        pharmacy,
        {
          ...values,
          ...(product ? { id: product.id } : {}),
        },
        otros,
      ),
    onMutate: () => onSavingChange(true),
    onSuccess: async () => {
      await Promise.all(
        [
          productsQueryKey,
          productOptionsQueryKey,
          stockQueryKey,
          stockOptionsQueryKey,
        ].map((queryKey) => client.invalidateQueries({ queryKey })),
      );
      toast.success(product ? "Producto actualizado." : "Producto añadido.");
      onSaved();
      router.refresh();
    },
    onError: (error) => {
      form.setError("root", { message: error.message });
      toast.error(error.message);
    },
    onSettled: () => onSavingChange(false),
  });
  const field = (name: keyof ProductProfile) => ({
    id: `${id}-${name}`,
    disabled: mutation.isPending,
    "aria-invalid": !!form.formState.errors[name],
    "aria-describedby": form.formState.errors[name]
      ? `${id}-${name}-error`
      : undefined,
  });
  const error = (name: Exclude<keyof ProductProfile, "fichaChile">) =>
    form.formState.errors[name] ? (
      <span id={`${id}-${name}-error`} className={styles.error}>
        {form.formState.errors[name]?.message}
      </span>
    ) : null;
  const productText = (
    name: (typeof productTextFields)[number]["name"],
    textOptions?: ProductTextOptions,
  ) => {
    const item = productTextFields.find((item) => item.name === name);
    if (!item) return null;
    return (
      <ProductTextControl
        control={form.control}
        disabled={mutation.isPending}
        name={name}
        label={item.label}
        maxLength={item.max}
        {...textOptions}
      />
    );
  };
  const fichaText = (name: ChileField, textOptions?: ProductTextOptions) => (
    <ProductTextControl
      control={form.control}
      disabled={mutation.isPending}
      name={`fichaChile.${name}`}
      label={chileFields.find((field) => field.name === name)?.label ?? name}
      maxLength={2000}
      {...textOptions}
    />
  );
  return (
    <form
      className={styles.form}
      noValidate
      onSubmit={(event) =>
        void form.handleSubmit(
          (values) => mutation.mutate(values),
          (errors) => {
            if (
              referenceDetails.current &&
              (errors.codigoCatalogo ||
                errors.codigoAtc ||
                errors.fuenteCatalogo ||
                errors.fichaChile?.grupoGeneral ||
                errors.fichaChile?.subgrupoFarmacologico ||
                errors.fichaChile?.mecanismoResumido ||
                errors.fichaChile?.atcArchivo ||
                errors.fichaChile?.condicionVentaIsp ||
                errors.fichaChile?.concentracionEjemplo ||
                errors.fichaChile?.formaFarmaceuticaEjemplo ||
                errors.fichaChile?.observaciones)
            )
              referenceDetails.current.open = true;
          },
        )(event)
      }
      aria-busy={mutation.isPending}
    >
      <fieldset className={formStyles.section}>
        <legend>Identificación y presentación</legend>
        <div className={styles.fields}>
          {productText("nombre", { fullWidth: !otros })}
          {otros ? (
            productText("codigoBarra")
          ) : (
            <>
              {productText("principioActivo", {
                description:
                  "Usa la denominación común internacional (DCI). Incluye todos los principios activos si el producto es una combinación.",
              })}
              {productText("concentracion", { placeholder: "Ej. 250 mg/5 mL" })}
              {productText("formaFarmaceutica", {
                choices: pharmaceuticalForms,
              })}
              {fichaText("viaAdministracion", {
                choices: administrationRoutes,
              })}
              {fichaText("presentacionEnvase", {
                fullWidth: true,
                placeholder: "Ej. Caja con 30 comprimidos en blíster",
                description:
                  "Indica el tipo de envase y su contenido según la presentación.",
              })}
            </>
          )}
        </div>
      </fieldset>
      {!otros && (
        <>
          <fieldset className={formStyles.section}>
            <legend>Registro sanitario y dispensación</legend>
            <p className={formStyles.sectionHint}>
              Transcribe los datos aprobados para esta presentación.{" "}
              <a
                href="https://registrosanitario.ispch.gob.cl/"
                target="_blank"
                rel="noreferrer"
              >
                Consultar el registro sanitario del ISP
              </a>
            </p>
            <div className={styles.fields}>
              {fichaText("productoIspEjemplo", { fullWidth: true })}
              {fichaText("nombreFantasia")}
              {fichaText("laboratorioTitular")}
              {fichaText("registroIsp")}
              {fichaText("estadoIsp", { choices: ispRegistrationStates })}
              <label className={styles.field} htmlFor={`${id}-condicionVenta`}>
                Condición de venta
                <select
                  {...field("condicionVenta")}
                  {...form.register("condicionVenta")}
                  aria-describedby={`${id}-condicionVenta-hint`}
                >
                  {saleConditions.map((condition) => (
                    <option key={condition.value} value={condition.value}>
                      {condition.label}
                    </option>
                  ))}
                </select>
                <small id={`${id}-condicionVenta-hint`}>
                  Selecciona la condición aprobada. La farmacia usa este dato
                  para determinar si se exige receta.
                </small>
                {error("condicionVenta")}
              </label>
              {fichaText("fuenteIsp", {
                description:
                  "Pega el enlace a la ficha del producto o indica la referencia consultada.",
              })}
            </div>
          </fieldset>
          <fieldset className={formStyles.section}>
            <legend>Conservación</legend>
            <div className={styles.fields}>
              {fichaText("tipoAlmacenamiento", { choices: storageTypes })}
              {fichaText("condicionAlmacenamiento", {
                fullWidth: true,
                multiline: true,
                description:
                  "Copia las instrucciones del rótulo, incluido el rango de temperatura o la protección de la luz cuando corresponda. Los límites operativos se configuran en Cadena de frío.",
              })}
            </div>
          </fieldset>
        </>
      )}
      <fieldset className={formStyles.section}>
        <legend>Inventario y precio</legend>
        <div className={styles.fields}>
          {!otros && productText("codigoBarra")}
          {otros && productText("codigoCatalogo")}
          <label className={styles.field} htmlFor={`${id}-categoriaId`}>
            Categoría
            <select
              {...field("categoriaId")}
              {...form.register("categoriaId", { valueAsNumber: true })}
            >
              <option value={0}>Sin categoría</option>
              {options.categorias.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.nombre}
                </option>
              ))}
              <option value={-1}>Nueva categoría</option>
            </select>
            {error("categoriaId")}
          </label>
          {categoryId === -1 && (
            <>
              <label className={styles.field} htmlFor={`${id}-categoriaNombre`}>
                Nombre de la categoría
                <input
                  {...field("categoriaNombre")}
                  {...form.register("categoriaNombre")}
                  maxLength={100}
                />
                {error("categoriaNombre")}
              </label>
              <label
                className={styles.field}
                htmlFor={`${id}-categoriaDescripcion`}
              >
                Descripción de la categoría (opcional)
                <input
                  {...field("categoriaDescripcion")}
                  {...form.register("categoriaDescripcion")}
                  maxLength={500}
                />
                {error("categoriaDescripcion")}
              </label>
            </>
          )}
          <label className={styles.field} htmlFor={`${id}-precioVenta`}>
            Precio de venta en CLP (opcional)
            <input
              {...field("precioVenta")}
              inputMode="decimal"
              placeholder="Ej. 2500"
              {...form.register("precioVenta")}
            />
            <small>Deja vacío si el precio está pendiente.</small>
            {error("precioVenta")}
          </label>
          <label className={styles.field} htmlFor={`${id}-stockMinimo`}>
            Stock mínimo
            <input
              {...field("stockMinimo")}
              type="number"
              min={0}
              max={2147483647}
              step={1}
              {...form.register("stockMinimo", { valueAsNumber: true })}
            />
            {error("stockMinimo")}
          </label>
          <label className={`${styles.inline} ${formStyles.fullWidth}`}>
            <input
              type="checkbox"
              {...form.register("activo")}
              disabled={mutation.isPending}
            />
            Producto activo
          </label>
        </div>
      </fieldset>
      {!otros && (
        <details className={formStyles.details} ref={referenceDetails}>
          <summary>Clasificación y datos de referencia (opcional)</summary>
          <div className={styles.fields}>
            {productText("codigoCatalogo")}
            {productText("fuenteCatalogo")}
            {productText("codigoAtc")}
            {fichaText("grupoGeneral")}
            {fichaText("subgrupoFarmacologico")}
            {fichaText("atcArchivo")}
            {fichaText("concentracionEjemplo")}
            {fichaText("formaFarmaceuticaEjemplo", {
              choices: pharmaceuticalForms,
            })}
            {fichaText("condicionVentaIsp", {
              description:
                "Texto de la ficha de referencia, incluidas indicaciones adicionales si aparecen en el ISP.",
              fullWidth: true,
            })}
            {fichaText("mecanismoResumido", {
              fullWidth: true,
              multiline: true,
            })}
            {fichaText("observaciones", { fullWidth: true, multiline: true })}
          </div>
        </details>
      )}
      {form.formState.errors.fichaChile && (
        <p role="alert" className={styles.error}>
          Revisa los campos de la ficha del medicamento en Chile.
        </p>
      )}
      {form.formState.errors.root && (
        <p role="alert" className={styles.error}>
          {form.formState.errors.root.message}
        </p>
      )}
      <div className={styles.footer}>
        <Button
          variant="outline"
          onClick={onCancel}
          disabled={mutation.isPending}
        >
          Cancelar
        </Button>
        <Button type="submit" disabled={mutation.isPending}>
          {mutation.isPending && <LoaderCircle size={16} />}
          {mutation.isPending
            ? "Guardando…"
            : product
              ? "Guardar cambios"
              : "Añadir producto"}
        </Button>
      </div>
    </form>
  );
}
