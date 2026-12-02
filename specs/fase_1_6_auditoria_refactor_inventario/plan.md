# Plan Técnico — Fase 1.6: Auditoría Integral, Optimización y Refactorización de Inventario

> **Estado:** Propuesto para revisión (sin cambios en código aún).  
> **Alcance:** Auditoría integral sobre `backend-api` y Supabase PostgreSQL, con inspección de solo lectura sobre `frontend-web` para garantizar 100% de retrocompatibilidad.  
> **Restricciones:** Arquitectura Monolito Modular Hexagonal (`@specs/CONSTITUTION.md`), Prisma `5.22.0` obligatorio, prohibido modificar archivos de `frontend-web`.

---

## 1. Resumen Ejecutivo de Hallazgos

La auditoría cruzada entre `backend-api`, `frontend-web` y los datos reales en Supabase PostgreSQL reveló 4 problemas críticos y 1 hallazgo clave de retrocompatibilidad:

1. **Bug de fechas en etiquetas térmicas (`QuantityStock` y `HardwareItem`):**
   - `frontend-web` (`src/services/printer/labelPdfService.ts`) **exige** `ingressDate` para renderizar SVG/PDF y lanza error si falta.
   - Actualmente, ni `GET /hardware-items/:id/barcode-label`, ni `POST /hardware-items/barcode-labels/batch`, ni `POST /inventory/barcode-labels/by-model` devuelven fecha de ingreso (`entryDate`).
   - Como workaround, `InventoryLabelsPage.tsx` lee `HardwareItem.createdAt` desde `GET /hardware-items` para serializados, y para productos por cantidad dispara llamadas extra paginadas a `GET /quantity-stock` leyendo `updatedAt`. Usar `updatedAt` es incorrecto porque cambia en traslados (`POST /transfers/direct`), ajustes (`PATCH /quantity-stock/adjust`) y futuras ventas.
2. **Cuello de botella N+1 en Catálogo (`GET /catalog`):**
   - `CatalogPage.tsx` usa `useCatalogAvailability.ts`, el cual dispara **1 petición `GET /catalog/:id` por cada fila visible** (concurrencia 4) para pintar la columna *"Cantidad disponible"*, además de buscar `categoryName` en memoria contra `GET /categories`.
   - `PrismaCatalogRepository.findAll` no incluye el nombre de categoría ni agrega stock desde `QuantityStock`.
3. **Desincronización real detectada en Supabase por edición incompleta (`PATCH /hardware-items/:id`) y falta de edición en `QuantityStock`:**
   - Al inspeccionar Supabase se detectó **1 desincronización real activa** en el catálogo `2a1143a1-5ddb-40fd-a112-695c7fb603fb`: `quantity_stocks` registra `quantity = 4` en Almacén Central, mientras `hardware_items` tiene `2` unidades `EN_STOCK` en Almacén Central y `2` en Puesto 102 (`9547ad29...`), sin fila de `quantity_stocks` en el puesto. Esto ocurrió porque `UpdateHardwareItemUseCase` permite cambiar `locationId` (y `status`) sin actualizar `QuantityStock`.
   - Además, `PATCH /hardware-items/:id` carece de `companyId`, `serialNumber`, soporte de `color: null` en `class-validator` (`@IsString` rechaza `null`), y respuesta completa de empresa; `PATCH /catalog/:id` carece de `sku` y validación al cambiar `isSerialized`; y no existe `PATCH /quantity-stock/:id`.
4. **Auditoría de BD (19 tablas en Supabase) y regla de limpieza segura frente al Frontend:**
   - Existen **2 tablas obsoletas vacías** (`second_hand_approval_queue`, `pass_through_approval_queue`), **1 enum obsoleto** (`ApprovalStatus`), **3 columnas futuras obsoletas** (`sale_items.isPassThrough`, `sale_items.isUpgradeReplacement`, `cash_closings.passThroughExpenses`) y **código muerto backend** (`CreatePassThroughCatalogModelUseCase`, `ApproveUsedComponentUseCase`) que pueden eliminarse **de inmediato con riesgo cero**.
   - **Hallazgo crítico de compatibilidad:** `frontend-web` **sí envía y consume actualmente** `ProductCatalog.isSecondHand` (en `CatalogForm.tsx` al crear/editar catálogo), `onlyParents: true` (en `QuantityStockPage.tsx` al abrir *"Ver unidades"* en `GET /hardware-items`) y `parentChassisId` / `SEGUNDA_MANO_PENDIENTE` (en `InventoryPage.tsx`, `CatalogUnitsPanel.tsx`, `useTransferResources.ts`). Como el backend usa `ValidationPipe` con `forbidNonWhitelisted: true`, eliminar `isSecondHand` u `onlyParents` de los HTTP DTOs antes de que el frontend actualice esos formularios rompería la aplicación con `400 Bad Request`. Por ello, la limpieza se divide en **Limpieza Inmediata Segura (Fase 1.6)** y **Deprecación Coordinada post-handoff (Fase 1.6b)**.

