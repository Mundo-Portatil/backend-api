# Tareas de Implementación — Fase 3.2: Refactorización Integral de Garantías (SUNAT-Ready) y Manejo de Regalos

Seguir estrictamente el orden secuencial definido a continuación, respetando `@specs/CONSTITUTION.md`, `@specs/fase_3_2_refactor_garantias_sunat/spec.md` y `@specs/fase_3_2_refactor_garantias_sunat/plan.md`.

---

## Etapa 1: Base de Datos y Migración Segura (`prisma/schema.prisma` v5.22.0 + Supabase)
- [x] **Tarea 1.1 — Pre-migración de enum `WarrantyType` en Supabase (pruebas y producción)**
  - Verificar conteo y valores actuales en `warranty_returns` (en pruebas: `GAR-82A6A4` `DEVOLUCION_DINERO` y `GAR-4120EE` `CAMBIO_EQUIPO`).
  - Guardar script reutilizable e idempotente `01_pre_push_migration.sql` y ejecutar en Supabase la adición de valores (`CAMBIO_MISMO_MODELO`, `CAMBIO_OTRO_MODELO`, `CAMBIO_REGALO_OTRO_MODELO`) y actualizar `type = 'CAMBIO_OTRO_MODELO'` donde `type::text = 'CAMBIO_EQUIPO'` antes del push de Prisma.
- [x] **Tarea 1.2 — Actualizar `backend-api/prisma/schema.prisma` (manteniendo Prisma `5.22.0`)**
  - Extender `SaleStatus` con `DEVUELTA_PARCIAL`.
  - Actualizar `WarrantyType` (`DEVOLUCION_DINERO`, `CAMBIO_MISMO_MODELO`, `CAMBIO_OTRO_MODELO`, `CAMBIO_REGALO_OTRO_MODELO`).
  - Crear enums `WarrantyItemDisposition`, `WarrantyResolutionStatus` y `CreditNoteReasonCode`.
  - Agregar en `Sale`: `isFreeTransfer`, `freeTransferLegend`, `referenceSaleId`, autorrelación `"SaleFreeTransferRef"`, `creditNotes`, `warrantyAsFreeTransfer` y cambiar `warrantyAsOriginal` a `warrantiesAsOriginal WarrantyReturn[]`.
  - Agregar en `SaleItem`: `referenceUnitValue` y `warrantyReturnItems`.
  - Evolucionar `WarrantyReturn`: quitar `@unique` de `originalSaleId` (agregar `@@index([originalSaleId])`), hacer `returnedHardwareItemId String?` opcional, agregar `creditNoteId String? @unique`, `freeTransferSaleId String? @unique` e `items WarrantyReturnItem[]`.
  - Crear `model WarrantyReturnItem` (`@@map("warranty_return_items")`) y `model CreditNote` (`@@map("credit_notes")` con `@@unique([companyId, series, correlative])` y `@@unique([companyId, creditNoteNumber])`), junto con sus relaciones inversas en `User`, `Location`, `Company`, `ProductCatalog` y `HardwareItem`.
- [x] **Tarea 1.3 — Validar, sincronizar y ejecutar backfill de `warranty_return_items`**
  - Ejecutar `npx prisma validate`, `npx prisma db push` y `npx prisma generate`.
  - Guardar y ejecutar SQL idempotente `02_post_push_backfill.sql` en Supabase para poblar `warranty_return_items` en las garantías históricas (`GAR-82A6A4` y `GAR-4120EE`, y equivalentes en producción) vinculando su `saleItemId` y manteniendo el `resolutionStatus` acorde a `hardware_items.status`.

---

