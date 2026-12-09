# Plan Técnico — Fase 3: Módulo de Ventas, Garantías (POS), Pases de Terceros y Ajustes de Catálogo

## 1. Resumen Ejecutivo y Alcance
El objetivo de la Fase 3 es implementar el **Módulo de Ventas y Garantías (`sales`)** centralizado en el **Encargado de Almacén** (`ENCARGADO_ALMACEN`) y el **Administrador** (`ADMIN`), junto con las adaptaciones necesarias en `companies`, `catalog` y `hardware-items`, y la reconciliación de datos en Supabase.

Este plan se rige estrictamente por `@specs/CONSTITUTION.md` y `@specs/fase_3_ventas_garantias_pos/spec.md`:
- **Arquitectura Monolito Modular Hexagonal estricta:** `domain/` y `application/` 100% libres de imports de `@prisma/client`, `@nestjs/swagger` o adaptadores concretos.
- **Prisma v5 (`5.22.0`):** Prohibido actualizar de versión.
- **Integridad transaccional (`TransactionManagerPort`):** Todas las operaciones multi-tabla (emisión de venta + descuento multi-ubicación, emisión de garantía + anulación + cambio por equipo, resolución de garantía) se ejecutan en una única transacción atómica.
- **Aislamiento modular:** `SalesModule` nunca importa repositorios Prisma concretos de otros módulos; consume únicamente los **Puertos de Dominio** exportados por `LocationsModule`, `CompaniesModule`, `UsersModule`, `CatalogModule`, `HardwareItemsModule`, `QuantityStockModule`, `PrismaModule` (`TRANSACTION_MANAGER_PORT`) y `AuditLogsModule` (`AUDIT_LOG_PORT`).
- **Alcance documental:** Al completar la implementación, actualizar `@specs/API_CONTRACTS.md` y `@specs/fase_1_6_auditoria_refactor_inventario/FRONTEND_HANDOFF.md` sin alterar `frontend-web`.

---

## 2. Auditoría de Datos Actuales en Supabase y Plan de Reconciliación

Durante la fase de análisis se ejecutó una inspección de solo lectura directamente contra la base de datos PostgreSQL en Supabase (`2026-12-09`) con los siguientes hallazgos:

### 2.1. Estado General de Tablas
| Tabla / Entidad | Conteo Actual | Observación |
|---|---|---|
| `sales` | `0` | Sin registros heredados; la evolución del modelo `Sale` no requiere migración de datos previos. |
| `sale_items` | `0` | Sin registros heredados; la evolución de `SaleItem` no afecta registros existentes. |
| `companies` | `2` | Empresas activas listas para recibir `phone` y `receiptTerms` opcionales. |
| `locations` | `5` | Sedes existentes (`Almacén Central` y puestos). |
| `users` | `8` | Colaboradores existentes (`ADMIN`, `ENCARGADO_ALMACEN`, `VENDEDOR`, `TECNICO`). |
| `product_catalog` | `14` activos / `2` inactivos | Ideal para validar el ordenamiento activos arriba / inactivos abajo en `GET /catalog`. |
| `hardware_items` | `26` `EN_STOCK` / `6` `DE_BAJA` | Total `32` registros; `10` grupos únicos `(catalogId, locationId, companyId)` en estado `EN_STOCK`. |

### 2.2. Auditoría de Sincronización `HardwareItem` vs `QuantityStock`
- De los **10 grupos** `(catalogId, locationId, companyId)` de `HardwareItem` con `status = 'EN_STOCK'`:
  - **8 grupos** coinciden 1:1 con `quantity_stocks` (`qtyMismatch = 0`, `serializedQsWithoutHw = 0`, `quantity < 0` = `0`).
  - **2 grupos desincronizados (`missingInQs`)** corresponden al producto `ProductCatalog` `b6f0c590-c2e1-47c3-9964-01d361400111` (`SKU: 874598`, `asus tuf f16`, `isSerialized: true`), ingresados el `2026-11-20` antes de la unificación de `QuantityStock` en Fase 1.5/1.6:
    1. `locationId`: `44b6b4ff-0f4d-48ee-b119-8ae66e48e32e` (`Puesto 105 - Mercadillo Bolognesi`), `companyId`: `10bd5ae0-ad2f-449a-93e3-69bd3f012724` (`Mundo Portátil S.A.C.`): **2 unidades** `EN_STOCK` (`MP-20261120-7D47FF`, `MP-20261120-FC8BE3`), **0 filas** en `quantity_stocks`.
    2. `locationId`: `9547ad29-dfdf-493b-a362-56e43835f9b3` (`Puesto 102 - Mercadillo Bolognesi`), `companyId`: `10bd5ae0-ad2f-449a-93e3-69bd3f012724` (`Mundo Portátil S.A.C.`): **1 unidad** `EN_STOCK` (`MP-20261120-AD04D9`), **0 filas** en `quantity_stocks`.