---

## 2. Auditoría Detallada por Área

### 2.1. Fechas de Ingreso y Endpoints de Etiquetas Térmicas

#### Estado Actual (`backend-api` vs. `frontend-web`)
- **`HardwareItem`:** Posee `createdAt DateTime @default(now())` inmutable por serie. `HardwareItemMapper.toPersistence` no sobrescribe `createdAt`, por lo que cada serie conserva su fecha exacta de ingreso individual.
- **`QuantityStock`:** Solo posee `updatedAt DateTime @updatedAt`. No existe `createdAt` ni `lastInboundAt`.
- **`GET /hardware-items/:id/barcode-label` y `POST /hardware-items/barcode-labels/batch`:**
  - `BarcodeLabelResponseDto` solo retorna `{ hardwareItemId, barcodeValue, title, specsSummary, locationName, price }`.
  - No devuelve `entryDate`, `color`, `companyName`, ni `companyRuc`.
  - Además, `GetBatchBarcodeLabelsUseCase` hace 3 queries secuenciales dentro de un `for (const id of hardwareItemIds)` (N+1 interno en BD).
- **`POST /inventory/barcode-labels/by-model`:**
  - `PrintModelBarcodeLabelsHttpDto` acepta `{ catalogId, copies, locationId? }`, sin `companyId`.
  - `ModelBarcodeLabelResponseDto` retorna `{ catalogId, barcodeValue, title, specsSummary, locationName, price, copyNumber, totalCopies }`, sin `entryDate`.
- **Consumo actual en `frontend-web`:**
  - `InventoryLabelsPage.tsx` obtiene `createdAt` de `GET /hardware-items` para serializados y hace múltiples `GET /quantity-stock` para leer `stock.updatedAt` en no serializados, pasándolo como `ingressDate` a `labelPdfService.ts`.

#### Diseño Objetivo (Fase 1.6)
1. **Cambios en `prisma/schema.prisma` (`QuantityStock`):**
   - Agregar `createdAt DateTime @default(now())`
   - Agregar `lastInboundAt DateTime @default(now())`
   - En BD existente (11 filas actuales en `quantity_stocks`), `prisma db push` inicializará ambos campos con `now()`; opcionalmente, mediante SQL de backfill único se puede alinear `lastInboundAt` inicial de esas 11 filas al `updatedAt` histórico existente antes de futuros movimientos para preservar su fecha aproximada de último ingreso.
2. **Semántica estricta de `QuantityStock.lastInboundAt`:**
   - **Se actualiza a `new Date()` ÚNICAMENTE en:**
     - `POST /inventory/inbound` (`UnifiedInventoryInboundUseCase`, tanto líneas cuantitativas como incremento sincronizado de serializados al ingresar lote nuevo).
     - `POST /quantity-stock/inbound` (`InboundQuantityStockUseCase`).
   - **NUNCA se modifica en:**
     - `POST /transfers/direct` (`CreateDirectTransferUseCase`): al descontar origen (`-qty`) e incrementar destino (`+qty`). Nota: si en la ubicación destino no existía fila previa en `QuantityStock` y se crea por traslado, conviene heredar `fromStock.lastInboundAt` (cuando sea cuantitativo) o usar la fecha actual solo en `create` inicial de esa tupla destino, sin tocar `lastInboundAt` si la tupla destino ya existía; y en `update` del `upsert` de traslado NO incluir `lastInboundAt`.
     - `PATCH /quantity-stock/adjust` (`AdjustQuantityStockUseCase`).
     - `PATCH /quantity-stock/:id` (`UpdateQuantityStockUseCase`): si hay fusión de filas por cambio de `companyId`, conservar `max(target.lastInboundAt, source.lastInboundAt)`.
     - `PATCH /hardware-items/:id`, `PATCH /hardware-items/:id/decommission`, `POST /hardware-items` (alta individual? Si `POST /hardware-items` crea una unidad, su `QuantityStock` sync no necesita alterar `lastInboundAt` en `update`, aunque en `create` usará el default), ni futuras ventas (`DecreaseQuantityStockUseCase`).
   - **Implementación limpia en Puertos y Repositorio:**
     - Agregar `createdAt: Date` y `lastInboundAt: Date` a `QuantityStockEntity`, `QuantityStockMapper`, y `QuantityStockResponseDto`.
     - En `QuantityStockRepositoryPort.upsert(...)` agregar un parámetro opcional `options?: { markInbound?: boolean; initialLastInboundAt?: Date; tx?: unknown }` (o firma compatible añadiendo `markInbound?: boolean` antes/después de `tx` — cuidando mantener compatibilidad con los tests existentes o actualizándolos). En Prisma `upsert`:
       - `create`: `lastInboundAt: options?.initialLastInboundAt ?? new Date()`
       - `update`: incluir `lastInboundAt: new Date()` **solo si** `markInbound === true`.
