# Tareas de Implementación — Fase 1.6: Auditoría, Optimización y Refactorización de Inventario

> **Estado:** Completado y verificado.  
> **Nota:** Todas las tareas se ejecutaron únicamente sobre `backend-api` y `prisma/schema.prisma`, sin modificar archivos de `frontend-web`.

---

## Bloque 1: Esquema de Base de Datos (`prisma/schema.prisma`) y Supabase (Prisma v5.22.0)

- [x] **T1.1 — Actualizar `QuantityStock` con fechas de ingreso:**
  - Agregados `createdAt DateTime @default(now())` y `lastInboundAt DateTime @default(now())` en el modelo `QuantityStock`.
- [x] **T1.2 — Eliminar tablas, enum y campos obsoletos seguros (Etapa A):**
  - Eliminados modelos `SecondHandApprovalQueue` (`second_hand_approval_queue`) y `PassThroughApprovalQueue` (`pass_through_approval_queue`).
  - Eliminado enum `ApprovalStatus`.
  - Eliminadas relaciones inversas obsoletas en `User`, `ProductCatalog`, `HardwareItem`, `SaleItem`.
  - Eliminadas columnas `SaleItem.isPassThrough`, `SaleItem.isUpgradeReplacement` y `CashClosing.passThroughExpenses`.
- [x] **T1.3 — Agregar índices de optimización:**
  - `ProductCatalog`: `@@index([categoryId, active])`
  - `HardwareItem`: `@@index([catalogId, status])`, `@@index([locationId, status])`
  - `QuantityStock`: `@@index([catalogId])`, `@@index([locationId])`
  - `AuditLog`: `@@index([module, createdAt])`, `@@index([userId])`
- [x] **T1.4 — Validar, sincronizar y reconciliar datos en Supabase:**
  - Ejecutado `npx prisma validate` (schema válido) y `npx prisma db push --skip-generate` (sincronizado con Supabase preservando datos).
  - Ejecutado `npx prisma generate` (tipos y runtime DMMF actualizados en `@prisma/client`; nota: el renombrado final de `query_engine-windows.dll.node` reportó `EPERM` en Windows por lock externo de la DLL idéntica v5.22.0).
  - Ejecutado saneamiento de datos en Supabase:
    1. Backfill de `createdAt` y `lastInboundAt` en las 12 filas existentes de `quantity_stocks` desde `updatedAt`.
    2. Reconciliada la desincronización de `catalogId = 2a1143a1-5ddb-40fd-a112-695c7fb603fb` (`quantity_stocks`: `2` en Almacén Central y `2` en Puesto 102, coincidiendo con `hardware_items`).
    3. Limpiado `parentChassisId = null` en 1 ítem `DE_BAJA` (`96f714b2-fb74-4f7c-a4e9-58bd60b7955a`).

---

## Bloque 2: Limpieza de Código Muerto en `backend-api`

- [x] **T2.1 — Limpiar módulo `catalog`:**
  - Eliminados `create-pass-through-catalog-model.use-case.ts` y `create-pass-through-catalog-model-command.dto.ts`, y removidos de `catalog.module.ts`.
- [x] **T2.2 — Limpiar módulo `hardware-items`:**
  - Eliminado `POST /hardware-items/approve-used` en `hardware-items.controller.ts`, `approve-used-component.use-case.ts`, `approve-used-component-command.dto.ts`, `approve-used-component.http-dto.ts`, y removido de `hardware-items.module.ts`.
  - Eliminados métodos muertos `attachChild` y `detachChild` de `HardwareItemEntity`.
  - Marcado `onlyParents` en `QueryHardwareItemsHttpDto` con `deprecated: true` en Swagger manteniendo retrocompatibilidad con `frontend-web`.

---

## Bloque 3: Fechas (`lastInboundAt`) y Endpoints de Etiquetas Térmicas

- [x] **T3.1 — Actualizar dominio, mapper y repositorio de `QuantityStock`:**
  - Añadidos `createdAt` y `lastInboundAt` a `QuantityStockEntity`, `QuantityStockMapper` y `QuantityStockResponseDto` (junto con `isSerialized`).
  - Actualizado `QuantityStockRepositoryPort.upsert` y `PrismaQuantityStockRepository.upsert` con `{ markInbound?: boolean; initialLastInboundAt?: Date }`.
  - Añadidos `delete` y `findLatestInboundByCatalogAndLocation` en `QuantityStockRepositoryPort` / `PrismaQuantityStockRepository`.