### 2.3. Estrategia de Reconciliación Idempotente en Supabase
Antes de habilitar las ventas en producción/staging, se ejecutará un script idempotente de reconciliación (vía SQL o Prisma en transacción) que:
1. Agrupe `hardware_items` con `status = 'EN_STOCK'` por `(catalog_id, location_id, company_id)` contando unidades reales (`COUNT(*)`).
2. Ejecute un `INSERT INTO quantity_stocks ... ON CONFLICT (catalog_id, location_id, company_id) DO UPDATE SET quantity = EXCLUDED.quantity` únicamente cuando la fila falte o difiera del conteo real, preservando `last_inbound_at` si ya existe y usando `MIN(created_at)` de los ítems para filas nuevas.
3. Re-ejecute la auditoría comprobando `missingInQs = []`, `qtyMismatch = []` y `serializedQsWithoutHw = []`.

---

## 3. Cambios en Base de Datos (`prisma/schema.prisma`)

### 3.1. Nuevos Enums
- `ReceiptType`: `BOLETA`, `FACTURA`, `NOTA_VENTA`
- `SaleStatus`: `EMITIDA`, `ANULADA`
- `CustomerDocType`: `SIN_DOC`, `DNI`, `RUC`
- `SunatStatus`: `PENDIENTE_ENVIO`, `NO_APLICA`, `ACEPTADO_SIMULADO`
- `WarrantyType`: `DEVOLUCION_DINERO`, `CAMBIO_EQUIPO`

### 3.2. Evolución de Modelos Existentes
1. **`Company`:**
   - Agregar `phone String?` y `receiptTerms String?`.
   - Agregar relación inversa `sales Sale[]`.
2. **`User`:**
   - Agregar relaciones inversas:
     - `salesAsSeller Sale[] @relation("SaleSeller")`
     - `salesRegistered Sale[] @relation("SaleRegisteredBy")`
     - `salesVoided Sale[] @relation("SaleVoidedBy")`
     - `warrantiesProcessed WarrantyReturn[] @relation("WarrantyProcessedBy")`
3. **`Location`:**
   - Agregar relaciones inversas:
     - `sales Sale[] @relation("SaleLocation")`
     - `saleItemsSource SaleItem[] @relation("SaleItemSourceLocation")`
     - `warranties WarrantyReturn[] @relation("WarrantyLocation")`
4. **`ProductCatalog`:**
   - Agregar relación inversa `saleItems SaleItem[]`.
5. **`HardwareItem`:**
   - Agregar relación inversa `warrantyReturns WarrantyReturn[]`.

### 3.3. Evolución de `Sale`, `SaleItem` y Nuevo Modelo `WarrantyReturn`
1. **`model Sale` (`@@map("sales")`):**
   - Reemplazar los campos placeholder iniciales (`cashierUserId`, `entryMethod`, `isSynced`, dado que `sales` tiene `0` registros) por la estructura definitiva de Fase 3:
     - `id String @id @default(uuid())`
     - `receiptType ReceiptType`
     - `series String` (`B001`, `F001`, `NV01`)
     - `correlative Int` (secuencial por `(companyId, series)`)
     - `receiptNumber String @unique` (ej. `B001-00000001`)
     - `companyId String`
     - `locationId String`
     - `sellerUserId String`
     - `registeredByUserId String`
     - `customerDocType CustomerDocType @default(SIN_DOC)`
     - `customerDocNumber String?`
     - `customerName String`
     - `customerAddress String?`
     - `paymentCondition String @default("CONTADO")`
     - `observation String?`
     - `taxableAmount Decimal @db.Decimal(10, 2)`
     - `igvAmount Decimal @db.Decimal(10, 2)`
     - `totalAmount Decimal @db.Decimal(10, 2)`
     - `paymentMethod PaymentMethod @default(EFECTIVO)`
     - `paymentBreakdown Json?`
     - `status SaleStatus @default(EMITIDA)`
     - `sunatStatus SunatStatus @default(PENDIENTE_ENVIO)`
     - `sunatHash String?`
     - `originalSaleId String?`
     - `voidReason String?`
     - `voidedAt DateTime?`
     - `voidedByUserId String?`
     - `createdAt DateTime @default(now())`
     - `updatedAt DateTime @updatedAt`
   - Relaciones: `company`, `location`, `seller`, `registeredBy`, `voidedBy`, `originalSale` / `replacementSales` (`@relation("SaleReplacementChain")`), `items SaleItem[]`, `warrantyAsOriginal WarrantyReturn? @relation("WarrantyOriginalSale")`, `warrantyAsReplacement WarrantyReturn? @relation("WarrantyReplacementSale")`.
   - Restricciones e índices: `@@unique([companyId, series, correlative])`, `@@index([companyId, createdAt])`, `@@index([locationId, createdAt])`, `@@index([sellerUserId])`, `@@index([status])`, `@@index([customerDocNumber])`.