3. **Cambios en Endpoints de Etiquetas:**
   - **`BarcodeLabelResponseDto` (`GET /hardware-items/:id/barcode-label` y `POST /hardware-items/barcode-labels/batch`):**
     - Añadir:
       - `entryDate: Date` (ISO 8601 = `item.createdAt`)
       - `color: string | null`
       - `companyName: string | null`
       - `companyRuc: string | null`
     - Optimizar `GetBatchBarcodeLabelsUseCase` cacheando en `Map` los `catalogItem` y `location` consultados dentro del lote (o consultando en batch) y manteniendo el orden exacto de entrada sin omitir campos previos.
   - **`ModelBarcodeLabelResponseDto` y `PrintModelBarcodeLabelsHttpDto` (`POST /inventory/barcode-labels/by-model`):**
     - Request DTO: agregar `companyId?: string` (`@IsUUID('4') @IsOptional()`). Si se envía, validar que la empresa exista (`404` si no).
     - Resolución de `entryDate` en `PrintModelBarcodeLabelsUseCase`:
       1. Si se envía `companyId`: buscar en `QuantityStock` por `(catalogId, locationId, companyId)`. Si existe, usar `stock.lastInboundAt`; además devolver `companyName` y `companyRuc` (y usar `stock.salePrice ?? catalogItem.basePrice` si existe, o mantener `catalogItem.basePrice` / `stock.salePrice ?? catalogItem.basePrice` — documentar claramente).
       2. Si NO se envía `companyId`: consultar registros de `QuantityStock` para `(catalogId, locationId)` ordenados por `lastInboundAt` descendente (`take: 1`). Si existe al menos uno, usar el `lastInboundAt` más reciente.
       3. Fallback si no existe registro en `QuantityStock` para esa combinación: usar `catalogItem.createdAt`.
     - Response DTO: añadir `entryDate: Date` (y opcionalmente `companyId?: string | null`, `companyName?: string | null`, `companyRuc?: string | null`), conservando todos los campos previos (`catalogId`, `barcodeValue`, `title`, `specsSummary`, `locationName`, `price`, `copyNumber`, `totalCopies`).

---

### 2.2. Rendimiento en Catálogo (`GET /catalog`)

#### Hallazgo en Frontend y Backend
- **Frontend (`CatalogPage.tsx` + `useCatalogAvailability.ts`):**
  - `useCatalog` llama a `GET /catalog` (1 petición).
  - Inmediatamente después, `useCatalogAvailability` toma todos los `items` de la página (hasta 50) y ejecuta `GET /catalog/:id` por cada producto en un pool de 4 workers (`Math.min(4, ids.length)`). Para una página de 20-50 productos, esto genera **20 a 50 peticiones HTTP adicionales** y múltiples queries SQL por producto.
  - Asimismo, `CatalogPage.tsx` resuelve `categoryName` buscando en `categories.items` del store local.
  - *(Nota adicional detectada en auditoría)*: `QuantityStockPage.tsx` presenta un patrón similar (llama `GET /catalog/:id` por cada `catalogId` único de `GET /quantity-stock` únicamente para saber `isSerialized`). Se documentará en `FRONTEND_HANDOFF.md` y se sugiere incluir `isSerialized` en `QuantityStockResponseDto` también (cero breaking change).
- **Backend (`PrismaCatalogRepository.findAll`):**
  - Ejecuta `productCatalog.findMany` + `productCatalog.count` sin `include: { category }` y sin consulta de stock.

#### Diseño Objetivo (Fase 1.6)
1. **Query Param opcional `locationId` en `GET /catalog` (`QueryCatalogHttpDto`):**
   - `locationId?: string` (`@IsUUID('4') @IsOptional()`).
2. **Consulta optimizada en `PrismaCatalogRepository.findAll`:**
   - Paso 1 (en paralelo): `productCatalog.findMany({ where, skip, take, orderBy: { createdAt: 'desc' }, include: { category: { select: { name: true } } } })` y `productCatalog.count({ where })`.
   - Paso 2 (si `records.length > 0`, en paralelo o inmediatamente después):
     - Extraer `catalogIds = records.map((r) => r.id)`.
     - Ejecutar **1 sola consulta agregada `groupBy`** en `QuantityStock` y **1 lectura ligera de ubicaciones activas**:
       ```ts
       const [stockGroups, activeLocations] = await Promise.all([
         this.prisma.quantityStock.groupBy({
           by: ['catalogId', 'locationId'],
           where: {
             catalogId: { in: catalogIds },
             location: { active: true },
           },
           _sum: { quantity: true },
         }),
         this.prisma.location.findMany({
           where: { active: true },
           select: { id: true, type: true },
         }),
       ]);
       ```
     - En memoria ($O(N)$ sobre las filas de la página actual):
       - Mapear `locationTypeById`: `id -> LocationType`.
       - Para cada grupo `(catalogId, locationId, _sum.quantity)`:
         - Acumular `centralStock` si `type === 'ALMACEN_CENTRAL'`.
         - Acumular `puestosStock` si `type === 'PUESTO'`.
         - Si se pasó `options.locationId`, acumular `filteredTotalStock` solo cuando `group.locationId === options.locationId`.
       - Si NO se pasó `options.locationId`, `totalStock = centralStock + puestosStock`; si SÍ se pasó `options.locationId`, `totalStock = filteredTotalStock`.
