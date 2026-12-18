# Plan Técnico — Fase 3.2: Refactorización Integral de Garantías (SUNAT-Ready) y Manejo de Regalos

## 1. Resumen Ejecutivo y Alcance
Este plan técnico define la arquitectura e implementación completa de la **Fase 3.2** en `backend-api` y `frontend-web` según `@specs/CONSTITUTION.md` y `@specs/fase_3_2_refactor_garantias_sunat/spec.md`:
- **Selección unificada de ítems del comprobante:** Se elimina la dependencia obligatoria de un único equipo serializado (`returnedHardwareItemId`) y se habilita la gestión de garantías sobre **múltiples productos y cantidades** (serializados, cuantitativos, regalos y pases de terceros) con seguimiento de `returnedQuantity` y `remainingQuantity` por `SaleItem`.
- **4 modalidades SUNAT-Ready:** `DEVOLUCION_DINERO`, `CAMBIO_MISMO_MODELO`, `CAMBIO_OTRO_MODELO` y `CAMBIO_REGALO_OTRO_MODELO`, con emisión atómica de **Nota de Crédito (`BC01`/`FC01`, códigos `06` y `07`)**, **Acta de Garantía / Canje (`GAR-XXXXXX`)** y **Comprobante de Transferencia Gratuita (`isFreeTransfer = true`)**.
- **Bandeja unificada de productos en garantía:** Tanto unidades con serie como productos por cantidad ingresados con falla se listan y resuelven desde una única bandeja (`REINGRESO_STOCK` o `DE_BAJA`).

### Reglas Obligatorias de Cumplimiento
- **Prisma v5.22.0:** Prohibido actualizar de versión (`@prisma/client@5.22.0` y `prisma@5.22.0`).
- **Arquitectura Hexagonal estricta (`@specs/CONSTITUTION.md`):** `0` imports de `@prisma/client`, `@nestjs/swagger` o `class-validator` en `domain/` y `application/`.
- **Atomicidad e integridad de inventario (`TransactionManagerPort`):** Todas las mutaciones corren en una única transacción; nunca se modifica `QuantityStock.lastInboundAt` ni se sobrescribe `QuantityStock.purchasePrice` con `null`.
- **Aislamiento modular:** `SalesModule` no importa repositorios Prisma de otros módulos; utiliza únicamente los puertos exportados por `CatalogModule`, `CompaniesModule`, `HardwareItemsModule`, `LocationsModule`, `QuantityStockModule`, `UsersModule`, `PrismaModule` y `AuditLogsModule`.
- **Lenguaje de negocio en UI:** Todo texto visible al usuario en `frontend-web` usa español natural de tienda/almacén.

---

## 2. Inspección Actual de `warranty_returns` en Supabase y Estrategia de Migración Segura

### 2.1. Hallazgos de la Inspección Read-Only (`2026-12-16`)
Se inspeccionó el esquema y la base de datos conectada vía `backend-api/.env` (PostgreSQL en Supabase) sin modificar registros:

| Tabla / Consulta | Conteo | Detalle observado |
|---|---:|---|
| `sales` | `16` | Incluye ventas en estado `EMITIDA` y `ANULADA`. |
| `sale_items` | `36` | Ítems propios serializados, cuantitativos y pases de terceros. |
| `hardware_items` (`EN_GARANTIA`) | `2` | Corresponden 1:1 a las 2 garantías existentes abajo detalladas. |
| `warranty_returns` | `2` | 2 registros previos incompatibles con un borrado directo del enum `CAMBIO_EQUIPO` y la restricción `originalSaleId @unique`. |

Detalle de las **2 filas existentes** en `warranty_returns` (base de pruebas):
1. **`GAR-82A6A4`** (`id: 9b5f67ba-80d5-40cc-a4e4-bfafcf023c60`):
   - `type`: `'DEVOLUCION_DINERO'`, `refundAmount`: `5575`, `replacementSaleId`: `null`
   - `originalSaleId`: `'8c4e4f50-8fef-4b08-9590-59469407fe12'` (`B001-00000005`, `status: 'ANULADA'`)
   - `returnedHardwareItemId`: `'59ceff24-aea5-4a94-a3ea-35c841a49d98'` (N/S `1111111`, `EN_GARANTIA`).
2. **`GAR-4120EE`** (`id: adebeaad-1694-473f-97ce-a32b8423ea08`):
   - `type`: `'CAMBIO_EQUIPO'`, `originalSaleId`: `'18d06441-078f-4361-a135-24c40d796982'`, `replacementSaleId`: `'d170aa1e-a961-43aa-93f1-4e104069404b'` (`B001-00000006`)
   - `returnedHardwareItemId`: `'dd8b228c-e9a8-4a27-98c3-a8c53355cb96'` (N/S `444`, `EN_GARANTIA`).

### 2.2. Riesgos Detectados y Migración Segura (Cero Pérdida de Datos)
1. **Riesgo 1 — Eliminación de `CAMBIO_EQUIPO` del enum `WarrantyType`:**
   - Si se ejecuta `prisma db push` directamente eliminando `CAMBIO_EQUIPO` mientras existen filas con `type = 'CAMBIO_EQUIPO'` (en pruebas o producción), PostgreSQL rechaza la alteración del tipo o exige `--accept-data-loss`.
   - **Solución:** Antes de ejecutar `prisma db push`, correr en Supabase (pruebas y producción) un bloque SQL transaccional que agregue los nuevos valores al enum `WarrantyType` y convierta toda fila `'CAMBIO_EQUIPO'` a `'CAMBIO_OTRO_MODELO'` (ya que la lógica anterior anulaba la boleta original y emitía una `replacementSale`).