2. **`model SaleItem` (`@@map("sale_items")`):**
   - `id String @id @default(uuid())`
   - `saleId String`
   - `sourceLocationId String?` (obligatorio en líneas propias; `null` en pases de terceros)
   - `itemId String?` (FK `HardwareItem` para serializados propios)
   - `quantityStockId String?` (FK `QuantityStock` para cuantitativos propios)
   - `catalogId String?` (FK `ProductCatalog` para trazabilidad de productos propios)
   - `descriptionSnapshot String`
   - `serialNumberSnapshot String?`
   - `unitMeasure String @default("UND")`
   - `quantity Int @default(1)`
   - `unitPrice Decimal @db.Decimal(10, 2)`
   - `subtotal Decimal @db.Decimal(10, 2)`
   - `isGift Boolean @default(false)`
   - `isThirdPartyPass Boolean @default(false)`
   - `passOriginStore String?`
   - `passBrand String?`
   - `passModel String?`
   - `passAgreedCost Decimal? @db.Decimal(10, 2)`
   - `passPaid Boolean @default(false)`
   - `passPaidAt DateTime?`
   - `passPaidNotes String?`
   - Índices: `@@index([saleId])`, `@@index([isThirdPartyPass, passPaid])`, `@@index([itemId])`.

3. **`model WarrantyReturn` (`@@map("warranty_returns")`):**
   - `id String @id @default(uuid())`
   - `code String @unique` (`GAR-XXXXXX`)
   - `type WarrantyType`
   - `originalSaleId String @unique`
   - `replacementSaleId String? @unique`
   - `returnedHardwareItemId String`
   - `reason String`
   - `refundAmount Decimal @db.Decimal(10, 2)`
   - `extraChargedAmount Decimal @db.Decimal(10, 2)`
   - `processedByUserId String`
   - `locationId String`
   - `createdAt DateTime @default(now())`
   - Relaciones: `originalSale`, `replacementSale`, `returnedHardwareItem`, `processedBy`, `location`.
   - Índices: `@@index([locationId, createdAt])`, `@@index([returnedHardwareItemId])`.

---

## 4. Estructura Hexagonal Exacta

### 4.1. Nuevo Módulo `src/modules/sales/`

```text
src/modules/sales/
├── sales.module.ts
├── domain/
│   ├── entities/
│   │   ├── sale.entity.ts
│   │   ├── sale-item.entity.ts
│   │   └── warranty-return.entity.ts
│   ├── services/
│   │   ├── amount-in-words.util.ts
│   │   └── sunat-payload.util.ts
│   └── ports/
│       └── out/
│           ├── sale-repository.port.ts
│           ├── warranty-repository.port.ts
│           └── warranty-code-generator.port.ts
├── application/
│   ├── dto/
│   │   ├── create-sale-command.dto.ts
│   │   ├── query-sales.dto.ts
│   │   ├── sale-response.dto.ts
│   │   ├── receipt-response.dto.ts
│   │   ├── query-third-party-passes.dto.ts
│   │   ├── pay-third-party-pass-command.dto.ts
│   │   ├── third-party-pass-response.dto.ts
│   │   ├── create-warranty-command.dto.ts
│   │   ├── resolve-warranty-item-command.dto.ts
│   │   └── warranty-response.dto.ts
│   └── use-cases/
│       ├── create-sale.use-case.ts
│       ├── create-sale.use-case.spec.ts
│       ├── get-sales.use-case.ts
│       ├── get-sale-detail.use-case.ts
│       ├── get-sale-receipt.use-case.ts
│       ├── get-third-party-passes.use-case.ts
│       ├── pay-third-party-pass.use-case.ts
│       ├── pay-third-party-pass.use-case.spec.ts
│       ├── create-warranty.use-case.ts
│       ├── create-warranty.use-case.spec.ts
│       ├── get-warranties.use-case.ts
│       ├── resolve-warranty-item.use-case.ts
│       └── resolve-warranty-item.use-case.spec.ts
└── infrastructure/
    └── adapters/
        ├── in/
        │   └── http/
        │       ├── sales.controller.ts
        │       └── dto/
        │           ├── create-sale.http-dto.ts
        │           ├── query-sales.http-dto.ts
        │           ├── query-third-party-passes.http-dto.ts
        │           ├── pay-third-party-pass.http-dto.ts
        │           ├── create-warranty.http-dto.ts
        │           └── resolve-warranty-item.http-dto.ts
        └── out/
            ├── generators/
            │   └── crypto-warranty-code-generator.adapter.ts
            └── persistence/
                ├── sale.mapper.ts
                ├── prisma-sale.repository.ts
                ├── warranty.mapper.ts
                └── prisma-warranty.repository.ts
```