3. **Estructura de respuesta (`CatalogItemResponseDto`):**
   - Se mantiene `{ items, total, page, limit }`.
   - Cada elemento de `items[]` conserva todos sus campos actuales y suma:
     - `categoryName: string`
     - `totalStock: number`
     - `centralStock: number`
     - `puestosStock: number`
   - **Resultado:** `CatalogPage.tsx` podrá renderizar toda la tabla incluyendo categoría y *"Cantidad disponible"* en **1 sola petición HTTP** (<100 ms), eliminando las N+1 llamadas a `GET /catalog/:id`.

---

### 2.3. Edición Completa de Productos

#### 2.3.1. `PATCH /catalog/:id` (Ficha Técnica Maestra)
- **Estado actual:** Edita `brand`, `model`, `categoryId`, `processor`, `ramCapacity`, `storageCapacity`, `gpu`, `screenSize`, `isSerialized`, `minStockThreshold`, `basePrice`, `isSecondHand`, `active`. **Falta:** `sku` y validación de integridad para `isSerialized`.
- **Cambios en Fase 1.6:**
  - Permitir `sku?: string` en `UpdateCatalogItemHttpDto`, `UpdateCatalogItemCommandDto`, y `CatalogItemEntity.updateDetails(...)`.
    - Normalizar (`trim().toUpperCase()`), rechazar vacío (`400 Bad Request`).
    - Si `sku !== existing.sku`, verificar con `catalogRepository.findBySku(sku)`: si existe otro ID, lanzar `409 Conflict`.
  - Regla de integridad para `isSerialized`:
    - Si `dto.isSerialized !== undefined && dto.isSerialized !== existing.isSerialized`:
      - Consultar en paralelo `hardwareItem.count({ where: { catalogId: id, status: 'EN_STOCK' } })` y `quantityStock.count({ where: { catalogId: id, quantity: { gt: 0 } } })` (a través de un puerto/método `hasPhysicalStock(catalogId)` o usando los repositorios exportados sin violar aislamiento hexagonal).
      - Si cualquiera es `> 0`, rechazar con `400 Bad Request`: *"No se puede cambiar el tipo de seguimiento (serializado/cuantitativo) de un modelo que ya posee existencias físicas en inventario."*
  - **Nota de compatibilidad:** Mantener `isSecondHand` opcional en DTOs mientras `frontend-web` lo siga enviando desde `CatalogForm.tsx`.

#### 2.3.2. `PATCH /hardware-items/:id` (Unidad Serializada Individual)
- **Estado actual:**
  - Solo acepta `{ locationId?, color?, costPrice?, salePrice?, status? }`.
  - No valida `color: null` correctamente (`@IsString` falla con `null`).
  - No acepta `companyId` ni `serialNumber`.
  - **Bug grave:** Al cambiar `locationId` o `status`, no sincroniza `QuantityStock` (causó el desajuste real detectado en Supabase).
  - No devuelve `companyName` / `companyRuc` cargados en casos donde no se incluyó o no se validó empresa.