## Etapa 2: Capa de Dominio Pura (`backend-api/src/modules/sales/domain/`)
*(0 imports de `@prisma/client`, `@nestjs/swagger` o `class-validator`)*
- [x] **Tarea 2.1 — Evolucionar entidades de venta y crear `CreditNoteEntity`**
  - Actualizar `src/modules/sales/domain/entities/sale.entity.ts`: incluir `DEVUELTA_PARCIAL`, `isFreeTransfer`, `freeTransferLegend`, `referenceSaleId`, cálculo de totales en `0.00` (`paymentCondition = 'GRATUITO'`) para transferencias gratuitas y método `applyReturnStatus()`.
  - Actualizar `src/modules/sales/domain/entities/sale-item.entity.ts`: agregar `referenceUnitValue` y validar `>= 0`.
  - Crear `src/modules/sales/domain/entities/credit-note.entity.ts`: resolución de series (`BC01`/`FC01`), códigos SUNAT (`06`/`07`), cálculo de `taxableAmount`/`igvAmount`/`totalAmount` y formato de correlativo.
- [x] **Tarea 2.2 — Evolucionar `WarrantyReturnEntity` y crear `WarrantyReturnItemEntity`**
  - Crear `src/modules/sales/domain/entities/warranty-return-item.entity.ts` con invariantes por `disposition`, `resolutionStatus` inicial, método `resolve()` y campos de reemplazo para `CAMBIO_MISMO_MODELO`.
  - Actualizar `src/modules/sales/domain/entities/warranty-return.entity.ts` para soportar las 4 modalidades, colección `items[]`, `creditNoteId`, `freeTransferSaleId` y cálculo de `refundAmount`/`extraChargedAmount`.
- [x] **Tarea 2.3 — Utilidades SUNAT y Puertos de Salida**
  - Actualizar `src/modules/sales/domain/services/sunat-payload.util.ts` con `FREE_TRANSFER_LEGEND`, `buildCreditNoteQrPayload()` y `resolveCreditNoteReasonLabel()`.
  - Crear `src/modules/sales/domain/ports/out/credit-note-repository.port.ts` (`CREDIT_NOTE_REPOSITORY`).
  - Actualizar `src/modules/sales/domain/ports/out/sale-repository.port.ts` (`updateReturnStatus`, `findReturnedQuantitiesBySaleId`) y `src/modules/sales/domain/ports/out/warranty-repository.port.ts` (`findAllByOriginalSaleId`, `findPendingItems` con `source: 'WARRANTY_RETURN' | 'DIRECT_INVENTORY'`, `findWarrantyItemById`, `hasPendingWarrantyItemForHardware`, `resolveWarrantyItem`).

---

## Etapa 3: Capa de Aplicación Pura (`backend-api/src/modules/sales/application/`)
*(0 imports de `@prisma/client`, `@nestjs/swagger` o `class-validator`)*
- [x] **Tarea 3.1 — Actualizar y crear DTOs de Aplicación**
  - Actualizar `create-sale-command.dto.ts`, `sale-response.dto.ts` (exponer `returnedQuantity`, `remainingQuantity`, `warranties`, `creditNotes`, campos `isFreeTransfer`), `receipt-response.dto.ts` (campos de transferencia gratuita y `referenceUnitValue`).
  - Actualizar `create-warranty-command.dto.ts`, `resolve-warranty-item-command.dto.ts` y `warranty-response.dto.ts`.
  - Crear `query-pending-warranty-items.dto.ts`, `pending-warranty-item-response.dto.ts`, `warranty-act-response.dto.ts`, `query-credit-notes.dto.ts` y `credit-note-response.dto.ts`.
- [x] **Tarea 3.2 — Actualizar Casos de Uso de Ventas**
  - Actualizar `create-sale.use-case.ts` para soportar `isFreeTransfer` (`unitPrice = 0`, `referenceUnitValue > 0` obligatorio, `paymentCondition = 'GRATUITO'`, `taxableAmount/igvAmount/totalAmount = 0`, `referenceSaleId`, `freeTransferLegend`) manteniendo el bloqueo de precio `0` en ventas pagadas normales.
  - Actualizar `get-sale-detail.use-case.ts` (cálculo de `returnedQuantity` y `remainingQuantity` por cada `SaleItem`) y `get-sale-receipt.use-case.ts` (soporte completo de comprobantes de transferencia gratuita con `Cero con 00/100 Soles`).