2. **Riesgo 2 — Backfill de `warranty_return_items` para garantías históricas:**
   - Las garantías previas tienen `returnedHardwareItemId` en `warranty_returns`, pero aún no tienen filas en la nueva tabla `warranty_return_items`.
   - **Solución:** Tras sincronizar el esquema nuevo (manteniendo temporalmente `returnedHardwareItemId String?` como columna nullable en `WarrantyReturn` durante el despliegue, o haciendo backfill en la misma ventana), ejecutar un script SQL idempotente (`INSERT ... SELECT` cuando no exista en `warranty_return_items`) que cree la fila en `warranty_return_items` para cada `WarrantyReturn` previo enlazando el `SaleItem` donde `sale_items."itemId" = warranty_returns."returnedHardwareItemId"`, `disposition = 'EN_GARANTIA'` y `resolutionStatus` derivado del estado actual de `hardware_items.status` (`'EN_GARANTIA' -> 'PENDIENTE'`, `'EN_STOCK' -> 'REINGRESO_STOCK'`, `'DE_BAJA' -> 'DE_BAJA'`).
   - En producción, inspeccionar primero `SELECT id, code, type FROM warranty_returns;` antes de ejecutar el script SQL equivalente.

### 2.3. Secuencia de Despliegue de Base de Datos (Pruebas y Producción)
1. **Respaldo previo** en Supabase (o `pg_dump`).
2. **Pre-migración SQL en Supabase** (antes de `prisma db push`):
   ```sql
   ALTER TYPE "WarrantyType" ADD VALUE IF NOT EXISTS 'CAMBIO_MISMO_MODELO';
   ALTER TYPE "WarrantyType" ADD VALUE IF NOT EXISTS 'CAMBIO_OTRO_MODELO';
   ALTER TYPE "WarrantyType" ADD VALUE IF NOT EXISTS 'CAMBIO_REGALO_OTRO_MODELO';
   ```
   *(Nota PostgreSQL: los nuevos valores de `ALTER TYPE ... ADD VALUE` deben quedar confirmados en una sentencia previa antes de usarse en `UPDATE`).*
   Luego:
   ```sql
   UPDATE warranty_returns
   SET type = 'CAMBIO_OTRO_MODELO'
   WHERE type::text = 'CAMBIO_EQUIPO';
   ```
3. **Sincronización Prisma v5.22.0:**
   - `npx prisma validate`
   - `npx prisma db push`
   - `npx prisma generate`
4. **Post-migración SQL idempotente (backfill de `warranty_return_items`):**
   - Poblar `warranty_return_items` para toda fila de `warranty_returns` que aún no tenga ítems hijos y tenga `returnedHardwareItemId` no nulo, asociando `sale_items` (`itemId = returnedHardwareItemId`) y sincronizando `resolutionStatus` con `hardware_items.status`.

---

## 3. Cambios Exactos en `backend-api/prisma/schema.prisma` (Prisma v5.22.0)

### 3.1. Enums
1. **`SaleStatus`** (extender):
   ```prisma
   enum SaleStatus {
     EMITIDA
     DEVUELTA_PARCIAL
     ANULADA
   }
   ```
2. **`WarrantyType`** (actualizar):
   ```prisma
   enum WarrantyType {
     DEVOLUCION_DINERO
     CAMBIO_MISMO_MODELO
     CAMBIO_OTRO_MODELO
     CAMBIO_REGALO_OTRO_MODELO
   }
   ```
3. **Nuevos Enums:**
   ```prisma
   enum WarrantyItemDisposition {
     EN_GARANTIA
     REINGRESO_STOCK
   }

   enum WarrantyResolutionStatus {
     NO_APLICA
     PENDIENTE
     REINGRESO_STOCK
     DE_BAJA
   }

   enum CreditNoteReasonCode {
     DEVOLUCION_TOTAL
     DEVOLUCION_POR_ITEM
   }
   ```

### 3.2. Evolución de Modelos Existentes
1. **`User`:**
   - Agregar:
     - `creditNotesIssued CreditNote[] @relation("CreditNoteIssuedBy")`
     - `warrantyItemsResolved WarrantyReturnItem[] @relation("WarrantyItemResolvedBy")`
2. **`Location`:**
   - Agregar:
     - `warrantyItemsResolved WarrantyReturnItem[] @relation("WarrantyItemResolvedLocation")`
     - `warrantyItemsReplacement WarrantyReturnItem[] @relation("WarrantyItemReplacementLocation")`
3. **`Company`:**
   - Agregar:
     - `creditNotes CreditNote[]`
     - `warrantyReturnItems WarrantyReturnItem[] @relation("WarrantyItemCompany")`
     - `warrantyReplacementItems WarrantyReturnItem[] @relation("WarrantyItemReplacementCompany")`
4. **`ProductCatalog`:**
   - Agregar:
     - `warrantyReturnItems WarrantyReturnItem[]`
5. **`HardwareItem`:**
   - Mantener `warrantyReturns WarrantyReturn[]` mientras exista `returnedHardwareItemId String?` en transición.
   - Agregar:
     - `warrantyReturnItems WarrantyReturnItem[] @relation("WarrantyItemReturnedHw")`
     - `warrantyReplacements WarrantyReturnItem[] @relation("WarrantyItemReplacementHw")`
6. **`Sale` (`@@map("sales")`):**
   - Agregar:
     - `isFreeTransfer Boolean @default(false)`
     - `freeTransferLegend String?`
     - `referenceSaleId String?`
     - `referenceSale Sale? @relation("SaleFreeTransferRef", fields: [referenceSaleId], references: [id])`
     - `freeTransferSales Sale[] @relation("SaleFreeTransferRef")`
     - `creditNotes CreditNote[] @relation("CreditNoteOriginalSale")`
     - `warrantyAsFreeTransfer WarrantyReturn? @relation("WarrantyFreeTransferSale")`
   - Cambiar `warrantyAsOriginal WarrantyReturn? @relation("WarrantyOriginalSale")` a `warrantiesAsOriginal WarrantyReturn[] @relation("WarrantyOriginalSale")` (relación `1:N` para soportar múltiples garantías parciales sobre una misma boleta).
7. **`SaleItem` (`@@map("sale_items")`):**
   - Agregar:
     - `referenceUnitValue Decimal? @db.Decimal(10, 2)`
     - `warrantyReturnItems WarrantyReturnItem[]`