- **Cambios en Fase 1.6:**
  - **DTO (`UpdateHardwareItemHttpDto` & `UpdateHardwareItemCommandDto`):**
    - `serialNumber?: string` (`@IsString() @IsOptional()`)
    - `companyId?: string` (`@IsUUID('4') @IsOptional()`)
    - `locationId?: string` (`@IsUUID('4') @IsOptional()`)
    - `color?: string | null` (`@ValidateIf((_, v) => v !== null) @IsString() @IsOptional()`)
    - `costPrice?: number | null` (`@ValidateIf((_, v) => v !== null) @IsNumber() @Min(0) @IsOptional()`)
    - `salePrice?: number | null` (`@ValidateIf((_, v) => v !== null) @IsNumber() @Min(0) @IsOptional()`)
    - `status?: ItemStatusType` (`@IsEnum(ItemStatus) @IsOptional()`)
  - **Validaciones de Negocio:**
    - Existencia del `HardwareItem` (`404 Not Found`).
    - Si cambia `serialNumber`: normalizar `trim().toUpperCase()`, rechazar vacío (`400 Bad Request`), validar unicidad global con `findBySerialNumber`; si pertenece a otro ID -> `409 Conflict`.
    - Si cambia `companyId`: validar existencia (`404 Not Found`) y `active === true` (`400 Bad Request`).
    - Si cambia `locationId`: validar existencia (`404` o `400`) y `active === true` (`400 Bad Request`).
    - Impedir revertir silenciosamente o corromper estado si se requiere regla adicional? Si el ítem está `VENDIDO` y tiene `SaleItem` asociado en futuro POS, o si pasa de `EN_STOCK` <-> `EN_GARANTIA`/`DE_BAJA`, la sincronización de `QuantityStock` garantiza consistencia matemática. (Nota: si pasa a `DE_BAJA`, el endpoint oficial con motivo sigue siendo `PATCH /hardware-items/:id/decommission`, pero si se cambia vía `PATCH /hardware-items/:id`, también sincroniza `-1` en `QuantityStock`).
  - **Sincronización Atómica Obligatoria con `QuantityStock` (`TransactionManagerPort`):**
    - Sean:
      - `wasInStock = existing.status === 'EN_STOCK'`
      - `willBeInStock = (dto.status ?? existing.status) === 'EN_STOCK'`
      - `oldLoc = existing.locationId`, `newLoc = dto.locationId ?? existing.locationId`
      - `oldComp = existing.companyId`, `newComp = dto.companyId ?? existing.companyId`
    - Dentro de `transactionManager.runInTransaction(async (tx) => { ... })`:
      - Si `wasInStock && !willBeInStock`: decrementar `-1` en `(catalogId, oldLoc, oldComp)`.
      - Si `!wasInStock && willBeInStock`: incrementar `+1` en `(catalogId, newLoc, newComp)` (sin alterar `lastInboundAt` si ya existe registro).
      - Si `wasInStock && willBeInStock && (oldLoc !== newLoc || oldComp !== newComp)`:
        - Decrementar `-1` en `(catalogId, oldLoc, oldComp)`.
        - Incrementar `+1` en `(catalogId, newLoc, newComp)` (pasando `costPrice`/`salePrice` efectivos por si se crea la nueva tupla destino en `QuantityStock`, sin tocar `lastInboundAt`).
      - Actualizar el `HardwareItem` vía `hardwareItemRepository.update(updatedEntity, tx)`.
    - Registrar en `AuditLog` (`UPDATE_HARDWARE_ITEM`) incluyendo `previous` y `changes` y si hubo `stockResynced`.
    - Devolver `HardwareItemResponseDto` con `color`, `companyId`, `companyName`, `companyRuc` actualizados.

#### 2.3.3. `PATCH /quantity-stock/:id` (Nuevo Endpoint para Stock Cuantitativo)
- **Propósito:** Permitir editar `companyId`, `costPrice` y `salePrice` de una línea de inventario por cantidad sin modificar `quantity` ni `lastInboundAt`.
- **Controlador (`QuantityStockController`):**
  - Declarar `@Patch(':id')` **después** de `@Patch('adjust')` para evitar colisión de rutas, usando `@Param('id', new ParseUUIDPipe({ version: '4' }))`.
  - Roles: `@Roles(Role.ADMIN, Role.ENCARGADO_ALMACEN)`.
- **Body DTO (`UpdateQuantityStockHttpDto`):**
  - `companyId?: string` (`@IsUUID('4') @IsOptional()`)
  - `costPrice?: number | null` (`@ValidateIf((_, v) => v !== null) @IsNumber() @Min(0) @IsOptional()`)
  - `salePrice?: number | null` (`@ValidateIf((_, v) => v !== null) @IsNumber() @Min(0) @IsOptional()`)
  - Validar que al menos uno de los tres campos haya sido enviado (`400 Bad Request` si el body viene vacío `{}`).
- **Reglas de Negocio (`UpdateQuantityStockUseCase`):**
  1. Buscar `existing` por `id` (`404 Not Found` si no existe).
  2. Consultar `ProductCatalog` por `existing.catalogId`: si `catalog.isSerialized === true`, rechazar con `400 Bad Request` (*"No se puede editar por lote un producto serializado; edite las unidades individuales en /hardware-items/:id"*).
  3. Si se envía `companyId`: verificar que la empresa exista (`404`) y esté activa (`400`).
  4. **Regla de Fusión Atómica en `TransactionManagerPort`:**
     - Si `dto.companyId && dto.companyId !== existing.companyId`:
       - Buscar `target = findByCatalogLocationAndCompany(existing.catalogId, existing.locationId, dto.companyId, tx)`.
       - **Caso A (`target` ya existe):**
         - `mergedQuantity = target.quantity + existing.quantity`
         - `mergedLastInboundAt = target.lastInboundAt > existing.lastInboundAt ? target.lastInboundAt : existing.lastInboundAt`
         - `mergedCostPrice = dto.costPrice !== undefined ? dto.costPrice : (target.costPrice ?? existing.costPrice)`
         - `mergedSalePrice = dto.salePrice !== undefined ? dto.salePrice : (target.salePrice ?? existing.salePrice)`
         - Actualizar `target` con estos valores.
         - Reasignar posibles `SaleItem.quantityStockId` si existieran (seguridad referencial futura) y eliminar (`delete`) la fila origen `existing` en la misma transacción.
       - **Caso B (`target` no existe):**
         - Actualizar `existing` con `companyId: dto.companyId` y los precios indicados, preservando `quantity` y `lastInboundAt`.
     - Si no cambia `companyId`: actualizar `costPrice` / `salePrice` en `existing` preservando `quantity` y `lastInboundAt`.
  5. Registrar evento `UPDATE_QUANTITY_STOCK` en `AuditLog` (indicando `merged: true/false`, `mergedFromId`, `previousCompanyId`, `newCompanyId`, `costPrice`, `salePrice`).
  6. Retornar `QuantityStockResponseDto` completo (incluyendo `createdAt`, `lastInboundAt`, `updatedAt`, `companyName`, `companyRuc`).

