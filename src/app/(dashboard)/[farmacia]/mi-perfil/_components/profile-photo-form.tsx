"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { ProfileAvatar } from "@/components/profile-avatar";
import { Button } from "@/components/ui/button";
import type { Pharmacy } from "@/lib/auth/pharmacies";
import { maxFotoPerfilBytes, tiposFotoPerfil } from "@/lib/types/foto-perfil";
import styles from "../mi-perfil.module.css";

export function ProfilePhotoForm({
  name,
  pharmacy,
  version,
}: {
  name: string;
  pharmacy: Pharmacy;
  version: string | null;
}) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File>();
  const [saving, setSaving] = useState(false);
  const [refreshing, startTransition] = useTransition();
  const [error, setError] = useState<string>();
  const busy = saving || refreshing;

  async function savePhoto(photo?: File) {
    setError(undefined);
    if (photo && !tiposFotoPerfil.includes(photo.type)) {
      setError("Selecciona una foto JPG, PNG o WebP.");
      return;
    }
    if (photo && photo.size > maxFotoPerfilBytes) {
      setError("La foto debe pesar hasta 5 MB.");
      return;
    }

    setSaving(true);
    try {
      const response = await fetch(
        `/api/${pharmacy}/perfil/foto`,
        photo
          ? {
              method: "PUT",
              headers: { "Content-Type": photo.type },
              body: photo,
            }
          : { method: "DELETE" },
      );
      if (!response.ok) {
        const data = await response.json().catch(() => null);
        throw new Error(data?.error ?? "No se pudo actualizar la foto.");
      }
      if (input.current) input.current.value = "";
      setFile(undefined);
      toast.success(
        photo ? "Foto de perfil actualizada." : "Foto de perfil eliminada.",
      );
      startTransition(() => router.refresh());
    } catch (error) {
      setError(
        error instanceof Error
          ? error.message
          : "No se pudo actualizar la foto.",
      );
    } finally {
      setSaving(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (file && !busy) void savePhoto(file);
  }

  return (
    <div className={styles.photoSection}>
      <ProfileAvatar
        name={name}
        pharmacy={pharmacy}
        version={version}
        size={112}
        className={styles.avatar}
      />
      <form onSubmit={submit} className={styles.photoForm} aria-busy={busy}>
        <label htmlFor="foto-perfil">Foto de perfil</label>
        <input
          id="foto-perfil"
          type="file"
          ref={input}
          accept={tiposFotoPerfil.join(",")}
          disabled={busy}
          aria-describedby="foto-perfil-ayuda"
          onChange={(event) => {
            setFile(event.currentTarget.files?.[0]);
            setError(undefined);
          }}
        />
        <p id="foto-perfil-ayuda" className={styles.hint}>
          JPG, PNG o WebP de hasta 5 MB.
        </p>
        {error && (
          <p className={styles.error} role="alert">
            {error}
          </p>
        )}
        <div className={styles.actions}>
          <Button type="submit" disabled={!file || busy}>
            Guardar foto
          </Button>
          {version && (
            <Button
              variant="outline"
              onClick={() => void savePhoto()}
              disabled={busy}
            >
              Quitar foto
            </Button>
          )}
        </div>
      </form>
    </div>
  );
}