### 3.3. Evolución de `WarrantyReturn` y Nuevos Modelos (`WarrantyReturnItem`, `CreditNote`)
1. **`model WarrantyReturn` (`@@map("warranty_returns")`):**
   - Quitar `@unique` de `originalSaleId` y reemplazar por `@@index([originalSaleId])`.
   - Cambiar `returnedHardwareItemId` a `String?` y relación `returnedHardwareItem HardwareItem? @relation(fields: [returnedHardwareItemId], references: [id])` (nullable para compatibilidad de lectura con las 2 filas históricas hasta completar el backfill; las nuevas garantías guardan `returnedHardwareItemId = null` y registran sus líneas en `items`).
   - Agregar:
     - `creditNoteId String? @unique`
     - `freeTransferSaleId String? @unique`
     - `creditNote CreditNote? @relation(fields: [creditNoteId], references: [id])`
     - `freeTransferSale Sale? @relation("WarrantyFreeTransferSale", fields: [freeTransferSaleId], references: [id])`
     - `items WarrantyReturnItem[]`

2. **`model WarrantyReturnItem` (`@@map("warranty_return_items")`):**
   ```prisma
   model WarrantyReturnItem {
     id                        String                   @id @default(uuid())
     warrantyReturnId          String
     saleItemId                String
     hardwareItemId            String?
     catalogId                 String?
     companyId                 String?
     descriptionSnapshot       String
     serialNumberSnapshot      String?
     quantity                  Int                      @default(1)
     unitPriceSnapshot         Decimal                  @db.Decimal(10, 2)
     isGift                    Boolean                  @default(false)
     isThirdPartyPass          Boolean                  @default(false)
     disposition               WarrantyItemDisposition
     resolutionStatus          WarrantyResolutionStatus @default(NO_APLICA)
     resolvedAt                DateTime?
     resolvedByUserId          String?
     resolvedLocationId        String?
     resolutionNotes           String?
     replacementHardwareItemId String?
     replacementSerialSnapshot String?
     replacementLocationId     String?
     replacementCompanyId      String?
     createdAt                 DateTime                 @default(now())

     warrantyReturn            WarrantyReturn           @relation(fields: [warrantyReturnId], references: [id], onDelete: Cascade)
     saleItem                  SaleItem                 @relation(fields: [saleItemId], references: [id])
     hardwareItem              HardwareItem?            @relation("WarrantyItemReturnedHw", fields: [hardwareItemId], references: [id])
     catalog                   ProductCatalog?          @relation(fields: [catalogId], references: [id])
     company                   Company?                 @relation("WarrantyItemCompany", fields: [companyId], references: [id])
     resolvedBy                User?                    @relation("WarrantyItemResolvedBy", fields: [resolvedByUserId], references: [id])
     resolvedLocation          Location?                @relation("WarrantyItemResolvedLocation", fields: [resolvedLocationId], references: [id])
     replacementHardwareItem   HardwareItem?            @relation("WarrantyItemReplacementHw", fields: [replacementHardwareItemId], references: [id])
     replacementLocation       Location?                @relation("WarrantyItemReplacementLocation", fields: [replacementLocationId], references: [id])
     replacementCompany        Company?                 @relation("WarrantyItemReplacementCompany", fields: [replacementCompanyId], references: [id])

     @@index([warrantyReturnId])
     @@index([saleItemId])
     @@index([resolutionStatus, createdAt])
     @@index([hardwareItemId])
     @@index([catalogId, companyId])
     @@map("warranty_return_items")
   }
   ```

3. **`model CreditNote` (`@@map("credit_notes")`):**
   ```prisma
   model CreditNote {
     id                String               @id @default(uuid())
     series            String               // "BC01" para Boleta, "FC01" para Factura
     correlative       Int
     creditNoteNumber  String               // Ej. "BC01-00000001"
     companyId         String
     originalSaleId    String
     reasonCode        CreditNoteReasonCode
     reasonDescription String
     taxableAmount     Decimal              @db.Decimal(10, 2)
     igvAmount         Decimal              @db.Decimal(10, 2)
     totalAmount       Decimal              @db.Decimal(10, 2)
     sunatStatus       SunatStatus          @default(PENDIENTE_ENVIO)
     sunatHash         String?
     issuedByUserId    String
     createdAt         DateTime             @default(now())

     company           Company              @relation(fields: [companyId], references: [id])
     originalSale      Sale                 @relation("CreditNoteOriginalSale", fields: [originalSaleId], references: [id])
     issuedBy          User                 @relation("CreditNoteIssuedBy", fields: [issuedByUserId], references: [id])
     warrantyReturn    WarrantyReturn?

     @@unique([companyId, series, correlative])
     @@unique([companyId, creditNoteNumber])
     @@index([originalSaleId])
     @@index([companyId, createdAt])
     @@map("credit_notes")
   }
   ```

---

## 4. Arquitectura Hexagonal Exacta en `backend-api/src/modules/sales/`

*(Regla estricta: **0 imports** de `@prisma/client`, `@nestjs/swagger` o `class-validator` dentro de `domain/` y `application/`).*

### 4.1. Estructura de Archivos del Módulo `sales`