### 4.2. Detalle de Puertos, Entidades y Servicios de Dominio (`domain/`)
*(0 imports de `@prisma/client`, `@nestjs/swagger` o `class-validator`)*

1. **`sale.entity.ts`:**
   - Tipos puros:
     - `ReceiptTypeValue = 'BOLETA' | 'FACTURA' | 'NOTA_VENTA'`
     - `SaleStatusValue = 'EMITIDA' | 'ANULADA'`
     - `CustomerDocTypeValue = 'SIN_DOC' | 'DNI' | 'RUC'`
     - `SunatStatusValue = 'PENDIENTE_ENVIO' | 'NO_APLICA' | 'ACEPTADO_SIMULADO'`
     - `PaymentMethodValue = 'EFECTIVO' | 'TARJETA' | 'TRANSFERENCIA' | 'MIXTO' | 'YAPE' | 'PLIN'`
     - `PaymentBreakdownItem = { method: Exclude<PaymentMethodValue, 'MIXTO'>; amount: number }`
   - Reglas de dominio en `SaleEntity`:
     - `resolveSeries(receiptType)`: `'BOLETA' -> 'B001'`, `'FACTURA' -> 'F001'`, `'NOTA_VENTA' -> 'NV01'`.
     - `formatReceiptNumber(series, correlative)`: `${series}-${String(correlative).padStart(8, '0')}`.
     - `calculateTotals(items)`: suma `subtotal` de ítems donde `!isGift`; `taxableAmount = Number((totalAmount / 1.18).toFixed(2))`; `igvAmount = Number((totalAmount - taxableAmount).toFixed(2))`.
     - `void(voidReason, voidedByUserId)`: valida que `status === 'EMITIDA'` y `voidReason` no vacío; retorna nueva instancia con `status = 'ANULADA'`, `voidedAt = new Date()`.

2. **`sale-item.entity.ts`:**
   - `SaleItemEntity`: valida reglas invariantes:
     - Si `isGift === true`, `unitPrice` debe ser `0` y `subtotal` `0`.
     - Si `isThirdPartyPass === true`: exige `passOriginStore`, `passBrand`, `passModel`, `sourceLocationId === null`, `itemId === null`, `quantityStockId === null`, `catalogId === null`; genera `descriptionSnapshot` limpio (`${passBrand.trim()} ${passModel.trim()}`) **sin ninguna etiqueta de pase**.
     - Si `isThirdPartyPass === false`: exige `sourceLocationId` y (`itemId` o `catalogId`).
     - Método `markPassPaid(notes?, agreedCost?)`: valida `isThirdPartyPass === true` y `!passPaid`, actualiza `passPaid = true`, `passPaidAt = new Date()`, `passPaidNotes`, `passAgreedCost`.

3. **`warranty-return.entity.ts`:**
   - `WarrantyTypeValue = 'DEVOLUCION_DINERO' | 'CAMBIO_EQUIPO'`
   - `WarrantyReturnEntity.create(...)`: calcula `refundAmount` y `extraChargedAmount` según `type` (`DEVOLUCION_DINERO`: `refundAmount = originalTotal`, `extraChargedAmount = 0`; `CAMBIO_EQUIPO`: `extraChargedAmount = Math.max(0, replacementTotal - originalTotal)`, `refundAmount = Math.max(0, originalTotal - replacementTotal)`).

4. **`amount-in-words.util.ts` y `sunat-payload.util.ts`:**
   - `numberToSpanishWords(amount: number): string`: convierte exactamente montos en Soles (ej. `2450.00` $\rightarrow$ `"Dos mil cuatrocientos cincuenta con 00/100 Soles"`, `100.50` $\rightarrow$ `"Cien con 50/100 Soles"`).
   - `buildSimulatedSunatData(...)`: genera `sunatHash` determinístico/simulado, `qrPayload` (`RUC|TIPO_COD|SERIE|CORRELATIVO|IGV|TOTAL|FECHA_ISO|DOC_TIPO_COD|DOC_NUM|HASH`) y `consultationUrl`.

