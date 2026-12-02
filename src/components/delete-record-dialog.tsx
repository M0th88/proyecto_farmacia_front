"use client";
import * as AlertDialog from "@radix-ui/react-alert-dialog";
import { type FormEvent, useId, useState } from "react";
import { toast } from "sonner";
import styles from "./admin-table.module.css";
import { Button } from "./ui/button";
import ui from "./ui/ui.module.css";

export function DeleteRecordDialog({
  title,
  description,
  onDelete,
  onClose,
}: {
  title: string;
  description: string;
  onDelete: (password: string) => Promise<void>;
  onClose: () => void;
}) {
  const passwordId = useId();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const form = event.currentTarget;
    const password = new FormData(form).get("password");
    if (typeof password !== "string" || !password) return;
    form.reset();
    setError("");
    setPending(true);
    try {
      await onDelete(password);
      toast.success("Registro eliminado.");
      onClose();
    } catch (error) {
      setError(
        error instanceof Error
          ? error.message
          : "No se pudo eliminar el registro.",
      );
    } finally {
      setPending(false);
    }
  }

  return (
    <AlertDialog.Root
      open
      onOpenChange={(value) => {
        if (!value && !pending) onClose();
      }}
    >
      <AlertDialog.Portal>
        <AlertDialog.Overlay className={ui.overlay} />
        <AlertDialog.Content className={ui.modal}>
          <AlertDialog.Title className={ui.modalTitle}>
            {title}
          </AlertDialog.Title>
          <AlertDialog.Description className={ui.description}>
            {description}
          </AlertDialog.Description>
          <form
            className={styles.deleteForm}
            onSubmit={(event) => void submit(event)}
            aria-busy={pending}
          >
            <label className={styles.field} htmlFor={passwordId}>
              Confirma con tu contraseña actual
              <input
                id={passwordId}
                name="password"
                type="password"
                autoComplete="current-password"
                required
                maxLength={72}
                disabled={pending}
              />
            </label>
            {error && (
              <p role="alert" className={styles.error}>
                {error}
              </p>
            )}
            <div className={styles.footer}>
              <AlertDialog.Cancel asChild>
                <Button variant="outline" disabled={pending}>
                  Cancelar
                </Button>
              </AlertDialog.Cancel>
              <Button type="submit" variant="danger" disabled={pending}>
                {pending ? "Eliminando…" : "Eliminar"}
              </Button>
            </div>
          </form>
        </AlertDialog.Content>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}