```text
src/modules/sales/
├── sales.module.ts
├── domain/
│   ├── entities/
│   │   ├── sale.entity.ts                    [MODIFICAR: DEVUELTA_PARCIAL, isFreeTransfer, freeTransferLegend, referenceSaleId, applyReturnStatus]
│   │   ├── sale-item.entity.ts               [MODIFICAR: referenceUnitValue]
│   │   ├── warranty-return.entity.ts         [MODIFICAR: 4 modalidades, items[], creditNoteId, freeTransferSaleId, sin returnedHardwareItemId obligatorio]
│   │   ├── warranty-return-item.entity.ts    [NUEVO: entidad hija con disposition, resolutionStatus, resolve() y datos de reemplazo]
│   │   └── credit-note.entity.ts             [NUEVO: series BC01/FC01, reasonCode 06/07, cálculo IGV 18%, formatNumber]
│   ├── services/
│   │   ├── amount-in-words.util.ts           [EXISTENTE: reutilizado para Notas de Crédito]
│   │   └── sunat-payload.util.ts             [MODIFICAR: FREE_TRANSFER_LEGEND, buildCreditNoteQrPayload, resolveCreditNoteReasonLabel]
│   └── ports/out/
│       ├── sale-repository.port.ts           [MODIFICAR: updateReturnStatus(sale, tx?), findReturnedQuantitiesBySaleId(saleId, tx?)]
│       ├── warranty-repository.port.ts       [MODIFICAR: findAllByOriginalSaleId, findPendingItems, findWarrantyItemById, resolveWarrantyItem]
│       ├── credit-note-repository.port.ts    [NUEVO: CREDIT_NOTE_REPOSITORY port]
│       └── warranty-code-generator.port.ts   [EXISTENTE]
├── application/
│   ├── dto/
│   │   ├── create-sale-command.dto.ts        [MODIFICAR: soportar isFreeTransfer?, referenceSaleId?, freeTransferLegend?, referenceUnitValue?]
│   │   ├── sale-response.dto.ts              [MODIFICAR: returnedQuantity, remainingQuantity por ítem; isFreeTransfer, freeTransferLegend, referenceSaleId, warranties[], creditNotes[]]
│   │   ├── receipt-response.dto.ts           [MODIFICAR: isFreeTransfer, freeTransferLegend, referenceReceiptNumber, referenceUnitValue por ítem]
│   │   ├── create-warranty-command.dto.ts    [MODIFICAR: items[] con saleItemId, quantity, disposition, replacementHardwareItemId?, replacementLocationId?, replacementCompanyId?; freeTransferSale?]
│   │   ├── query-warranties.dto.ts           [EXISTENTE]
│   │   ├── query-pending-warranty-items.dto.ts [NUEVO]
│   │   ├── query-credit-notes.dto.ts         [NUEVO]
│   │   ├── resolve-warranty-item-command.dto.ts [MODIFICAR: locationId?, notes]
│   │   ├── warranty-response.dto.ts          [MODIFICAR: items[], creditNote?, freeTransferSale?, replacementSale?]
│   │   ├── warranty-act-response.dto.ts      [NUEVO: payload estructurado para imprimir Acta de Garantía / Canje]
│   │   ├── pending-warranty-item-response.dto.ts [NUEVO]
│   │   └── credit-note-response.dto.ts       [NUEVO: CreditNoteSummaryDto y CreditNoteReceiptResponseDto]
│   └── use-cases/
│       ├── create-sale.use-case.ts           [MODIFICAR: permitir unitPrice = 0 cuando isFreeTransfer === true; calcular totales en 0.00]
│       ├── get-sale-detail.use-case.ts       [MODIFICAR: enriquecer returnedQuantity, remainingQuantity, warranties y creditNotes]
│       ├── get-sale-receipt.use-case.ts      [MODIFICAR: emitir payload de Transferencia Gratuita si sale.isFreeTransfer]
│       ├── create-warranty.use-case.ts       [MODIFICAR: orquestación atómica de las 4 modalidades]
│       ├── get-warranties.use-case.ts        [MODIFICAR: retornar items[], creditNote y documentos vinculados]
│       ├── get-warranty-act.use-case.ts      [NUEVO: GET /sales/warranties/:id/act]
│       ├── get-pending-warranty-items.use-case.ts [NUEVO: GET /sales/warranties/pending-items]
│       ├── resolve-warranty-item.use-case.ts [MODIFICAR: resolver WarrantyReturnItem serie o cantidad sin alterar lastInboundAt ni purchasePrice]
│       ├── get-credit-notes.use-case.ts      [NUEVO: GET /sales/credit-notes]
│       └── get-credit-note-receipt.use-case.ts [NUEVO: GET /sales/credit-notes/:id/receipt]
└── infrastructure/
    └── adapters/
        ├── in/http/
        │   ├── sales.controller.ts           [MODIFICAR: nuevas rutas estáticas antes de :id]
        │   └── dto/
        │       ├── create-warranty.http-dto.ts      [MODIFICAR: nested WarrantyReturnItemInputHttpDto y FreeTransferSaleHttpDto]
        │       ├── query-pending-warranty-items.http-dto.ts [NUEVO]
        │       └── query-credit-notes.http-dto.ts   [NUEVO]
        └── out/persistence/
            ├── sale.mapper.ts                [MODIFICAR: mapear isFreeTransfer, freeTransferLegend, referenceSaleId, referenceUnitValue]
            ├── prisma-sale.repository.ts     [MODIFICAR: updateReturnStatus, agregación de returnedQuantity, filter DEVUELTA_PARCIAL]
            ├── warranty.mapper.ts            [MODIFICAR: mapear items[], creditNote, freeTransferSale]
            ├── prisma-warranty.repository.ts [MODIFICAR: findAllByOriginalSaleId, findPendingItems (serie+cantidad), resolveWarrantyItem]
            ├── credit-note.mapper.ts         [NUEVO]
            └── prisma-credit-note.repository.ts [NUEVO]
```

### 4.2. Reglas de Dominio Puras (`domain/`)
1. **`CreditNoteEntity` (`credit-note.entity.ts`):**
   - `static resolveSeries(originalReceiptType: 'BOLETA' | 'FACTURA')`: `'BOLETA' -> 'BC01'`, `'FACTURA' -> 'FC01'`. Lanza error si se intenta crear sobre `'NOTA_VENTA'`.
   - `static resolveSunatReasonCode(reasonCode)`: `'DEVOLUCION_TOTAL' -> '06'`, `'DEVOLUCION_POR_ITEM' -> '07'`.
   - `static create(...)`: calcula `totalAmount = Number(props.totalAmount.toFixed(2))` (`> 0`), `taxableAmount = Number((totalAmount / 1.18).toFixed(2))`, `igvAmount = Number((totalAmount - taxableAmount).toFixed(2))`, genera `creditNoteNumber = ${series}-${String(correlative).padStart(8, '0')}`.