5. **Puertos de Salida (`domain/ports/out/`):**
   - `SALE_REPOSITORY` (`SaleRepositoryPort`):
     - `create(sale: SaleEntity, tx?: unknown): Promise<SaleEntity>`
     - `findById(id: string, tx?: unknown): Promise<SaleEntity | null>`
     - `findByReceiptNumber(receiptNumber: string, tx?: unknown): Promise<SaleEntity | null>`
     - `findAll(options?: SaleFilterOptions): Promise<{ items: SaleEntity[]; total: number }>`
     - `findNextCorrelative(companyId: string, series: string, tx?: unknown): Promise<number>`
     - `updateVoidStatus(sale: SaleEntity, tx?: unknown): Promise<SaleEntity>`
     - `findThirdPartyPasses(options?: ThirdPartyPassFilterOptions): Promise<{ items: ThirdPartyPassRecord[]; total: number }>`
     - `findSaleItemById(saleItemId: string, tx?: unknown): Promise<SaleItemWithSaleInfo | null>`
     - `markThirdPartyPassPaid(item: SaleItemEntity, tx?: unknown): Promise<SaleItemEntity>`
   - `WARRANTY_REPOSITORY` (`WarrantyRepositoryPort`):
     - `create(warranty: WarrantyReturnEntity, tx?: unknown): Promise<WarrantyReturnEntity>`
     - `findById(id: string, tx?: unknown): Promise<WarrantyReturnEntity | null>`
     - `findByOriginalSaleId(originalSaleId: string, tx?: unknown): Promise<WarrantyReturnEntity | null>`
     - `findAll(options?: WarrantyFilterOptions): Promise<{ items: WarrantyReturnEntity[]; total: number }>`
     - `existsByCode(code: string, tx?: unknown): Promise<boolean>`
   - `WARRANTY_CODE_GENERATOR` (`WarrantyCodeGeneratorPort`):
     - `generateCode(): Promise<string>` (`GAR-XXXXXX`).

### 4.3. Orquestación y Transacciones Atómicas (`TransactionManagerPort`)

Todas las mutaciones críticas utilizan `TRANSACTION_MANAGER_PORT` (`runInTransaction(async (tx) => ...)`), propagando `tx` a todos los puertos de repositorio involucrados:

1. **Transacción Atómica de Venta (`CreateSaleUseCase`):**
   - Expone `execute(dto, currentUser, ipAddress)` y el método interno reutilizable `executeWithinTransaction(tx, dto, registeredByUserId, originalSaleId?)` (para ser invocado tanto por `POST /sales` como por `CreateWarrantyUseCase` sin duplicar lógica ni abrir transacciones anidadas).
   - **Validaciones previas y dentro de `tx`:**
     - `registeredByUser` con rol `'ADMIN'` o `'ENCARGADO_ALMACEN'` (defensa en profundidad adicional al `@Roles` del controlador).
     - `locationId` existe y está `active`.
     - `sellerUserId` existe, está `active`, y su `role` es `'VENDEDOR' | 'ENCARGADO_ALMACEN' | 'ADMIN'` (rechaza `'TECNICO'`).
     - Validación documental de cliente:
       - `FACTURA` exige `customerDocType === 'RUC'` y `customerDocNumber` con `^\d{11}$`.
       - `DNI` exige `^\d{8}$`.
       - `RUC` exige `^\d{11}$`.
       - `SIN_DOC` acepta `customerDocNumber` vacío/null.
     - Validación de `items` (mínimo 1 línea):
       - Para cada ítem propio (`!isThirdPartyPass`), `sourceLocationId` debe existir y estar `active`.
       - **Regla Multi-Empresa:** recolectar los `companyId` de todas las líneas propias:
         - Serializados: obtenidos desde `HardwareItem.companyId` (`HARDWARE_ITEM_REPOSITORY.findById(hardwareItemId, undefined, tx)`), validando `status === 'EN_STOCK'`, `locationId === line.sourceLocationId`, no duplicidad de `hardwareItemId` en el payload.
         - Cuantitativos: obtenidos desde `QuantityStock` para `(catalogId, sourceLocationId, resolvedCompanyId)`:
           - Validar en `ProductCatalog` (`CATALOG_REPOSITORY.findById(catalogId)`) que el producto exista y `!catalog.isSerialized` (los productos serializados deben venderse por `hardwareItemId`).
           - Validar `companyId` si se envía en línea o cabecera, o resolver la única empresa con saldo positivo en `sourceLocationId` (si hay ambigüedad entre varias empresas en esa sede, exigir `companyId`).
           - Acumular demanda por clave `(catalogId, sourceLocationId, companyId)` (soportando dos líneas del mismo SKU, ej. una pagada y otra `isGift: true`) y verificar `stock.quantity >= accumulatedQty`.
         - Si hay más de un `companyId` distinto entre las líneas propias (o distinto al `companyId` de cabecera si fue enviado), lanzar `BadRequestException('No se pueden mezclar productos de distintas empresas en un mismo comprobante. Genere comprobantes separados por empresa.')`.
       - Si todas las líneas son `isThirdPartyPass: true`: exigir `dto.companyId` válido y activo.
     - Validar `paymentMethod === 'MIXTO'` $\rightarrow$ `paymentBreakdown` obligatorio con montos `> 0` y suma exacta igual a `totalAmount` (tolerancia `0.01`). Si no es `MIXTO`, validar si se envió `paymentBreakdown` o generarlo automáticamente.
   - **Operaciones atómicas dentro de `tx`:**
     1. Obtener `correlative = await saleRepository.findNextCorrelative(company.id, series, tx)`.
     2. Por cada ítem propio serializado: actualizar `HardwareItem` (`status: 'VENDIDO'`) y decrementar `QuantityStock` (`upsert(..., -1, undefined, tx)`).
     3. Por cada ítem propio cuantitativo: decrementar `QuantityStock` (`upsert(..., -line.quantity, undefined, tx)`).
     4. Construir `descriptionSnapshot` limpia (ej. `"${brand} ${model} (${processor}, ${ramCapacity}, ${storageCapacity}, ${gpu}, ${screenSize})"` o marca+modelo para periféricos) y `serialNumberSnapshot`.
     5. Persistir `Sale` + `SaleItem[]` mediante `saleRepository.create(saleEntity, tx)`.
   - **Auditoría post-commit:**
     - `auditLogPort.record({ action: 'SALE_CREATED', module: 'sales', payload: { saleId, receiptNumber, companyId, locationId, sellerUserId, totalAmount, hardwareItemIds, serials, thirdPartyPassCount }, ipAddress })`.

