"use client";

import { useId, useState } from "react";
import { type Control, useController } from "react-hook-form";
import styles from "@/components/admin-table.module.css";
import type {
  ChileField,
  ProductProfile,
  productTextFields,
} from "@/lib/types/productos";
import formStyles from "./product-form.module.css";

type TextFieldName =
  | (typeof productTextFields)[number]["name"]
  | `fichaChile.${ChileField}`;

export type ProductTextOptions = {
  choices?: readonly string[];
  description?: string;
  fullWidth?: boolean;
  multiline?: boolean;
  placeholder?: string;
};

const otherValue = "__otro__";

export function ProductTextControl({
  control,
  disabled,
  name,
  label,
  maxLength,
  choices,
  description,
  fullWidth,
  multiline,
  placeholder,
}: ProductTextOptions & {
  control: Control<ProductProfile>;
  disabled: boolean;
  name: TextFieldName;
  label: string;
  maxLength: number;
}) {
  const id = useId();
  const { field, fieldState } = useController({ control, name });
  const value = field.value ?? "";
  const required = name === "nombre";
  const [enterOther, setEnterOther] = useState(false);
  const custom =
    !!choices && (enterOther || (value !== "" && !choices.includes(value)));
  const describedBy = [
    description && `${id}-hint`,
    fieldState.error && `${id}-error`,
  ]
    .filter(Boolean)
    .join(" ");
  const common = {
    disabled,
    "aria-invalid": fieldState.invalid,
    "aria-describedby": describedBy || undefined,
  };
  const input = {
    ...field,
    ...common,
    id: custom ? `${id}-otro` : id,
    value,
    placeholder,
    maxLength,
    required,
  };

  return (
    <div
      className={
        fullWidth ? `${styles.field} ${formStyles.fullWidth}` : styles.field
      }
    >
      <label htmlFor={id}>{label}</label>
      {choices && (
        <select
          {...common}
          id={id}
          ref={custom ? undefined : field.ref}
          onBlur={field.onBlur}
          value={custom ? otherValue : value}
          onChange={(event) => {
            const selected = event.target.value;
            setEnterOther(selected === otherValue);
            if (selected !== otherValue || !custom)
              field.onChange(selected === otherValue ? "" : selected);
          }}
        >
          <option value="">Sin informar</option>
          {choices.map((choice) => (
            <option key={choice} value={choice}>
              {choice}
            </option>
          ))}
          <option value={otherValue}>Otro (especificar)</option>
        </select>
      )}
      {custom && (
        <label className={formStyles.customLabel} htmlFor={input.id}>
          Especifica {label.toLocaleLowerCase("es-CL")}
        </label>
      )}
      {(!choices || custom) &&
        (multiline ? <textarea {...input} rows={3} /> : <input {...input} />)}
      {description && <small id={`${id}-hint`}>{description}</small>}
      {fieldState.error && (
        <span id={`${id}-error`} className={styles.error}>
          {fieldState.error.message}
        </span>
      )}
    </div>
  );
}