2. **`WarrantyReturnItemEntity` (`warranty-return-item.entity.ts`):**
   - Si `disposition === 'EN_GARANTIA'`: `resolutionStatus = 'PENDIENTE'` (excepto pases de terceros que no controlan stock propio, para los cuales `resolutionStatus = 'NO_APLICA'` o se prohíbe `EN_GARANTIA` si es pase de tercero; en la regla de negocio los pases de terceros son solo para devolución de dinero/trazabilidad sin stock propio).
   - Si `disposition === 'REINGRESO_STOCK'`: `resolutionStatus = 'NO_APLICA'`.
   - `resolve(resolution: 'REINGRESO_STOCK' | 'DE_BAJA', userId: string, locationId: string | null, notes: string)`: valida `resolutionStatus === 'PENDIENTE'`, valida `notes.trim().length > 0` y si `resolution === 'REINGRESO_STOCK'` exige `locationId`.
3. **`WarrantyReturnEntity` (`warranty-return.entity.ts`):**
   - Valida `items.length >= 1` y `reason.trim().length > 0`.
   - Calcula `refundAmount` y `extraChargedAmount` según modalidad:
     - `DEVOLUCION_DINERO`: requiere al menos 1 ítem con `!isGift`; `refundAmount = sum(item.quantity * item.unitPriceSnapshot)` solo de ítems `!isGift`; `extraChargedAmount = 0`.
     - `CAMBIO_MISMO_MODELO`: `refundAmount = 0`, `extraChargedAmount = 0`; exige `items.every(i => i.disposition === 'EN_GARANTIA')`.
     - `CAMBIO_OTRO_MODELO`: requiere al menos 1 ítem con `!isGift` y `replacementSaleId`; `returnedPaidAmount = sum(!isGift)`; `extraChargedAmount = max(0, replacementTotal - returnedPaidAmount)`; `refundAmount = max(0, returnedPaidAmount - replacementTotal)`.
     - `CAMBIO_REGALO_OTRO_MODELO`: requiere al menos 1 ítem con `isGift === true` y ninguno con `!isGift` en `EN_GARANTIA` (o valida que sea cambio de regalo), requiere `freeTransferSaleId`; `refundAmount = 0`, `extraChargedAmount = 0`.
4. **`SaleEntity` (`sale.entity.ts`) y `SaleItemEntity` (`sale-item.entity.ts`):**
   - `SaleEntity.calculateTaxBreakdown(items, isFreeTransfer)`: si `isFreeTransfer === true`, retorna `{ totalAmount: 0, taxableAmount: 0, igvAmount: 0 }`.
   - `SaleEntity.applyReturnStatus(nextStatus: 'DEVUELTA_PARCIAL' | 'ANULADA', reason: string, userId: string)`: permite transición desde `EMITIDA` o `DEVUELTA_PARCIAL` (bloquea si ya está `ANULADA`).
   - `SaleItemEntity`: permite `referenceUnitValue?: number | null` (`>= 0` si presente) para líneas de transferencia gratuita (`isGift: true, unitPrice: 0`).

### 4.3. Rutas en `SalesController` (Orden estricto antes de `:id`)
- `POST /sales/warranties` (`ADMIN`, `ENCARGADO_ALMACEN`)
- `GET /sales/warranties` (`ADMIN`, `ENCARGADO_ALMACEN`, `VENDEDOR`, `TECNICO`)
- `GET /sales/warranties/pending-items` (`ADMIN`, `ENCARGADO_ALMACEN`)
- `PATCH /sales/warranties/pending-items/:warrantyReturnItemId/resolve` (`ADMIN`, `ENCARGADO_ALMACEN`) — *(Nota: mantener temporalmente o redirigir `PATCH /sales/warranties/items/:hardwareItemId/resolve` si algún test/cliente antiguo lo llama, o documentar el reemplazo limpio por `:warrantyReturnItemId` en `API_CONTRACTS.md`)*
- `GET /sales/warranties/:id/act` (`ADMIN`, `ENCARGADO_ALMACEN`, `VENDEDOR`, `TECNICO`, con `ParseUUIDPipe`)
- `GET /sales/credit-notes` (`ADMIN`, `ENCARGADO_ALMACEN`, `VENDEDOR`, `TECNICO`)
- `GET /sales/credit-notes/:id/receipt` (`ADMIN`, `ENCARGADO_ALMACEN`, `VENDEDOR`, `TECNICO`, con `ParseUUIDPipe`)
- `GET /sales/:id/receipt` y `GET /sales/:id` al final del controlador.

---

## 5. Flujo Transaccional Atómico (`TransactionManagerPort`)

### 5.1. Reglas Base Compartidas en `CreateWarrantyUseCase` (Pre-validación + Dentro de `tx`)
1. **Validación previa (`validateAndPrefetchContext`):**
   - Verificar rol `ADMIN` o `ENCARGADO_ALMACEN`, `reason` no vacío, `dto.items.length >= 1` sin `saleItemId` duplicados.
   - Cargar `warrantyLocation` (`active === true`).
   - Si `type === 'CAMBIO_OTRO_MODELO'`: validar `dto.replacementSale` y pre-cargar contexto con `createSaleUseCase.validateAndPrefetchContext(dto.replacementSale)`.
   - Si `type === 'CAMBIO_REGALO_OTRO_MODELO'`: construir DTO de venta gratuita (`isFreeTransfer: true`, `referenceSaleId`, `freeTransferLegend`, líneas con `isGift: true`, `unitPrice: 0`, `referenceUnitValue`, `observation` prellenada) y pre-cargar con `createSaleUseCase.validateAndPrefetchContext(...)`.