2. **Transacción Atómica de Garantía (`CreateWarrantyUseCase`):**
   - Valida que `originalSaleId` exista y `originalSale.status === 'EMITIDA'`, y que no exista ya un `WarrantyReturn` para esa venta.
   - Valida `locationId` activo.
   - Valida que `returnedHardwareItemId` corresponda a un `SaleItem` propio serializado de `originalSale` y que `HardwareItem.status === 'VENDIDO'`.
   - Valida `restockSaleItemIds` (si se envían): deben pertenecer a `originalSale`, no incluir `returnedHardwareItemId` ni pases de terceros, y no tener duplicados.
   - Si `type === 'DEVOLUCION_DINERO'`, rechaza si se envía `replacementSale`.
   - Si `type === 'CAMBIO_EQUIPO'`, exige `replacementSale`.
   - **Dentro de `transactionManager.runInTransaction(async (tx) => ...)`:**
     1. Anular `originalSale` (`status = 'ANULADA'`, `voidReason`, `voidedAt`, `voidedByUserId`).
     2. Cambiar `returnedHardwareItem` a `status = 'EN_GARANTIA'` y `locationId = dto.locationId` (**sin** incrementar `QuantityStock`).
     3. Reingresar `restockSaleItemIds`:
        - Serializados: `status = 'EN_STOCK'` en su `sourceLocationId`, + `quantityStockRepository.upsert(..., +1, undefined, tx)`.
        - Cuantitativos: `quantityStockRepository.upsert(..., +item.quantity, undefined, tx)`.
     4. Si `type === 'CAMBIO_EQUIPO'`: invocar `createSaleUseCase.executeWithinTransaction(tx, replacementSaleDto, userId, originalSale.id)` para emitir la nueva boleta vinculada a `originalSaleId` y descontar el stock del reemplazo atómicamente.
     5. Generar código único `GAR-XXXXXX` (`warrantyCodeGenerator`) y guardar `WarrantyReturn`.
   - **Auditoría post-commit:**
     - `auditLogPort.record({ action: 'WARRANTY_RETURN_CREATED', module: 'sales', payload: { warrantyId, code, type, originalSaleId, replacementSaleId, returnedHardwareItemId, hardwareItemIds: [returnedHardwareItemId, ...restockAndReplacementIds], serials: [...], refundAmount, extraChargedAmount }, ipAddress })`.

3. **Transacción Atómica de Resolución de Equipo en Garantía (`ResolveWarrantyItemUseCase`):**
   - Verifica que `HardwareItem` exista y `status === 'EN_GARANTIA'`.
   - Si `resolution === 'REINGRESO_STOCK'`: exige `locationId` válido y activo; dentro de `tx`, actualiza `HardwareItem` (`status = 'EN_STOCK'`, `locationId`) e incrementa `quantityStockRepository.upsert(catalogId, locationId, companyId, +1, purchasePrice ?? undefined, tx)`.
   - Si `resolution === 'DE_BAJA'`: dentro de `tx`, actualiza `HardwareItem` (`status = 'DE_BAJA'`) sin tocar `QuantityStock`.
   - Registra `WARRANTY_ITEM_RESOLVED` en `AuditLogPort` con `itemId`, `serialNumber`, `resolution`, `locationId`, `notes`.

### 4.4. Modificaciones en Módulos Existentes