---

### 2.4. Auditoría Completa de Base de Datos (`prisma/schema.prisma` y Supabase)

#### Inventario y Clasificación de las 19 Tablas Reales en Supabase

| # | Tabla SQL (`@@map`) | Modelo Prisma | Filas en Supabase | Propósito / Módulo | Clasificación | Acción Fase 1.6 |
| :-: | :--- | :--- | :---: | :--- | :--- | :--- |
| 1 | `users` | `User` | 8 | Personal, credenciales bcrypt, rol RBAC y puesto asignado (`auth`, `users`). | **Activa en Producción** | Mantener (+ quitar relaciones a tabla obsoleta `PassThroughApprovalQueue`). |
| 2 | `locations` | `Location` | 5 | Almacén Central y Puestos de venta (`locations`). | **Activa en Producción** | Mantener intacta. |
| 3 | `companies` | `Company` | 2 | Empresas remitentes/facturadoras multi-empresa (`companies`, Fase 1.5). | **Activa en Producción** | Mantener intacta. |
| 4 | `component_categories` | `ComponentCategory` | 4 | Categorías dinámicas de productos (`categories`). | **Activa en Producción** | Mantener intacta. |
| 5 | `product_catalog` | `ProductCatalog` | 14 | Ficha técnica maestra de modelos y SKU (`catalog`). *(Nota: 2 filas tienen `isSecondHand=true`)*. | **Activa en Producción** | Mantener + agregar `@@index([categoryId, active])`. Quitar relación a `PassThroughApprovalQueue`. *(Ver nota sobre `isSecondHand` abajo)*. |
| 6 | `hardware_items` | `HardwareItem` | 28 | Unidades físicas serializadas (`hardware-items`). *(26 `EN_STOCK`, 2 `DE_BAJA`, 1 `DE_BAJA` con `parentChassisId` legacy)*. | **Activa en Producción** | Mantener + agregar `@@index([catalogId, status])` y `@@index([locationId, status])`. *(Ver nota sobre `parentChassisId`)*. |
| 7 | `quantity_stocks` | `QuantityStock` | 11 | Fuente única de saldos físicos por `(catalogId, locationId, companyId)` (`quantity-stock`). | **Activa en Producción** | Agregar `createdAt`, `lastInboundAt` + `@@index([catalogId])`, `@@index([locationId])`. Corregir desync de 1 fila en Supabase. |
| 8 | `internal_transfers` | `InternalTransfer` | 2 | Cabecera de guías de distribución directa (`transfers`, Fase 2). | **Activa en Producción** | Mantener intacta. |
| 9 | `internal_transfer_items` | `InternalTransferItem` | 3 | Detalle de ítems serializados y cuantitativos por guía (`transfers`, Fase 2). | **Activa en Producción** | Mantener intacta. |
| 10 | `audit_logs` | `AuditLog` | 282 | Bitácora inalterable transversal y Hoja de Vida M6 (`audit-logs`). | **Activa en Producción** | Agregar `@@index([module, createdAt])` y `@@index([userId])`. |
| 11 | `technical_service_orders` | `TechnicalServiceOrder` | 0 | Órdenes de taller y servicio técnico (M7). | **En espera (Fase 3)** | Mantener para Fase 3. |
| 12 | `service_items` | `ServiceItem` | 0 | Repuestos/componentes consumidos en órdenes de servicio (M7). | **En espera (Fase 3)** | Mantener para Fase 3. |
| 13 | `sales` | `Sale` | 0 | Cabecera de ventas POS (M2). | **Reservada (Fase 4)** | Mantener para Fase 4. |
| 14 | `sale_items` | `SaleItem` | 0 | Detalle de ítems vendidos en POS (M2). | **Reservada (Fase 4)** | Limpiar columnas obsoletas `isPassThrough`, `isUpgradeReplacement` y relación `passThroughRecord`. |
| 15 | `audit_sessions` | `AuditSession` | 0 | Cabecera de sesiones de auditoría express móvil (M4). | **Reservada (Fase 4)** | Mantener para Fase 4. |
| 16 | `audit_items` | `AuditItem` | 0 | Ítems escaneados y discrepancias de auditoría física (M4). | **Reservada (Fase 4)** | Mantener para Fase 4. |
| 17 | `cash_closings` | `CashClosing` | 0 | Cierres diarios de caja por puesto (M8). | **Reservada (Fase 4)** | Limpiar columna obsoleta `passThroughExpenses`. |
| 18 | `second_hand_approval_queue` | `SecondHandApprovalQueue` | 0 | Cola de aprobación de piezas usadas extraídas en upgrades. | **Obsoleta (Descartada)** | **ELIMINAR** tabla del schema y BD (0 filas, 0 referencias en código). |
| 19 | `pass_through_approval_queue` | `PassThroughApprovalQueue` | 0 | Cola de aprobación de compras/pases rápidos de puestos vecinos. | **Obsoleta (Descartada)** | **ELIMINAR** tabla del schema y BD (0 filas, 0 referencias en código). |