2. **Dentro de `transactionManager.runInTransaction(async (tx) => ...)`:**
   - Cargar `originalSale = await saleRepository.findById(dto.originalSaleId, tx)` y `previousWarranties = await warrantyRepository.findAllByOriginalSaleId(dto.originalSaleId, tx)`.
   - Validar `originalSale.status !== 'ANULADA'`.
   - Calcular para cada `SaleItem` de `originalSale`:
     - `returnedQtyMap`: suma de `wItem.quantity` de todas las `previousWarranties`.
     - `remainingQuantity = saleItem.quantity - (returnedQtyMap.get(saleItem.id) ?? 0)`.
   - Validar por cada ítem solicitado en `dto.items`:
     - Pertenece a `originalSale.items`, `1 <= reqItem.quantity <= remainingQuantity`.
     - Si `saleItem.itemId` existe (serializado), `reqItem.quantity` debe ser `1` y `HardwareItem.status === 'VENDIDO'`.
     - Si `saleItem.isThirdPartyPass`: no toca `HardwareItem` ni `QuantityStock`; su `disposition` no genera `PENDIENTE` en almacén propio (`resolutionStatus = 'NO_APLICA'`).
   - **Calcular estado resultante del comprobante original (Total vs Parcial):**
     - Solo para modalidades que afectan la venta original (`DEVOLUCION_DINERO` y `CAMBIO_OTRO_MODELO`):
       - Calcular `remainingPaidAfter = sum` de `(remainingQuantity - reqQtyIfSelected)` sobre todas las líneas pagadas (`!saleItem.isGift`) de `originalSale`.
       - Si `remainingPaidAfter === 0`: `nextSaleStatus = 'ANULADA'`, `creditNoteReason = 'DEVOLUCION_TOTAL'` (SUNAT `06`).
       - Si `remainingPaidAfter > 0`: `nextSaleStatus = 'DEVUELTA_PARCIAL'`, `creditNoteReason = 'DEVOLUCION_POR_ITEM'` (SUNAT `07`).
   - **Movimientos físicos sobre los ítems devueltos (compartido por las 4 modalidades):**
     - Si `!saleItem.isThirdPartyPass`:
       - **`disposition === 'EN_GARANTIA'`:**
         - Serializado (`saleItem.itemId`): `hw.markInWarranty(warrantyLocation.id)` $\rightarrow$ `hardwareItemRepository.update(..., tx)`. **No** suma a `QuantityStock`.
         - Cuantitativo (`!saleItem.itemId`): solo registra el `WarrantyReturnItem` con `resolutionStatus = 'PENDIENTE'` (sin sumar a `QuantityStock`).
       - **`disposition === 'REINGRESO_STOCK'`:**
         - Serializado: `hw.returnToStockFromSale(warrantyLocation.id)` $\rightarrow$ `EN_STOCK` en `warrantyLocation.id`, y `quantityStockRepository.upsert(hw.catalogId, warrantyLocation.id, hw.companyId, 1, hw.purchasePrice ?? undefined, tx)` *(sin `markInbound`, preservando `lastInboundAt` y `purchasePrice`)*.
         - Cuantitativo: resolver `targetCompanyId` desde `quantityStockRepository.findById(saleItem.quantityStockId, tx)?.companyId ?? originalSale.companyId` y ejecutar `quantityStockRepository.upsert(saleItem.catalogId, warrantyLocation.id, targetCompanyId, reqItem.quantity, undefined, tx)` *(sin `markInbound` y con `purchasePrice = undefined` para no alterar `lastInboundAt` ni `purchasePrice`)*.

### 5.2. Comportamiento Específico por Modalidad dentro de `tx`
1. **Modalidad 1 — `DEVOLUCION_DINERO`:**
   - Exige al menos 1 ítem seleccionado con `!saleItem.isGift`. Prohíbe `replacementSale` y `freeTransferSale`.
   - `returnedPaidAmount = sum(reqItem.quantity * saleItem.unitPrice)` solo donde `!saleItem.isGift` (regalos aportan `0.00`).
   - Actualizar `originalSale` con `applyReturnStatus(nextSaleStatus, ...)` vía `saleRepository.updateReturnStatus(...)`.
   - Si `originalSale.receiptType !== 'NOTA_VENTA'`: obtener correlativo `creditNoteRepository.findNextCorrelative(originalSale.companyId, series, tx)` (`BC01` o `FC01`), generar `sunatHash` y crear `CreditNote` (`06` o `07`) por `returnedPaidAmount`.
   - Guardar `WarrantyReturn` + `WarrantyReturnItem[]` vinculados a `creditNoteId`.

2. **Modalidad 2 — `CAMBIO_MISMO_MODELO`:**
   - **No** modifica `originalSale.status` ni emite `CreditNote`.
   - Exige `disposition === 'EN_GARANTIA'` en todos los ítems (no permite `isThirdPartyPass`).
   - Por cada ítem devuelto:
     - **Si es serializado (`saleItem.itemId`):** exige `reqItem.replacementHardwareItemId`; carga `repHw` dentro de `tx`, valida `repHw.status === 'EN_STOCK'`, `repHw.catalogId === saleItem.catalogId`, `repHw.locationId === (reqItem.replacementLocationId ?? warrantyLocation.id)` y que no se repita en el mismo lote; pasa `repHw.markSold()` y ejecuta `quantityStockRepository.upsert(repHw.catalogId, repHw.locationId, repHw.companyId, -1, undefined, tx)`. Guarda `replacementHardwareItemId`, `replacementSerialSnapshot`, `replacementLocationId`, `replacementCompanyId` en `WarrantyReturnItem`.
     - **Si es cuantitativo (`!saleItem.itemId`):** exige `replacementLocationId` (default `warrantyLocation.id`) y resuelve `replacementCompanyId` (desde el input o `saleItem.quantityStockId`); ejecuta `quantityStockRepository.upsert(saleItem.catalogId, repLocationId, repCompanyId, -reqItem.quantity, undefined, tx)`.
   - `refundAmount = 0`, `extraChargedAmount = 0`. Guarda `WarrantyReturn` + `WarrantyReturnItem[]`.