1. **`src/modules/companies/`:**
   - `CompanyEntity`: agregar `phone: string | null = null`, `receiptTerms: string | null = null`.
   - `CreateCompanyCommandDto` / `CreateCompanyHttpDto` / `UpdateCompanyCommandDto` / `UpdateCompanyHttpDto` / `CompanyResponseDto`: agregar `phone?: string | null` y `receiptTerms?: string | null`.
   - `CompanyMapper`, `CreateCompanyUseCase`, `UpdateCompanyUseCase`, `GetCompaniesUseCase`: mapear ambos campos.
2. **`src/modules/catalog/`:**
   - `PrismaCatalogRepository.findAll()`: modificar `orderBy: { createdAt: 'desc' }` por `orderBy: [{ active: 'desc' }, { createdAt: 'desc' }]`.
   - Garantizar que cuando no se envíe `?active=`, los productos con `active: true` aparezcan arriba y los `active: false` al final, conservando el cálculo real de `totalStock`, `centralStock` y `puestosStock` en ambos casos. Cuando se envíe `?active=true` o `?active=false`, filtrar estrictamente en `where.active`.
3. **`src/modules/hardware-items/`:**
   - `GetHardwareLifecycleUseCase`: agregar casos en `formatDescription()` para `SALE_CREATED`, `WARRANTY_RETURN_CREATED`, `WARRANTY_ITEM_RESOLVED`, y `UPDATE_HARDWARE_ITEM`.
4. **`src/app.module.ts`:**
   - Importar `SalesModule`.

---

## 5. Especificación Completa de Endpoints HTTP, Roles y Validaciones

> **Nota de Enrutamiento en `SalesController` (`@Controller('sales')`):**
> Todas las rutas estáticas y compuestas (`third-party-passes`, `warranties`) deben declararse **antes** de las rutas con parámetro dinámico `:id` (`GET /sales/:id`, `GET /sales/:id/receipt`) para evitar colisiones de matching en NestJS.

| # | Método y Ruta | Roles Permitidos | Descripción y Validaciones Clave | Respuesta |
|---|---|---|---|---|
| 1 | `POST /sales` | `ADMIN`, `ENCARGADO_ALMACEN` | Emite venta presencial multi-ubicación (`BOLETA`, `FACTURA`, `NOTA_VENTA`), valida empresa única en líneas propias, descuenta stock atómicamente, soporta regalos (`isGift`), upgrades y pases de terceros. Rechaza `400` si mezcla empresas, stock insuficiente, `FACTURA` sin RUC 11 dígitos o `MIXTO` con suma distinta al total. | `201 Created` (`SaleDetailResponseDto`) |
| 2 | `GET /sales` | `ADMIN`, `ENCARGADO_ALMACEN`, `VENDEDOR`, `TECNICO` | Lista paginada de ventas con filtros `search` (`receiptNumber`, serie, documento/nombre cliente), `companyId`, `locationId`, `sellerUserId`, `receiptType`, `status`, `startDate`, `endDate`, `page`, `limit`. `VENDEDOR` y `TECNICO` quedan acotados automáticamente a su `user.locationId`. | `200 OK` (`{ items, total, page, limit }`) |
| 3 | `GET /sales/third-party-passes` | `ADMIN`, `ENCARGADO_ALMACEN` | Bandeja/recordatorio de pases por pagar (`isThirdPartyPass = true`). Filtros: `paid`, `passOriginStore`, `companyId`, `startDate`, `endDate`, `page`, `limit`. | `200 OK` (`{ items, total, page, limit }`) |
| 4 | `PATCH /sales/third-party-passes/:saleItemId/pay` | `ADMIN`, `ENCARGADO_ALMACEN` | Marca un pase de tercero como pagado (`passPaid = true`, `passPaidAt = now()`). Acepta `passAgreedCost?` (`>= 0`) y `passPaidNotes?`. Valida `:saleItemId` UUIDv4, que sea pase, que la venta no esté `ANULADA` y que no haya sido pagado previamente. | `200 OK` (`ThirdPartyPassResponseDto`) |
| 5 | `POST /sales/warranties` | `ADMIN`, `ENCARGADO_ALMACEN` | Ejecuta devolución total (`DEVOLUCION_DINERO`) o cambio por otro equipo (`CAMBIO_EQUIPO`) en una sola transacción atómica: anula boleta original, mueve equipo devuelto a `EN_GARANTIA`, opcionalmente reingresa `restockSaleItemIds`, emite nueva venta en `CAMBIO_EQUIPO` y genera código `GAR-XXXXXX`. | `201 Created` (`WarrantyResponseDto`) |
| 6 | `GET /sales/warranties` | `ADMIN`, `ENCARGADO_ALMACEN`, `VENDEDOR`, `TECNICO` | Lista paginada de garantías registradas (`type`, `locationId`, `search`, `startDate`, `endDate`, `page`, `limit`). `VENDEDOR` y `TECNICO` acotados a su `user.locationId`. | `200 OK` (`{ items, total, page, limit }`) |
| 7 | `PATCH /sales/warranties/items/:hardwareItemId/resolve` | `ADMIN`, `ENCARGADO_ALMACEN` | Resuelve un equipo en estado `EN_GARANTIA` pasándolo a `EN_STOCK` (`REINGRESO_STOCK`, exige `locationId` activo y suma `+1` en `QuantityStock`) o a `DE_BAJA` (`DE_BAJA`). | `200 OK` (`HardwareItemResponseDto`) |
| 8 | `GET /sales/:id` | `ADMIN`, `ENCARGADO_ALMACEN`, `VENDEDOR`, `TECNICO` | Obtiene el detalle completo de la venta por UUIDv4 o `receiptNumber` (`B001-00000001`). `VENDEDOR` y `TECNICO` reciben `403` si no pertenece a su `locationId`. | `200 OK` (`SaleDetailResponseDto`) |
| 9 | `GET /sales/:id/receipt` | `ADMIN`, `ENCARGADO_ALMACEN`, `VENDEDOR`, `TECNICO` | Devuelve el objeto estructurado SUNAT-ready para impresión térmica: emisor (`name`, `ruc`, `address`, `phone`, `receiptTerms`), cliente, ítems sin marcas de pase de terceros, `taxableAmount`, `igvAmount`, `totalAmount`, `paymentBreakdown`, `amountInWords`, `qrPayload`, `consultationUrl`, `termsAndConditions`. | `200 OK` (`ReceiptResponseDto`) |

