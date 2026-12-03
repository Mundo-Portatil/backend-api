# Especificación Técnica — Unificación Limpia a Precio Único de Compra (`purchasePrice`)

## 1. Objetivo y Alcance
Eliminar por completo cualquier precio en el Catálogo Maestro (`basePrice`) y la separación entre costo unitario (`costPrice`) y precio de venta (`salePrice`) en el Módulo de Inventario, dejando **únicamente el Precio de Compra (`purchasePrice`)** en base de datos, dominio, casos de uso y contratos HTTP.

### Reglas Obligatorias
- **Prohibido modificar `frontend-web`:** Ejecutar cambios exclusivamente en `backend-api`. Documentar los cambios de contrato en `@specs/fase_1_6_auditoria_refactor_inventario/FRONTEND_HANDOFF.md` y `@specs/API_CONTRACTS.md` para que el desarrollador frontend los integre en su rama.
- **Cero alias legacy:** Eliminar `basePrice`, `costPrice` y `salePrice` de todos los DTOs de entrada/salida, entidades, mappers, casos de uso y Swagger del inventario.
- **Arquitectura Hexagonal (`@specs/CONSTITUTION.md`):** Mantener `domain/` y `application/` libres de `@prisma/client` y `@nestjs/swagger`.
- **Prisma v5.22.0:** Prohibido actualizar versión de Prisma. Migrar los precios existentes en Supabase antes de eliminar las columnas antiguas.

---

## 2. Cambios en Base de Datos (`prisma/schema.prisma`)

1. **`ProductCatalog`:**
   - **Eliminar** `basePrice`. El catálogo maestro solo almacena ficha técnica, SKU, categoría, `minStockThreshold` y `active`.
2. **`HardwareItem`:**
   - **Eliminar** `costPrice` y `salePrice`.
   - **Agregar** `purchasePrice Decimal? @db.Decimal(10, 2)`.
3. **`QuantityStock`:**
   - **Eliminar** `costPrice` y `salePrice`.
   - **Agregar** `purchasePrice Decimal? @db.Decimal(10, 2)`.
4. **Migración Segura en Supabase (Preservando Datos Existentes):**
   - Antes de aplicar el `prisma db push` que elimina `costPrice`, `salePrice` y `basePrice`:
     1. Crear columna `purchasePrice DECIMAL(10,2)` en `hardware_items` y `quantity_stocks`.
     2. Ejecutar backfill SQL:
        - `UPDATE hardware_items SET "purchasePrice" = COALESCE("costPrice", "salePrice") WHERE "purchasePrice" IS NULL;`
        - `UPDATE quantity_stocks SET "purchasePrice" = COALESCE("costPrice", "salePrice") WHERE "purchasePrice" IS NULL;`
     3. Ejecutar `npx prisma validate`, `npx prisma db push` y `npx prisma generate`.

---

## 3. Cambios por Módulo en `backend-api`

1. **Catálogo (`catalog`):**
   - Eliminar `basePrice` de `CatalogItemEntity`, `CatalogMapper`, `CreateCatalogItemHttpDto`, `UpdateCatalogItemHttpDto`, `CatalogItemResponseDto` y casos de uso (`POST /catalog`, `PATCH /catalog/:id`, `GET /catalog`, `GET /catalog/:id`).
2. **Ingreso Unificado (`POST /inventory/inbound`):**
   - Cada ítem de `items[]` acepta únicamente `purchasePrice?: number | null` (`@IsNumber() @Min(0) @IsOptional()`), guardándolo en `HardwareItem.purchasePrice` (si tiene serie) y en `QuantityStock.purchasePrice`.
3. **Inventario Serializado (`hardware-items`):**
   - `POST /hardware-items` y `PATCH /hardware-items/:id`: aceptan únicamente `purchasePrice?: number | null` (en `PATCH` permitir `null` explícito con `@ValidateIf((_, v) => v !== null)`).
   - Al sincronizar `QuantityStock` desde `PATCH /hardware-items/:id` (si se crea una nueva tupla destino por cambio de ubicación/empresa), propagar `purchasePrice`.
   - `GET /hardware-items`, `GET /hardware-items/:id`, `GET /hardware-items/available-serials`, `GET /hardware-items/scan/:code`: exponer únicamente `purchasePrice: number | null`.
4. **Stock Cuantitativo (`quantity-stock`):**
   - `POST /quantity-stock/inbound`: acepta `purchasePrice?: number | null` y actualiza `QuantityStock.purchasePrice`.
   - `PATCH /quantity-stock/:id`: acepta `companyId?: string` y `purchasePrice?: number | null`. En fusión atómica por cambio de `companyId`, resolver `mergedPurchasePrice = dto.purchasePrice !== undefined ? dto.purchasePrice : (target.purchasePrice ?? existing.purchasePrice)`.
   - `GET /quantity-stock` y `PATCH /quantity-stock/adjust`: exponer únicamente `purchasePrice: number | null`.
5. **Etiquetas Térmicas:**
   - `GET /hardware-items/:id/barcode-label` y `POST /hardware-items/barcode-labels/batch`: reemplazar `price` por `purchasePrice: number | null` (tomado de `HardwareItem.purchasePrice`).
   - `POST /inventory/barcode-labels/by-model`: reemplazar `price` por `purchasePrice: number | null` (tomado de `QuantityStock.purchasePrice`, o `null` si aún no tiene ingresos).

---

## 4. Criterios de Aceptación
1. **BD limpia:** `ProductCatalog` sin precios; `HardwareItem` y `QuantityStock` únicamente con `purchasePrice`, conservando los valores migrados de Supabase.
2. **Código 100% limpio:** Cero referencias a `basePrice`, `costPrice` o `salePrice` en todo el módulo de inventario (`domain/`, `application/` e `infrastructure/`).
3. **Documentación actualizada:**
   - Actualizar `@specs/API_CONTRACTS.md` con los nuevos contratos limpios.
   - Añadir sección en `@specs/fase_1_6_auditoria_refactor_inventario/FRONTEND_HANDOFF.md` detallando los cambios exactos para `frontend-web` (eliminar `basePrice` en catálogo, unificar costo/precio venta a `purchasePrice` en formularios/tablas, y leer `purchasePrice` en el generador de etiquetas PDF).
4. `npm run build`, `npm run lint` y `npm test` pasando al 100% sin errores.