3. **Modalidad 3 — `CAMBIO_OTRO_MODELO`:**
   - Exige al menos 1 ítem seleccionado con `!saleItem.isGift` y `dto.replacementSale`.
   - `returnedPaidAmount = sum(reqItem.quantity * saleItem.unitPrice)` solo donde `!saleItem.isGift`.
   - Actualiza `originalSale.status` (`ANULADA` o `DEVUELTA_PARCIAL`) y emite `CreditNote` (`BC01`/`FC01`, `06`/`07`) si `originalSale.receiptType !== 'NOTA_VENTA'`.
   - Ejecuta `createSaleUseCase.executeWithinTransaction(tx, dto.replacementSale, user.id, originalSale.id, replacementPrefetched)`.
   - Calcula `extraChargedAmount = max(0, replacementTotal - returnedPaidAmount)` y `refundAmount = max(0, returnedPaidAmount - replacementTotal)`.
   - Guarda `WarrantyReturn` vinculando `creditNoteId` y `replacementSaleId`.

4. **Modalidad 4 — `CAMBIO_REGALO_OTRO_MODELO`:**
   - Exige al menos 1 ítem seleccionado con `saleItem.isGift === true` y `dto.freeTransferItems` (al menos 1 producto de reemplazo con su `referenceUnitValue > 0`).
   - **No** modifica `originalSale.status` ni emite `CreditNote`.
   - Construye la orden de venta gratuita con `isFreeTransfer = true`, `referenceSaleId = originalSale.id`, `freeTransferLegend = 'TRANSFERENCIA GRATUITA DE UN BIEN Y/O SERVICIO PRESTADO GRATUITAMENTE'`, `receiptType = originalSale.receiptType`, `companyId = dto.freeTransferCompanyId ?? originalSale.companyId`, `observation` prellenada (`"Reemplazo por garantía de obsequio correspondiente al comprobante <receiptNumber>"`), líneas con `isGift: true`, `unitPrice: 0` y `referenceUnitValue`.
   - En `CreateSaleUseCase.executeWithinTransaction`: cuando `dto.isFreeTransfer === true`, permite `unitPrice === 0` con `isGift: true`, descuenta stock normal de `HardwareItem`/`QuantityStock`, genera correlativo normal de la serie correspondiente y calcula `taxableAmount = 0`, `igvAmount = 0`, `totalAmount = 0`.
   - `refundAmount = 0`, `extraChargedAmount = 0`. Guarda `WarrantyReturn` vinculando `freeTransferSaleId`.

### 5.3. Resolución Unificada de Ítems en Garantía (`ResolveWarrantyItemUseCase`)
- Recibe `warrantyReturnItemId`, `resolution` (`REINGRESO_STOCK` | `DE_BAJA`), `locationId?`, `notes`.
- Dentro de `tx`:
  1. Busca `WarrantyReturnItem` por `id`; exige `resolutionStatus === 'PENDIENTE'` y `disposition === 'EN_GARANTIA'`.
  2. Si `resolution === 'REINGRESO_STOCK'`:
     - Exige `locationId` activo.
     - **Si `item.hardwareItemId` existe (serializado):** carga `hw`, aplica `hw.resolveWarranty('REINGRESO_STOCK', locationId)` (`status = 'EN_STOCK'`), actualiza `HardwareItem` y ejecuta:
       `quantityStockRepository.upsert(hw.catalogId, locationId, hw.companyId, 1, hw.purchasePrice ?? undefined, tx)`
       *(sin `markInbound`: `PrismaQuantityStockRepository.upsert` mantiene intactos `lastInboundAt` y el `purchasePrice` del lote si `hw.purchasePrice` fuera `null`)*.
     - **Si `item.hardwareItemId` es `null` (cuantitativo):** exige `item.catalogId` y `targetCompanyId = item.companyId ?? originalSale.companyId`; ejecuta:
       `quantityStockRepository.upsert(item.catalogId, locationId, targetCompanyId, item.quantity, undefined, tx)`
       *(con `purchasePrice = undefined` y sin `options.markInbound`: garantiza en `PrismaQuantityStockRepository.upsert` que ni `lastInboundAt` ni `purchasePrice` se sobrescriban)*.
  3. Si `resolution === 'DE_BAJA'`:
     - **Si es serializado:** `hw.resolveWarranty('DE_BAJA')` (`status = 'DE_BAJA'`) sin tocar `QuantityStock`.
     - **Si es cuantitativo:** solo actualiza el estado del `WarrantyReturnItem` a `DE_BAJA` sin tocar `QuantityStock`.
  4. Actualiza `WarrantyReturnItem` (`resolutionStatus`, `resolvedAt`, `resolvedByUserId`, `resolvedLocationId`, `resolutionNotes`).
  5. Registra `WARRANTY_ITEM_RESOLVED` en `AuditLogPort` incluyendo `warrantyReturnItemId`, `hardwareItemId`, `serialNumber`, `catalogId`, `quantity`, `resolution`, `locationId` y `notes` para mantener íntegra la hoja de vida (`GetHardwareLifecycleUseCase`).

---

## 6. Archivos Exactos en `frontend-web` a Crear o Refactorizar

### 6.1. Modelos, Servicios y Rutas
| Archivo | Acción | Responsabilidad |
|---|---|---|
| `src/modules/sales/models.ts` | Modificar | Agregar `DEVUELTA_PARCIAL` a `SaleStatus`; actualizar `WarrantyType` a las 4 modalidades; agregar `WarrantyItemDisposition`, `WarrantyResolutionStatus`, `CreditNoteReasonCode`, `returnedQuantity`/`remainingQuantity`/`referenceUnitValue` en `SaleItem`, `WarrantyReturnItemRecord`, `PendingWarrantyItem`, `CreditNoteSummary`, `CreditNoteReceipt`, `WarrantyActResponse`, `isFreeTransfer`/`freeTransferLegend`/`referenceSaleId` en `ReceiptResponse` y `SaleDetail`. |
| `src/modules/sales/services/warrantyService.ts` | Modificar | Agregar `getWarrantyAct(id)`, `listPendingWarrantyItems(query)`, `resolvePendingWarrantyItem(warrantyReturnItemId, payload)`, `listCreditNotes(query)`, `getCreditNoteReceipt(id)`. |
| `src/router/routes.ts` y `src/router/index.tsx` | Modificar | Registrar rutas de impresión/vista previa de documentos de garantía y notas de crédito (ej. `/sales/warranties/:id/act`, `/sales/credit-notes/:id`) respetando `ProtectedRoute` y `SALES_VIEW_ROLES` / `SALES_MANAGEMENT_ROLES`. |