### Endpoints Existentes Ajustados en Fase 3
- `POST /companies` y `PATCH /companies/:id` (`ADMIN`, `ENCARGADO_ALMACEN`) y `GET /companies`: aceptan/devuelven `phone` y `receiptTerms`.
- `GET /catalog` (`ADMIN`, `ENCARGADO_ALMACEN`, `VENDEDOR`, `TECNICO`): cuando se omite `?active=`, ordena activos arriba (`active: true`) e inactivos abajo (`active: false`) conservando `totalStock`, `centralStock` y `puestosStock`.

---

## 6. Estrategia de Pruebas y Verificación

1. **Pruebas Unitarias Nuevas y Actualizadas (`npm test`):**
   - `amount-in-words.util.spec.ts`: cobertura de enteros, decimales (`con XX/100 Soles`), cero, miles y millones.
   - `create-sale.use-case.spec.ts`:
     - Venta multi-ubicación (`Almacén Central` + `Puesto`) con regalo `isGift: true` y pase de tercero `isThirdPartyPass: true`.
     - Rechazo `400` al mezclar productos propios de distintas empresas.
     - Rechazo `400` en `FACTURA` sin `RUC` de 11 dígitos.
     - Rechazo `400` en pago `MIXTO` cuya suma no coincide con `totalAmount`.
     - Rechazo `400` si stock cuantitativo acumulado (ej. línea pagada + regalo del mismo SKU) excede `QuantityStock.quantity`.
     - Validación de correlativos por empresa y serie (`B001`, `F001`, `NV01`).
   - `pay-third-party-pass.use-case.spec.ts`: pago exitoso, rechazo si ya fue pagado o si la venta está anulada.
   - `create-warranty.use-case.spec.ts`:
     - `DEVOLUCION_DINERO`: anula venta, mueve equipo a `EN_GARANTIA` sin sumar `QuantityStock`, reingresa `restockSaleItemIds`.
     - `CAMBIO_EQUIPO`: anula venta original, emite venta de reemplazo en la misma `tx`, calcula `extraChargedAmount` y `refundAmount`.
     - Rechazo si la boleta original ya está `ANULADA` o si el equipo no está `VENDIDO`.
   - `resolve-warranty-item.use-case.spec.ts`: reingreso a `EN_STOCK` (`+1 QuantityStock`) y paso a `DE_BAJA` (sin sumar stock), rechazo si el equipo no está `EN_GARANTIA`.
   - `get-catalog-items.use-case.spec.ts`: verificar propagación de filtros y ordenamiento activos/inactivos.
2. **Verificación de Compilación, Pureza Hexagonal y OpenAPI:**
   - `npm run build` con **0 errores** de TypeScript.
   - Verificar `0` imports de `@prisma/client`, `@nestjs/swagger` o `class-validator` dentro de `src/modules/sales/domain/` y `src/modules/sales/application/`.
   - Levantar el servidor y verificar que `/api` (Swagger) cargue sin errores con todos los DTOs y tags (`Sales`).
3. **Sincronización Contractual:**
   - Actualizar `@specs/API_CONTRACTS.md` (Sección 5 + tabla resumen de rutas).
   - Actualizar `@specs/fase_1_6_auditoria_refactor_inventario/FRONTEND_HANDOFF.md` con los contratos y guía de integración POS/Garantías/Pases/Empresas/Catálogo para `frontend-web`.