#### Auditoría de Enums e Índices Existentes
- **Enums actuales (9):**
  - `Role` (`ADMIN`, `ENCARGADO_ALMACEN`, `VENDEDOR`, `TECNICO`) — Activo.
  - `LocationType` (`ALMACEN_CENTRAL`, `PUESTO`) — Activo.
  - `TransferType` (`DIRECTO`) y `TransferStatus` (`COMPLETED`) — Activos.
  - `ServiceStatus` (6 estados) — Reservado Fase 3.
  - `EntryMethod`, `PaymentMethod` — Reservados Fase 4.
  - `ApprovalStatus` (`PENDING`, `APPROVED`, `REJECTED`) — **OBSOLETO**: solo usado por las 2 colas eliminadas. **Eliminar** en Fase 1.6.
  - `ItemStatus` (`EN_STOCK`, `VENDIDO`, `SEGUNDA_MANO_PENDIENTE`, `EN_GARANTIA`, `DE_BAJA`) — **PRECAUCIÓN**: `SEGUNDA_MANO_PENDIENTE` tiene 0 filas en Supabase, pero `frontend-web` lo incluye en diccionarios de renderizado y filtros (`InventoryPage.tsx`, `CatalogPage.tsx`, `CatalogUnitsPanel.tsx`, `InventoryLabelsPage.tsx`). Mantener en el enum hasta que el frontend lo remueva (o conservar sin uso activo) para evitar incompatibilidad si alguien filtra por ese estado.
- **Índices nuevos obligatorios a crear en `prisma/schema.prisma`:**
  - `ProductCatalog`: `@@index([categoryId, active])` (acelera filtros de `GET /catalog?categoryId=...&active=true`).
  - `HardwareItem`: `@@index([catalogId, status])` y `@@index([locationId, status])` (acelera `available-serials`, `findDetailWithStockSummary` y conteos de integridad).
  - `QuantityStock`: `@@index([catalogId])` y `@@index([locationId])` (acelera el `groupBy` de `GET /catalog`, `GET /catalog/:id` y filtros en `GET /quantity-stock`).
  - `AuditLog`: `@@index([module, createdAt])` y `@@index([userId])` (acelera `GET /audit-logs` que hoy solo tiene PK `id` con 282+ registros).

#### Estrategia de Limpieza en Dos Etapas (Cero Ruptura con Frontend)

1. **Etapa A — Limpieza Inmediata en Fase 1.6 (100% segura hoy):**
   - **Base de datos (`prisma/schema.prisma`):**
     - Eliminar modelos `SecondHandApprovalQueue` (`second_hand_approval_queue`) y `PassThroughApprovalQueue` (`pass_through_approval_queue`), junto con sus relaciones inversas en `User`, `ProductCatalog`, `HardwareItem`, `SaleItem`.
     - Eliminar enum `ApprovalStatus`.
     - Eliminar columnas `SaleItem.isPassThrough`, `SaleItem.isUpgradeReplacement`, `CashClosing.passThroughExpenses`.
   - **Código muerto en `backend-api` (0 referencias en `frontend-web`):**
     - Eliminar `CreatePassThroughCatalogModelUseCase` y `CreatePassThroughCatalogModelCommandDto` (nunca estuvo conectado a ningún controlador HTTP).
     - Eliminar endpoint `POST /hardware-items/approve-used`, `ApproveUsedComponentUseCase`, `ApproveUsedComponentCommandDto`, `ApproveUsedComponentHttpDto` (verificado: 0 llamadas en `frontend-web`).
     - Eliminar métodos de dominio muertos `attachChild` y `detachChild` en `HardwareItemEntity` (no tienen endpoints HTTP ni uso en casos de uso).