- [x] **T3.2 — Propagar `markInbound: true` solo en ingresos:**
  - `UnifiedInventoryInboundUseCase` y `InboundQuantityStockUseCase` pasan `{ markInbound: true }`.
  - `GetQuantityStocksUseCase` y `AdjustQuantityStockUseCase` exponen `createdAt` y `lastInboundAt` sin alterarlos.
- [x] **T3.3 — Actualizar etiquetas de hardware serializado:**
  - Añadidos `entryDate`, `color`, `companyName`, `companyRuc` a `BarcodeLabelValueObject`, `BarcodeLabelResponseDto`, `GetBarcodeLabelUseCase` y `GetBatchBarcodeLabelsUseCase` (con caché en memoria de catálogo y ubicación en lote).
- [x] **T3.4 — Actualizar etiquetas por modelo (`POST /inventory/barcode-labels/by-model`):**
  - Añadido `companyId?` en `PrintModelBarcodeLabelsHttpDto` y `PrintModelBarcodeLabelsCommandDto`.
  - Añadidos `entryDate`, `companyId?`, `companyName?`, `companyRuc?` en `ModelBarcodeLabelResponseDto`.
  - Actualizado `PrintModelBarcodeLabelsUseCase` para resolver `entryDate` desde `QuantityStock.lastInboundAt` con fallback a `ProductCatalog.createdAt`.

---

## Bloque 4: Optimización de Catálogo (`GET /catalog`)

- [x] **T4.1 — Extender puerto y repositorio de Catálogo:**
  - Añadido `locationId?: string` a `CatalogFilterOptions` y `QueryCatalogHttpDto`.
  - Añadido `CatalogListItemWithStock` y `hasPhysicalStock` en `catalog-repository.port.ts`.
  - Refactorizado `PrismaCatalogRepository.findAll` con `include: { category }` y 1 sola consulta agregada `quantityStock.groupBy` para calcular `totalStock`, `centralStock` y `puestosStock`.
- [x] **T4.2 — Actualizar DTO y Caso de Uso `GetCatalogItemsUseCase`:**
  - Agregados `categoryName`, `totalStock`, `centralStock` y `puestosStock` en `CatalogItemResponseDto` y `GetCatalogItemsUseCase` manteniendo `{ items, total, page, limit }`.

---

## Bloque 5: Edición Completa de Productos

- [x] **T5.1 — Completar `PATCH /catalog/:id`:**
  - Añadido `sku?: string` con normalización y validación de unicidad (`409 Conflict`).
  - Añadida validación de integridad en `UpdateCatalogItemUseCase` que rechaza con `400 Bad Request` cambiar `isSerialized` si existen existencias físicas.
- [x] **T5.2 — Completar `PATCH /hardware-items/:id` con sincronización atómica:**
  - Soportados `serialNumber` (`409 Conflict` si colisiona), `companyId` (`404`/`400`), `locationId`, `color` (incluyendo `null`), `costPrice`, `salePrice` y `status`.
  - Implementada sincronización atómica `-1` / `+1` en `QuantityStock` vía `TransactionManagerPort` cuando cambia `companyId`, `locationId` o la pertenencia a `EN_STOCK`.
- [x] **T5.3 — Crear `PATCH /quantity-stock/:id`:**
  - Implementados `UpdateQuantityStockCommandDto`, `UpdateQuantityStockHttpDto`, `UpdateQuantityStockUseCase` y endpoint `@Patch(':id')` debajo de `@Patch('adjust')` en `QuantityStockController`.
  - Implementada validación contra productos serializados (`400 Bad Request`) y fusión atómica de filas al cambiar `companyId` hacia una tupla existente.

---

## Bloque 6: Pruebas, Documentación y Verificación Final

- [x] **T6.1 — Pruebas unitarias (`*.spec.ts`):**
  - Añadidas pruebas unitarias en `get-catalog-items.use-case.spec.ts`, `prisma-catalog.repository.spec.ts`, `update-catalog-item.use-case.spec.ts`, `update-hardware-item.use-case.spec.ts`, `get-barcode-label.use-case.spec.ts`, `print-model-barcode-labels.use-case.spec.ts`, `update-quantity-stock.use-case.spec.ts`, `inbound-quantity-stock.use-case.spec.ts` y actualizado `unified-inventory-inbound.use-case.spec.ts`.
- [x] **T6.2 — Actualizar `@specs/API_CONTRACTS.md`:**
  - Documentados todos los cambios de Fase 1.6 en endpoints, payloads, respuestas y tabla resumen.
- [x] **T6.3 — Verificación final:**
  - `npm run build` (0 errores), `npm run lint` (0 errores) y `npm test` (17 suites, 54 tests pasando al 100%).
