-- ============================================================================
-- Fase 3.2 — 02_post_push_backfill.sql
-- Script genérico, reutilizable e idempotente para Desarrollo y Producción.
-- Ejecutar DESPUÉS de `npx prisma db push`.
-- Inserta en `warranty_return_items` toda garantía histórica con
-- `returnedHardwareItemId` no nulo que aún no posea filas hijas, enlazando su
-- `saleItemId` correspondiente y derivando `resolutionStatus` desde el estado
-- actual de `hardware_items.status`.
-- ============================================================================

BEGIN;

INSERT INTO warranty_return_items (
  id,
  "warrantyReturnId",
  "saleItemId",
  "hardwareItemId",
  "catalogId",
  "companyId",
  "descriptionSnapshot",
  "serialNumberSnapshot",
  quantity,
  "unitPriceSnapshot",
  "isGift",
  "isThirdPartyPass",
  disposition,
  "resolutionStatus",
  "resolvedAt",
  "resolvedLocationId",
  "createdAt"
)
SELECT
  gen_random_uuid()::text AS id,
  wr.id AS "warrantyReturnId",
  si.id AS "saleItemId",
  wr."returnedHardwareItemId" AS "hardwareItemId",
  COALESCE(si."catalogId", hw."catalogId") AS "catalogId",
  COALESCE(hw."companyId", s."companyId") AS "companyId",
  si."descriptionSnapshot" AS "descriptionSnapshot",
  COALESCE(si."serialNumberSnapshot", hw."serialNumber") AS "serialNumberSnapshot",
  1 AS quantity,
  si."unitPrice" AS "unitPriceSnapshot",
  si."isGift" AS "isGift",
  si."isThirdPartyPass" AS "isThirdPartyPass",
  'EN_GARANTIA'::"WarrantyItemDisposition" AS disposition,
  CASE
    WHEN hw.status::text = 'EN_GARANTIA' THEN 'PENDIENTE'::"WarrantyResolutionStatus"
    WHEN hw.status::text = 'EN_STOCK' THEN 'REINGRESO_STOCK'::"WarrantyResolutionStatus"
    WHEN hw.status::text = 'DE_BAJA' THEN 'DE_BAJA'::"WarrantyResolutionStatus"
    ELSE 'NO_APLICA'::"WarrantyResolutionStatus"
  END AS "resolutionStatus",
  CASE
    WHEN hw.status::text IN ('EN_STOCK', 'DE_BAJA') THEN hw."updatedAt"
    ELSE NULL
  END AS "resolvedAt",
  CASE
    WHEN hw.status::text = 'EN_STOCK' THEN hw."locationId"
    ELSE NULL
  END AS "resolvedLocationId",
  wr."createdAt" AS "createdAt"
FROM warranty_returns wr
INNER JOIN sales s
  ON s.id = wr."originalSaleId"
INNER JOIN hardware_items hw
  ON hw.id = wr."returnedHardwareItemId"
INNER JOIN LATERAL (
  SELECT item.*
  FROM sale_items item
  WHERE item."saleId" = wr."originalSaleId"
    AND item."itemId" = wr."returnedHardwareItemId"
  ORDER BY item.id ASC
  LIMIT 1
) si ON TRUE
WHERE wr."returnedHardwareItemId" IS NOT NULL
  AND NOT EXISTS (
    SELECT 1
    FROM warranty_return_items existing
    WHERE existing."warrantyReturnId" = wr.id
  );

COMMIT;