2. **Etapa B — Deprecación Coordinada Post-Handoff (`FRONTEND_HANDOFF.md` -> Fase 1.6b):**
   - **`HardwareItem.parentChassisId` / `parentChassis` / `components` y query `onlyParents`:**
     - **Por qué no se borra hoy:** `frontend-web/src/modules/inventory/pages/QuantityStockPage.tsx` (línea 130) envía `onlyParents: true` a `GET /hardware-items`, y `ValidationPipe` (`forbidNonWhitelisted: true`) devolvería `400 Bad Request` si se elimina del DTO. Además `logistics` (`useTransferResources.ts`, `validation.ts`) y `InventoryPage.tsx` leen `parentChassisId` / `components`.
     - **Plan:** Se mantiene compatible en Fase 1.6 (marcando `@deprecated` en Swagger), se limpia la 1 fila legacy `DE_BAJA` en Supabase (`parentChassisId = null`), se instruye en `FRONTEND_HANDOFF.md` dejar de enviar `onlyParents` y quitar referencias UI, y tras el deploy frontend se elimina la columna auto-referencial en Fase 1.6b.
   - **`ProductCatalog.isSecondHand` y `ItemStatus.SEGUNDA_MANO_PENDIENTE`:**
     - **Por qué no se borra hoy:** `frontend-web` (`CatalogForm.tsx` / `catalogService.ts`) envía `isSecondHand` en `POST /catalog` y `PATCH /catalog/:id` (rechazado con `400` si se quita del DTO), y 2 registros en Supabase tienen `isSecondHand = true`.
     - **Decisión de negocio recomendada:** Conservar `isSecondHand` como atributo descriptivo opcional de catálogo (*Nuevo vs. Segunda Mano*) si el negocio sigue vendiendo equipos seminuevos sin cola de aprobación, o deprecarlo coordinadamente tras actualizar `CatalogForm.tsx`.

---

## 3. Saneamiento de Datos Reales en Supabase

Durante la auditoría de Supabase se detectaron 2 anomalías puntuales de datos históricos de pruebas:
1. **Desajuste `QuantityStock` vs `HardwareItem` en `catalogId = 2a1143a1-5ddb-40fd-a112-695c7fb603fb`:**
   - `quantity_stocks` en Almacén Central (`ed85bb8e-...`) tiene `quantity = 4`, pero solo hay 2 `HardwareItem` `EN_STOCK` en Almacén Central y 2 en Puesto 102 (`9547ad29-...`) para la empresa `10bd5ae0-ad2f-449a-93e3-69bd3f012724`.
   - **Saneamiento al desplegar Fase 1.6:** Reconciliar `quantity_stocks` en Almacén Central a `2` e insertar/ajustar `quantity = 2` en Puesto 102 (`9547ad29-...`) para que `quantity_stocks` coincida al 100% con los `HardwareItem` `EN_STOCK`.
2. **Registro legacy con `parentChassisId` en `hardware_items`:**
   - El ítem `96f714b2-fb74-4f7c-a4e9-58bd60b7955a` (`SDD-CLOSE-1795144709524-C`, estado `DE_BAJA`) tiene `parentChassisId = 553719a2-367c-422c-89e7-c3dcfec0828f`. Se puede limpiar a `NULL` antes de la futura remoción de la columna.

---

## 4. Criterios de Verificación de la Implementación

Cuando se apruebe este plan y se ejecuten las tareas de `tasks.md`:
1. `npx prisma validate`, `npx prisma db push` (o migración segura) y `npx prisma generate` con Prisma `5.22.0` sin pérdida de datos activos.
2. Verificar cumplimiento estricto de Arquitectura Hexagonal (`domain/` y `application/` sin imports de `@prisma/client` ni `@nestjs/swagger` — nota: verificar `CreateDirectTransferUseCase` en el futuro si aplica, y mantener los módulos modificados 100% puros).
3. Cobertura de pruebas unitarias (`npm test`) para:
   - `GetCatalogItemsUseCase` y `PrismaCatalogRepository.findAll` (con y sin `locationId`, verificando `totalStock`, `centralStock`, `puestosStock`, `categoryName`).
   - `UpdateCatalogItemUseCase` (edición de `sku`, colisión `409`, bloqueo `400` al cambiar `isSerialized` con stock físico).
   - `UpdateHardwareItemUseCase` (edición de `color`, `serialNumber`, `companyId`, `locationId`, `status`, y todas las ramas de sincronización atómica con `QuantityStock`).
   - `UpdateQuantityStockUseCase` (edición de precios, rechazo `400` en serializados, reasignación de `companyId` sin colisión y con fusión atómica preservando `lastInboundAt` más reciente).
   - `GetBarcodeLabelUseCase`, `GetBatchBarcodeLabelsUseCase` y `PrintModelBarcodeLabelsUseCase` (verificando `entryDate`, `lastInboundAt` y fallback a `ProductCatalog.createdAt`).
   - `UnifiedInventoryInboundUseCase`, `InboundQuantityStockUseCase`, `AdjustQuantityStockUseCase`, `CreateDirectTransferUseCase` (verificando que `lastInboundAt` SOLO cambie en ingresos).
4. `npm run build` con 0 errores de TypeScript, `npm run lint` sin errores, y `API_CONTRACTS.md` actualizado.