- [x] **Tarea 3.3 — Refactorizar `CreateWarrantyUseCase` y `GetWarrantiesUseCase`**
  - Implementar en `create-warranty.use-case.ts` el flujo atómico (`TransactionManagerPort`) para las 4 modalidades:
    - Selección múltiple (`items[]`), separación de `returnedQtyMap` y `creditedQtyMap` al calcular Total (`06` + `ANULADA`) vs Parcial (`07` + `DEVUELTA_PARCIAL`) y `disposition` (`EN_GARANTIA` vs `REINGRESO_STOCK`).
    - Validación de misma `companyId` en `CAMBIO_MISMO_MODELO` (serializado y cuantitativo).
    - Emisión automática de `CreditNote` (`BC01`/`FC01`), reemplazo mismo modelo, `replacementSale` en `CAMBIO_OTRO_MODELO` y `freeTransferSale` en `CAMBIO_REGALO_OTRO_MODELO`.
  - Actualizar `get-warranties.use-case.ts` para devolver `items[]`, `creditNote` y `freeTransferSale`.
- [x] **Tarea 3.4 — Resolución Unificada, Equipos Directos, Actas y Notas de Crédito**
  - Refactorizar `resolve-warranty-item.use-case.ts` y crear `resolve-direct-warranty-item.use-case.ts` para resolver tanto `WarrantyReturnItem` (serie/cantidad) como `HardwareItem` directo en `EN_GARANTIA` sin venta (`REINGRESO_STOCK` o `DE_BAJA`) sin alterar nunca `QuantityStock.lastInboundAt` ni `purchasePrice`, registrando `WARRANTY_ITEM_RESOLVED` en `AuditLogPort`.
  - Crear `get-pending-warranty-items.use-case.ts`, `get-warranty-act.use-case.ts`, `get-credit-notes.use-case.ts` y `get-credit-note-receipt.use-case.ts` (imprimiendo solo ítems `!isGift` cuya suma iguala `creditNote.totalAmount`).
  - Actualizar `src/modules/hardware-items/application/use-cases/get-hardware-lifecycle.use-case.ts` con etiquetas de negocio para las nuevas modalidades.

---

## Etapa 4: Infraestructura, Persistencia, Controlador y Contratos (`backend-api`)
- [x] **Tarea 4.1 — Adaptadores Prisma y Mappers**
  - Actualizar `sale.mapper.ts` y `prisma-sale.repository.ts` (`updateReturnStatus`, `findReturnedQuantitiesBySaleId`, filtro `DEVUELTA_PARCIAL`).
  - Actualizar `warranty.mapper.ts` y `prisma-warranty.repository.ts` (`findAllByOriginalSaleId`, `findPendingItems` unificado incluyendo `DIRECT_INVENTORY` en `PENDIENTE`, `findWarrantyItemById`, `hasPendingWarrantyItemForHardware`, `resolveWarrantyItem`).
  - Crear `credit-note.mapper.ts` y `prisma-credit-note.repository.ts`.
- [x] **Tarea 4.2 — DTOs HTTP, Controlador Swagger y Módulo**
  - Actualizar `create-warranty.http-dto.ts` y `create-sale.http-dto.ts`; crear `query-pending-warranty-items.http-dto.ts` y `query-credit-notes.http-dto.ts`.
  - Actualizar `sales.controller.ts` reemplazando la ruta legada por rutas claras antes de `:id`:
    - `GET /sales/warranties/pending-items`
    - `PATCH /sales/warranties/pending-items/:warrantyReturnItemId/resolve`
    - `PATCH /sales/warranties/direct-items/:hardwareItemId/resolve`
    - `GET /sales/warranties/:id/act`
    - `GET /sales/credit-notes`
    - `GET /sales/credit-notes/:id/receipt`
  - Registrar nuevos providers en `sales.module.ts`.
