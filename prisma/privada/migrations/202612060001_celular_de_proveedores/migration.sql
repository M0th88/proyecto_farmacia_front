BEGIN;

ALTER TABLE "Proveedor" ADD COLUMN "celular" TEXT;

WITH numeros AS (
  SELECT "id", regexp_replace("telefono", '[[:space:]()-]', '', 'g') AS numero
  FROM "Proveedor"
  WHERE "telefono" IS NOT NULL
)
UPDATE "Proveedor" AS proveedor
SET "celular" = '+56' || right(numeros.numero, 9), "telefono" = NULL
FROM numeros
WHERE proveedor."id" = numeros."id"
  AND numeros.numero ~ '^([+]?56)?9[0-9]{8}$';

COMMIT;
