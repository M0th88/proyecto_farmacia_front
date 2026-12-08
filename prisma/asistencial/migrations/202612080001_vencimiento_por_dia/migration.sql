BEGIN;

-- Remesas y la carga de ejemplo guardaban el día a medianoche UTC.
-- Stocks y Lotes guardaba el instante de cierre calculado en Chile.
ALTER TABLE "Lote"
  ALTER COLUMN "fechaVencimiento" TYPE DATE
  USING (
    CASE
      WHEN "fechaVencimiento"::time = TIME '00:00:00'
        THEN "fechaVencimiento"::date
      ELSE (("fechaVencimiento" AT TIME ZONE 'UTC') AT TIME ZONE 'America/Santiago')::date
    END
  );

COMMIT;