- [x] **Tarea 4.3 — Pruebas Unitarias, E2E y Verificación Backend**
  - Ampliar `create-sale.use-case.spec.ts` (transferencia gratuita), `create-warranty.use-case.spec.ts` (4 modalidades, `returnedQtyMap` vs `creditedQtyMap`, validación de misma empresa, regalos sanos y fallados) y `resolve-warranty-item.use-case.spec.ts` (serie, cantidad y equipo directo preservando `lastInboundAt` y `purchasePrice`).
  - Agregar `credit-note.spec.ts` y actualizar `test/inventory-integrity.e2e-spec.ts` verificando 0 discrepancias en Supabase.
  - Ejecutar `npm test`, `npm run lint`, `npm run build`.
  - Actualizar `@specs/API_CONTRACTS.md` con todos los endpoints y payloads de Fase 3.2.

---

## Etapa 5: Refactorización Integral en `frontend-web/src/modules/sales/`
- [x] **Tarea 5.1 — Contratos TS, Servicios y Rutas**
  - Actualizar `src/modules/sales/models.ts` con tipos completos de Fase 3.2.
  - Actualizar `src/modules/sales/services/warrantyService.ts` con consumo de `pending-items`, `pending-items/:id/resolve`, `direct-items/:id/resolve`, `act`, `credit-notes` y `credit-notes/:id/receipt`.
  - Registrar rutas en `src/router/routes.ts` y `src/router/index.tsx` para vista de Acta de Garantía y Nota de Crédito.
- [x] **Tarea 5.2 — Formulario Unificado de Registro de Garantía (`WarrantyCreatePanel.tsx`)**
  - Eliminar selector *"Equipo serializado devuelto"*.
  - Permitir buscar comprobante por número o serie de equipo; listar todos los productos con `remainingQuantity > 0` (badge `Regalo`, serie si tiene, precio, unidades disponibles, control de cantidad si `> 1`, selector simple `En garantía (Falla)` / `Regresa a stock normal (Sano)`).
  - Preseleccionar `Regresa a stock normal (Sano)` si se marca un regalo en `DEVOLUCION_DINERO`.
  - Mostrar selector de las 4 modalidades en lenguaje natural de tienda y los subformularios contextuales con protección contra doble clic.
  - Mostrar resumen en vivo del monto a devolver/cobrar y los documentos que se generarán.
- [x] **Tarea 5.3 — Bandeja Unificada de Productos en Garantía (`WarrantyPendingItemsPanel.tsx`)**
  - Mostrar en una sola tabla equipos con serie, productos por cantidad e **"Ingreso directo (sin venta)"** en estado `PENDIENTE` (con filtro por estado/sede/búsqueda) y acciones **Reingresar a stock** y **Dar de baja** invocando el endpoint correspondiente según `item.source`.
- [x] **Tarea 5.4 — Vistas e Impresión Térmica de Documentos**
  - Crear `WarrantyActView.tsx` (Acta de Garantía / Canje imprimible).
  - Crear `CreditNoteReceiptView.tsx` (Nota de Crédito SUNAT-ready formato ticket térmico).
  - Actualizar `SaleReceiptView.tsx` para imprimir **Comprobante de Transferencia Gratuita** (leyenda SUNAT, valor referencial y totales `S/ 0.00`).
  - Actualizar `WarrantiesPage.tsx`, `SaleDetailPage.tsx`, `SalesHistoryPage.tsx` y páginas de impresión (`WarrantyDocumentPage.tsx` / `CreditNoteDetailPage.tsx`).

---

## Etapa 6: Pruebas Frontend y Validación End-to-End
- [x] **Tarea 6.1 — Pruebas Unitarias y de Integración Frontend**
  - Actualizar `WarrantiesPage.test.tsx`, `SaleDetailPage.test.tsx`, `salesService.test.ts` y `router.test.tsx`.
  - Crear `WarrantyCreatePanel.test.tsx` (selección unificada sin serie obligatoria, modalidades, cálculo en vivo y documentos imprimibles).
- [x] **Tarea 6.2 — Verificación Completa de Calidad**
  - Ejecutar `npm test`, `npm run lint` y `npm run build` en `frontend-web`.
  - Ejecutar `npm test`, `npm run test:e2e`, `npm run lint` y `npm run build` en `backend-api`.