### 6.2. Componentes de Garantías y Documentos Imprimibles (`src/modules/sales/components/`)
| Archivo | Acción | Responsabilidad |
|---|---|---|
| `WarrantyCreatePanel.tsx` | Refactorizar | Eliminar por completo el selector *"Equipo serializado devuelto"*. Permitir buscar el comprobante por número o serie de equipo; mostrar las **4 modalidades** en lenguaje de negocio (*Devolución de dinero*, *Cambio por el mismo modelo*, *Cambio por otro modelo*, *Cambio de regalo por otro modelo*); renderizar una **única lista** de todos los productos del comprobante con `remainingQuantity > 0` (mostrando badge `Regalo`, serie si aplica, precio, unidades disponibles, control numérico si `remainingQuantity > 1` y selector simple `En garantía (Falla)` / `Regresa a stock normal (Sano)` — preseleccionando `Regresa a stock normal (Sano)` cuando se marque un regalo dentro de una devolución de dinero); subpaneles para reemplazo mismo modelo, nueva venta en cambio por otro modelo y transferencia gratuita de regalo; resumen en vivo de montos y documentos que se emitirán. |
| `WarrantyPendingItemsPanel.tsx` *(reemplaza/refactoriza `WarrantyPendingUnitsPanel.tsx`)* | Refactorizar / Reemplazar | Bandeja unificada **Productos en garantía** (`GET /sales/warranties/pending-items`) que muestra en una sola tabla equipos con serie y productos por cantidad en estado `PENDIENTE` (con filtros por sede, estado y búsqueda), permitiendo **Reingresar a stock** (eligiendo sede destino) o **Dar de baja** con notas. |
| `WarrantyActView.tsx` | Crear | Vista previa e impresión limpia (`print:`) del **Acta de Garantía / Canje (`GAR-XXXXXX`)** en español natural de tienda, detallando comprobante original, modalidad, productos recibidos con su destino, productos de reemplazo entregados (con series si aplica) y montos de devolución/diferencia. |
| `CreditNoteReceiptView.tsx` | Crear | Vista previa e impresión térmica (`print:`) de **Nota de Crédito Electrónica (`BC01` / `FC01`)** SUNAT-ready: datos de empresa emisora, código SUNAT `06` / `07`, comprobante que modifica, detalle de ítems devueltos, `OP. GRAVADAS`, `IGV (18%)`, `TOTAL`, monto en letras y `QR SUNAT`. |
| `SaleReceiptView.tsx` | Modificar | Soportar `receipt.isFreeTransfer === true`: mostrar etiqueta de operación gratuita, leyenda SUNAT obligatoria (`TRANSFERENCIA GRATUITA DE UN BIEN Y/O SERVICIO PRESTADO GRATUITAMENTE`), referencia al comprobante original, valor referencial por producto (`Val. Ref.: S/ XX.XX`) y totales en `S/ 0.00`. |

### 6.3. Páginas y Pruebas (`src/modules/sales/pages/` y tests)
| Archivo | Acción | Responsabilidad |
|---|---|---|
| `WarrantiesPage.tsx` | Modificar | Actualizar filtros/tabla para las 4 modalidades, mostrar listado de ítems devueltos por garantía, enlaces directos para ver/imprimir **Acta de Garantía**, **Nota de Crédito** y **Comprobante de Transferencia Gratuita**, e integrar la bandeja unificada `WarrantyPendingItemsPanel`. |
| `WarrantyDocumentPage.tsx` / `CreditNoteDetailPage.tsx` | Crear | Páginas contenedoras para abrir e imprimir el **Acta de Garantía** y la **Nota de Crédito** en vista limpia para impresora térmica (ocultando barra/menú al imprimir igual que `SaleDetailPage`). |
| `SaleDetailPage.tsx` | Modificar | Mostrar estado `Devuelta parcial` (`warning`), cantidad devuelta/restante por línea, leyenda de transferencia gratuita si aplica y bloque de garantías / notas de crédito asociadas al comprobante. |
| `WarrantiesPage.test.tsx`, `SaleDetailPage.test.tsx`, `WarrantyCreatePanel.test.tsx` (nuevo) | Modificar / Crear | Cubrir selección unificada (serie + cantidad + regalo), las 4 modalidades, resumen en vivo, bandeja unificada y renderizado imprimible de Acta, Nota de Crédito y Transferencia Gratuita. |

---

## 7. Criterios de Verificación Final
1. **Base de datos:** Migración SQL + `prisma validate` + `prisma db push` + `prisma generate` sin pérdida de las 2 garantías previas ni desincronización de `QuantityStock`.
2. **Pureza hexagonal:** `0` imports de `@prisma/client`, `@nestjs/swagger` o `class-validator` en `backend-api/src/modules/sales/domain/` y `application/`.
3. **Pruebas y compilación Backend:** `npm test` (incluyendo pruebas unitarias nuevas para las 4 modalidades, `CreditNote`, transferencia gratuita y resolución unificada), `npm run lint` (`0` warnings/errors), `npm run build` (`0` errores) y Swagger operativo en `/api`.
4. **Pruebas y compilación Frontend:** `npm test -- --run`, `npm run lint`, `npm run build` (`tsc -b && vite build`) con `0` errores.
5. **Documentación contractual:** Actualizar `@specs/API_CONTRACTS.md` con todos los endpoints nuevos/actualizados de Fase 3.2.
