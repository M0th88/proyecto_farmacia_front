import Image from "next/image";
import type { Pharmacy } from "@/lib/auth/pharmacies";

export function ProfileAvatar({
  name,
  pharmacy,
  version,
  size,
  className,
}: {
  name: string;
  pharmacy: Pharmacy;
  version?: string | null;
  size: number;
  className: string;
}) {
  const initials = name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => Array.from(part)[0])
    .join("")
    .toLocaleUpperCase("es-CL");
  return (
    <span className={className} aria-hidden="true">
      {version ? (
        <Image
          src={`/api/${pharmacy}/perfil/foto?v=${version}`}
          alt=""
          width={size}
          height={size}
          unoptimized
        />
      ) : (
        initials
      )}
    </span>
  );
}
