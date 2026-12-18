-- ============================================================================
-- Fase 3.2 — 01_pre_push_migration.sql
-- Script genérico, reutilizable e idempotente para Desarrollo y Producción.
-- Ejecutar ANTES de `npx prisma db push`.
-- 1) Agrega los nuevos valores al enum "WarrantyType" y confirma la transacción.
-- 2) Migra cualquier fila histórica con type = 'CAMBIO_EQUIPO' a 'CAMBIO_OTRO_MODELO'.
-- ============================================================================

BEGIN;
ALTER TYPE "WarrantyType" ADD VALUE IF NOT EXISTS 'CAMBIO_MISMO_MODELO';
ALTER TYPE "WarrantyType" ADD VALUE IF NOT EXISTS 'CAMBIO_OTRO_MODELO';
COMMIT;

BEGIN;
UPDATE warranty_returns
SET type = 'CAMBIO_OTRO_MODELO'::"WarrantyType"
WHERE type::text = 'CAMBIO_EQUIPO';
COMMIT;
