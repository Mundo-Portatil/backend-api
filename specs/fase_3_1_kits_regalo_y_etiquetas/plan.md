# Plan Técnico — Fase 3.1: Kits de Regalo (Backend + Frontend) y Ajustes de Etiquetas Térmicas

## 1. Resumen Ejecutivo y Alcance
La Fase 3.1 tiene dos objetivos complementarios en **Full-Stack** (`backend-api` + `frontend-web`), siguiendo estrictamente `@specs/CONSTITUTION.md` y `@specs/fase_3_1_kits_regalo_y_etiquetas/spec.txt`:

1. **Módulo de Kits de Regalo (`gift-kits`):**
   - Implementar la gestión CRUD completa de plantillas reutilizables de regalos en `backend-api` (`src/modules/gift-kits/`) bajo Arquitectura Monolito Modular Hexagonal estricta (`domain/` y `application/` 100% libres de imports de `@prisma/client`, `@nestjs/swagger` o `class-validator`) y Prisma v5 (`5.22.0`).
   - Implementar en `frontend-web` la pantalla administrativa de **Kits de Regalo** (`/sales/kits` para `ADMIN` y `ENCARGADO_ALMACEN`) y la integración en el POS (`SaleCreatePage.tsx`) para expandir en un clic un kit en líneas individuales con `isGift: true` y `unitPrice: 0` compatibles con `POST /sales`.
2. **Ajustes de Impresión de Etiquetas Térmicas (`90 × 29 mm`):**
   - Actualizar el generador único compartido (`frontend-web/src/services/printer/labelPdfService.ts`) y su flujo consumidor (`InventoryLabelsPage.tsx`) para:
     - Mostrar `companyName` al lado de `MUNDO PORTÁTIL` en la cabecera (`MUNDO PORTÁTIL | <companyName>`), ajustando dinámicamente tamaño/truncamiento para no colisionar con la fecha de ingreso ni desbordar los `90 mm` de ancho. Si `companyName` es nulo o vacío, renderizar solo `MUNDO PORTÁTIL` sin separador colgante.
     - Imprimir el valor limpio de `barcodeValue` / `serialNumber` sin prefijos `S/N:` ni `SKU:`.
   - Verificar y cubrir con pruebas en `backend-api` que los 3 endpoints de etiquetas devuelvan `barcodeValue` limpio y `companyName` poblado.

---

## 2. Cambios en Base de Datos (`backend-api/prisma/schema.prisma`)

Manteniendo estrictamente **Prisma v5.22.0** (`@prisma/client@5.22.0`):

1. **En `model ProductCatalog`:**
   - Agregar relación inversa:
     ```prisma
     giftKitItems GiftKitItem[]
     ```
2. **Nuevo `model GiftKit` (`@@map("gift_kits")`):**
   ```prisma
   model GiftKit {
     id          String        @id @default(uuid())
     name        String        @unique
     description String?
     active      Boolean       @default(true)
     createdAt   DateTime      @default(now())
     updatedAt   DateTime      @updatedAt

     items       GiftKitItem[]

     @@index([active, name])
     @@map("gift_kits")
   }
   ```
3. **Nuevo `model GiftKitItem` (`@@map("gift_kit_items")`):**
   ```prisma
   model GiftKitItem {
     id        String         @id @default(uuid())
     giftKitId String
     catalogId String
     quantity  Int            @default(1)

     giftKit   GiftKit        @relation(fields: [giftKitId], references: [id], onDelete: Cascade)
     catalog   ProductCatalog @relation(fields: [catalogId], references: [id])

     @@unique([giftKitId, catalogId])
     @@index([catalogId])
     @@map("gift_kit_items")
   }
   ```
4. **Comandos de validación/sincronización:**
   - `npx prisma validate`
   - `npx prisma db push`
   - `npx prisma generate`

---

## 3. Arquitectura Hexagonal Exacta en `backend-api` (`src/modules/gift-kits/`)

### 3.1. Estructura de Archivos del Nuevo Módulo

```text
backend-api/src/modules/gift-kits/
├── gift-kits.module.ts
├── domain/
│   ├── entities/
│   │   ├── gift-kit.entity.ts
│   │   └── gift-kit-item.entity.ts
│   └── ports/
│       └── out/
│           └── gift-kit-repository.port.ts
├── application/
│   ├── dto/
│   │   ├── create-gift-kit-command.dto.ts
│   │   ├── update-gift-kit-command.dto.ts
│   │   ├── query-gift-kits.dto.ts
│   │   └── gift-kit-response.dto.ts
│   └── use-cases/
│       ├── create-gift-kit.use-case.ts
│       ├── create-gift-kit.use-case.spec.ts
│       ├── get-gift-kits.use-case.ts
│       ├── get-gift-kits.use-case.spec.ts
│       ├── get-gift-kit-detail.use-case.ts
│       ├── get-gift-kit-detail.use-case.spec.ts
│       ├── update-gift-kit.use-case.ts
│       └── update-gift-kit.use-case.spec.ts
└── infrastructure/
    └── adapters/
        ├── in/
        │   └── http/
        │       ├── gift-kits.controller.ts
        │       └── dto/
        │           ├── create-gift-kit.http-dto.ts
        │           ├── update-gift-kit.http-dto.ts
        │           └── query-gift-kits.http-dto.ts
        └── out/
            └── persistence/
                ├── gift-kit.mapper.ts
                └── prisma-gift-kit.repository.ts
```

### 3.2. Capa de Dominio (`domain/`) — Pura (0 imports de Prisma, Swagger o `class-validator`)

1. **`domain/entities/gift-kit-item.entity.ts`:**
   - Propiedades inmutables:
     - `id: string`
     - `giftKitId: string`
     - `catalogId: string`
     - `quantity: number`
     - Campos enriquecidos de lectura (`sku?: string`, `brand?: string`, `model?: string`, `categoryName?: string`, `isSerialized?: boolean`, `catalogActive?: boolean`).
   - Fábrica `GiftKitItemEntity.create({ catalogId, quantity })`:
     - Valida que `catalogId` no esté vacío y que `Number.isInteger(quantity) && quantity >= 1`.

2. **`domain/entities/gift-kit.entity.ts`:**
   - Propiedades inmutables:
     - `id: string`
     - `name: string`
     - `description: string | null`
     - `active: boolean`
     - `createdAt: Date`
     - `updatedAt: Date`
     - `items: GiftKitItemEntity[]`
   - Reglas e invariantes:
     - `GiftKitEntity.create(props)`: exige `name.trim().length > 0`, `items.length >= 1` y unicidad de `catalogId` dentro de `items`. Normaliza `description` (`trim() || null`) y `active` (`true` por defecto).
     - `updateDetails(props)`: actualiza `name`, `description`, `active` y/o `items`, revalidando invariantes (nombre no vacío, al menos 1 ítem y sin `catalogId` repetidos si se envía `items`).

3. **`domain/ports/out/gift-kit-repository.port.ts`:**
   - Token DI: `export const GIFT_KIT_REPOSITORY = Symbol('GIFT_KIT_REPOSITORY');`
   - `GiftKitFilterOptions`: `{ active?: boolean; search?: string }`
   - Interfaz `GiftKitRepositoryPort`:
     - `create(kit: GiftKitEntity, tx?: unknown): Promise<GiftKitEntity>`
     - `findById(id: string, tx?: unknown): Promise<GiftKitEntity | null>`
     - `findByNameCaseInsensitive(name: string, excludeId?: string, tx?: unknown): Promise<GiftKitEntity | null>`
     - `findAll(options?: GiftKitFilterOptions): Promise<GiftKitEntity[]>`
     - `update(kit: GiftKitEntity, replaceItems: boolean, tx?: unknown): Promise<GiftKitEntity>`

### 3.3. Capa de Aplicación (`application/`) — Pura (0 imports de Prisma, Swagger o `class-validator`)

1. **DTOs de Aplicación (`application/dto/`):**
   - `create-gift-kit-command.dto.ts`: `{ name: string; description?: string | null; active?: boolean; items: Array<{ catalogId: string; quantity: number }> }`
   - `update-gift-kit-command.dto.ts`: `{ name?: string; description?: string | null; active?: boolean; items?: Array<{ catalogId: string; quantity: number }> }`
   - `query-gift-kits.dto.ts`: `{ active?: boolean; search?: string }`
   - `gift-kit-response.dto.ts`:
     - `GiftKitItemResponseDto`: `{ id, catalogId, sku, brand, model, categoryName, isSerialized, quantity }`
     - `GiftKitResponseDto`: `{ id, name, description, active, createdAt, updatedAt, items: GiftKitItemResponseDto[] }`

2. **Casos de Uso (`application/use-cases/`):**
   - **`CreateGiftKitUseCase`:**
     - Inyecta `GIFT_KIT_REPOSITORY`, `CATALOG_REPOSITORY` (exportado por `CatalogModule`) y `AUDIT_LOG_PORT` (global desde `AuditLogsModule`).
     - Valida unicidad de `name` (case-insensitive) $\rightarrow$ `ConflictException` (`409`).
     - Valida al menos 1 ítem, `quantity >= 1` entero y sin `catalogId` duplicados $\rightarrow$ `BadRequestException` (`400`).
     - Verifica cada `catalogId` vía `catalogRepository.findById(catalogId)`:
       - Si no existe $\rightarrow$ `NotFoundException` (`404`) o `BadRequestException` (`400`) coherente con el resto del proyecto (usaremos `BadRequestException` si está inactivo o no existe, o `NotFoundException` si no existe y `BadRequestException` si `!catalog.active`). Documentar explícitamente en `API_CONTRACTS.md`.
     - Crea el kit con `giftKitRepository.create(entity)` y registra `CREATE_GIFT_KIT` en `AuditLogPort` (`module: 'gift-kits'`).
   - **`GetGiftKitsUseCase`:**
     - Ejecuta `giftKitRepository.findAll({ active, search })` y mapea a `GiftKitResponseDto[]` con ítems expandidos (`sku`, `brand`, `model`, `categoryName`, `isSerialized`, `quantity`).
   - **`GetGiftKitDetailUseCase`:**
     - Busca por UUID vía `giftKitRepository.findById(id)`; si no existe lanza `NotFoundException` (`404`).
   - **`UpdateGiftKitUseCase`:**
     - Inyecta `GIFT_KIT_REPOSITORY`, `CATALOG_REPOSITORY`, `TRANSACTION_MANAGER_PORT` y `AUDIT_LOG_PORT`.
     - Busca el kit existente (`404` si no existe).
     - Si cambia `name`, valida unicidad case-insensitive excluyendo `id` (`409`).
     - Si se envía `items`: valida mínimo 1 ítem, sin duplicados, `quantity >= 1`, y verifica existencia + `active === true` de todos los `catalogId` en `CATALOG_REPOSITORY`.
     - Ejecuta `transactionManager.runInTransaction(async (tx) => giftKitRepository.update(updatedEntity, hasItemsChange, tx))` para reemplazar atómicamente los `gift_kit_items` junto con los metadatos del kit.
     - Registra `UPDATE_GIFT_KIT` en `AuditLogPort` (`module: 'gift-kits'`, incluyendo `changes` y `itemsCount`).

### 3.4. Capa de Infraestructura (`infrastructure/`) y Cableado

1. **Persistencia (`infrastructure/adapters/out/persistence/`):**
   - `gift-kit.mapper.ts`: traduce filas Prisma (`GiftKit & { items: (GiftKitItem & { catalog: ProductCatalog & { category: ComponentCategory } })[] }`) $\leftrightarrow$ `GiftKitEntity` / `GiftKitItemEntity`.
   - `prisma-gift-kit.repository.ts`:
     - `include` estándar de ítems: `{ items: { include: { catalog: { include: { category: true } } }, orderBy: { catalog: { brand: 'asc' } } } }`.
     - `findByNameCaseInsensitive`: `findFirst({ where: { name: { equals: name.trim(), mode: 'insensitive' }, ...(excludeId ? { NOT: { id: excludeId } } : {}) } })`.
     - `findAll`:
       - Si `active !== undefined`: `where.active = active`, `orderBy: { name: 'asc' }`.
       - Si `active === undefined`: `orderBy: [{ active: 'desc' }, { name: 'asc' }]` (activos arriba, inactivos abajo).
       - Si `search` tiene texto: `where.OR = [{ name: { contains: term, mode: 'insensitive' } }, { description: { contains: term, mode: 'insensitive' } }]`.
     - `update(kit, replaceItems, tx)`: dentro de `tx` (recibida de `TransactionManagerPort`), si `replaceItems` es `true`, ejecuta `await client.giftKitItem.deleteMany({ where: { giftKitId: kit.id } })` seguido de `client.giftKit.update({ where: { id: kit.id }, data: { name, description, active, items: { create: ... } }, include })`.
2. **Adaptador HTTP (`infrastructure/adapters/in/http/`):**
   - `dto/create-gift-kit.http-dto.ts`: validadores `class-validator` (`@IsString`, `@IsNotEmpty`, `@IsOptional`, `@IsBoolean`, `@IsArray`, `@ArrayMinSize(1)`, `@ValidateNested({ each: true })`, `@IsUUID('4')`, `@IsInt`, `@Min(1)`) + decoradores `@ApiProperty` / `@ApiPropertyOptional`.
   - `dto/update-gift-kit.http-dto.ts`: campos opcionales con `@ArrayMinSize(1)` si se envía `items`.
   - `dto/query-gift-kits.http-dto.ts`: `active?: boolean` (transformado o con `ParseBoolPipe`), `search?: string`.
   - `gift-kits.controller.ts` (`@ApiTags('Gift Kits')`, `@ApiBearerAuth()`, `@UseGuards(JwtAuthGuard, RolesGuard)`, `@Controller('gift-kits')`):
     - `POST /gift-kits` (`@Roles(Role.ADMIN, Role.ENCARGADO_ALMACEN)`)
     - `GET /gift-kits` (`@Roles(Role.ADMIN, Role.ENCARGADO_ALMACEN, Role.VENDEDOR, Role.TECNICO)`)
     - `GET /gift-kits/:id` (`@Roles(Role.ADMIN, Role.ENCARGADO_ALMACEN, Role.VENDEDOR, Role.TECNICO)`, `ParseUUIDPipe({ version: '4' })`)
     - `PATCH /gift-kits/:id` (`@Roles(Role.ADMIN, Role.ENCARGADO_ALMACEN)`, `ParseUUIDPipe({ version: '4' })`)
3. **Módulo y Registro:**
   - `src/modules/gift-kits/gift-kits.module.ts`: importa `CatalogModule` (exporta `CATALOG_REPOSITORY`); provee los 4 casos de uso y `{ provide: GIFT_KIT_REPOSITORY, useClass: PrismaGiftKitRepository }`; exporta `GIFT_KIT_REPOSITORY` y los casos de uso.
   - `src/app.module.ts`: importar `GiftKitsModule`.
4. **Contrato Oficial (`backend-api/specs/API_CONTRACTS.md`):**
   - Documentar los 4 endpoints de `Gift Kits` (Sección 5.1 o nueva Sección de Fase 3.1 + fila resumen en Sección 6).

---

## 4. Arquitectura e Integración Exacta en `frontend-web` para Kits de Regalo

### 4.1. Rutas y Navegación (Dónde se agrega al menú)

1. **`frontend-web/src/router/routes.ts`:**
   - Agregar constante de ruta:
     ```ts
     salesKits: '/sales/kits',
     ```
2. **`frontend-web/src/components/layout/navigation.ts`:**
   - Dentro del ítem principal `id: 'sales'` (`label: 'Ventas'`, `group: 'operations'`, `roles: ['ADMIN', 'ENCARGADO_ALMACEN', 'VENDEDOR', 'TECNICO']`), agregar un nuevo hijo en `children`:
     ```ts
     {
       id: 'sales-kits',
       label: 'Kits de regalo',
       to: ROUTES.salesKits,
       roles: ['ADMIN', 'ENCARGADO_ALMACEN'],
       activePaths: [ROUTES.salesKits],
     },
     ```
   - Esto ubica **Kits de regalo** directamente en el submenú de **Ventas**, visible únicamente para `ADMIN` y `ENCARGADO_ALMACEN`, manteniendo la coherencia con `navigation.test.ts` (donde `child.roles` es subconjunto de `sales.roles` y `child.to` existe en `ROUTES`).
3. **`frontend-web/src/router/index.tsx`:**
   - Cargar en lazy `GiftKitsPage` y registrar `<Route path={ROUTES.salesKits} element={<RoleGuard allowedRoles={SALES_MANAGEMENT_ROLES}><DeferredRoute><GiftKitsPage /></DeferredRoute></RoleGuard>} />` **antes** de `<Route path={`${ROUTES.sales}/:id`} ... />` para evitar que `:id` capture `'kits'`.

### 4.2. Archivos Nuevos y Modificados en `frontend-web` (Gestión CRUD + POS)

| Archivo | Acción | Responsabilidad |
|---|---|---|
| `src/modules/sales/giftKitModels.ts` | **Crear** | Tipos `GiftKit`, `GiftKitItem`, `CreateGiftKitInput`, `UpdateGiftKitInput`, `GiftKitQuery`. |
| `src/modules/sales/services/giftKitService.ts` | **Crear** | Cliente Axios para `GET /gift-kits`, `GET /gift-kits/:id`, `POST /gift-kits`, `PATCH /gift-kits/:id`. |
| `src/modules/sales/services/giftKitService.test.ts` | **Crear** | Pruebas unitarias del servicio HTTP. |
| `src/modules/sales/components/GiftKitForm.tsx` | **Crear** | Formulario reutilizable de creación/edición: nombre, descripción, estado activo y tabla editable de componentes usando `CatalogProductPicker` (`activeOnly={true}`) + cantidad (`>= 1`) + prevención de `catalogId` duplicados. |
| `src/modules/sales/pages/GiftKitsPage.tsx` | **Crear** | Pantalla CRUD de Kits de Regalo: buscador, filtro `Todos / Activos / Inactivos`, listado con detalle de productos incluidos, botones `Registrar kit`, `Editar` y toggle rápido `Activar / Desactivar` (`PATCH /gift-kits/:id`). |
| `src/modules/sales/pages/GiftKitsPage.test.tsx` | **Crear** | Pruebas de renderizado, filtros, creación, edición y activación/desactivación. |
| `src/modules/sales/components/SaleGiftKitPicker.tsx` | **Crear** | Selector **"Agregar Kit de Regalo"** para el POS: lista kits activos (`GET /gift-kits?active=true`), muestra sus ítems, permite elegir sede de retiro (`sourceLocationId`, preseleccionada con la sede de venta) y resolver empresa/stock/series antes de expandir al carrito. |
| `src/modules/sales/draftModels.ts` | **Modificar** | Agregar acción `{ type: 'addLines'; lines: SaleDraftLine[] }` en `saleDraftReducer` para insertar todas las líneas expandidas de un kit en bloque preservando deduplicación de `serial` y acumulación segura de `quantity`. |
| `src/modules/sales/components/SaleLinesList.tsx` | **Modificar** | Extender la visualización de `Regalo` (`isGift`) a líneas `serial` (badge/checkbox `Regalo` además de `quantity`) para que los ítems serializados agregados desde un kit muestren claramente `isGift: true`, precio bloqueado en `S/ 0.00` y puedan ajustarse o quitarse. |
| `src/modules/sales/pages/SaleCreatePage.tsx` | **Modificar** | Agregar el botón/pestaña **"Agregar Kit de Regalo"** (`entryMode: 'own' \| 'pass' \| 'kit'`) en el panel izquierdo del POS conectando `SaleGiftKitPicker` con `dispatch({ type: 'addLines', lines })`. |
| `src/modules/sales/pages/SaleCreatePage.test.tsx` | **Modificar** | Cubrir el flujo completo de seleccionar un kit en el POS, expandirlo en líneas `isGift: true` (cuantitativos y serializados con `quantity > 1`) y emitir `POST /sales`. |
| `src/modules/foundation/audit-logs/actionTranslations.ts` y `moduleTranslations.ts` | **Modificar** | Traducir `CREATE_GIFT_KIT`, `UPDATE_GIFT_KIT` y módulo `'gift-kits': 'Kits de regalo'` en Bitácora. |
| `src/router/routes.ts`, `src/router/index.tsx`, `src/components/layout/navigation.ts`, `src/router/router.test.tsx` | **Modificar** | Registrar `/sales/kits`, menú lateral `Kits de regalo` y pruebas de acceso por rol. |

### 4.3. Cómo se Expande un Kit en Líneas `isGift: true` dentro del Formulario de Ventas

Al seleccionar un kit en `SaleGiftKitPicker.tsx`, se toma por defecto `sourceLocationId = effectiveLocationId` (la sede seleccionada en la cabecera de la venta, editable por el usuario en el selector del kit):

1. **Ítem cuantitativo (`kitItem.isSerialized === false`):**
   - Se consulta `listQuantityStock({ locationId: selectedLocationId, catalogItemId: kitItem.catalogId, page: 1, limit: 100 })` filtrando registros con `quantity > 0`.
   - **Resolución de empresa (`companyId`):**
     - Si el carrito (`draft.lines`) ya contiene líneas propias, se prioriza el `companyId` ya presente en `getOwnCompanyIds(draft.lines)[0]` para cumplir la regla de **empresa única por comprobante**.
     - Si no hay líneas propias y existe una sola empresa con stock en esa sede, se preselecciona automáticamente; si hay varias empresas, el selector en `SaleGiftKitPicker` permite elegir cuál descontar.
     - Se descuenta del stock disponible lo ya encolado en `draft.lines` (`remainingStock = stock.quantity - queuedQty`). Si `remainingStock < kitItem.quantity`, se advierte en pantalla antes de agregar (permitiendo cambiar de sede o ajustar).
   - Se genera **1 línea `QuantitySaleLine`**:
     ```ts
     {
       lineId: `qty:${kitItem.catalogId}:${sourceLocationId}:${companyId}:gift:${crypto.randomUUID()}`,
       kind: 'quantity',
       catalogId: kitItem.catalogId,
       label: `${kitItem.brand} ${kitItem.model}`.trim(),
       sourceLocationId,
       sourceLocationName,
       companyId,
       companyName,
       quantity: kitItem.quantity,
       available: stock.quantity,
       unitPrice: 0,
       isGift: true,
     }
     ```
2. **Ítem serializado (`kitItem.isSerialized === true`):**
   - Se consultan las series disponibles con `getAvailableSerials(kitItem.catalogId, selectedLocationId)` (excluyendo las series ya presentes en `draft.lines` y filtrando por `companyId` si el carrito ya tiene empresa fijada).
   - De acuerdo con `spec.txt` §2.3.2, **si `kitItem.quantity > 1`, se expande en `kitItem.quantity` ranuras/líneas individuales de `1` unidad** para asignar una serie física (`hardwareItemId`) a cada una.
   - El encargado puede seleccionar (o escanear) las `kitItem.quantity` series (o elegir cambiar la sede de consulta si alguna serie está en otra sede).
   - Al confirmar **"Agregar kit a la venta"**, cada unidad genera **1 línea `SerialSaleLine`**:
     ```ts
     {
       lineId: `serial:${unit.id}`,
       kind: 'serial',
       hardwareItemId: unit.id,
       serialNumber: unit.serialNumber,
       label: `${kitItem.brand} ${kitItem.model}`.trim(),
       sourceLocationId: unit.locationId,
       sourceLocationName,
       companyId: unit.companyId ?? '',
       companyName: unit.companyName ?? 'Empresa registrada',
       unitPrice: 0,
       isGift: true,
     }
     ```
3. **Ajuste posterior antes de emitir (`POST /sales`):**
   - Una vez expandidas las líneas en `draft.lines`, el encargado puede eliminar cualquier línea desde `SaleLinesList.tsx`, cambiar su precio o desmarcar `Regalo`, y `toCreateSaleInput(draft)` envía cada línea con `isGift: true` y `unitPrice: 0` hacia `POST /sales`.

---

## 5. Análisis Exacto y Plan de Ajustes en Etiquetas Térmicas

### 5.1. Inventario de Archivos Actuales Involucrados

1. **`frontend-web/src/services/printer/labelPdfService.ts` (Generador único de SVG preview + PDF + impresión):**
   - **Cabecera actual (líneas 87-90):**
     ```ts
     const headerY = 4.6;
     const headerSize = 5.2;
     const texts: LabelText[] = [
       { text: 'MUNDO PORTÁTIL', x: MARGIN_MM, y: headerY, size: headerSize, bold: true, align: 'left' },
       { text: ingressDate, x: width - MARGIN_MM, y: headerY, size: headerSize, bold: false, align: 'right' },
     ];
     ```
   - **Pie / código impreso actual (línea 106):**
     ```ts
     const footerText = `${label.serialNumber ? 'S/N: ' : 'SKU: '}${label.serialNumber ?? label.barcodeValue}`;
     ```
   - **Contrato `PrintableBarcodeLabel` (líneas 5-13):** actualmente carece de `companyName?: string | null`.
   - Tanto `createLabelsPreviewPages()` (usado por `LabelPreviewDialog.tsx` y `printLabelSheets()`) como `buildLabelsPdf()` / `downloadLabelsPdf()` / `openLabelsPdf()` consumen `planLabelSheets()`, por lo que esta única capa controla **todos** los formatos de vista previa e impresión térmica (`90 × 29 mm`).

2. **`frontend-web/src/modules/inventory/pages/InventoryLabelsPage.tsx` (Flujo único de impresión individual, lote por series y por modelo/SKU):**
   - Línea 22 (`type LabelData`): actualmente no declara `companyName?: string | null`.
   - Líneas 149-157 (`generate`): mapea la respuesta de `getBatchLabels` (series) o `getModelLabels` (SKU) hacia `PrintableBarcodeLabel[]`. Aunque hace `...label`, tipar explícitamente `companyName?: string | null` en `LabelData` y `PrintableBarcodeLabel` asegura propagación controlada y verificable en tests.

3. **`frontend-web/src/modules/inventory/components/BarcodeLabelsPanel.tsx` (Tarjetas HTML informativas de lote):**
   - Línea 108: ya renderiza `{label.barcodeValue}` puro (sin `S/N` ni `SKU`).
   - Línea 115: ya muestra `{label.companyName}` debajo de la ubicación. No requiere cambios de diseño de etiqueta térmica, pero se valida su coherencia.

4. **`frontend-web/src/modules/inventory/components/LabelPreviewDialog.tsx`:**
   - Renderiza directamente los SVG `sheets` producidos por `createLabelsPreviewPages()` y en `sr-only` (línea 58) ya usa `{label.title} · {label.barcodeValue}` sin prefijos. No necesita cambios de renderizado salvo verificar tests.

5. **`backend-api` (Los 3 endpoints de etiquetas):**
   - `GET /hardware-items/:id/barcode-label` $\rightarrow$ `src/modules/hardware-items/application/use-cases/get-barcode-label.use-case.ts` (líneas 54 y 61): devuelve `barcodeValue: item.serialNumber` (limpio) y `companyName: item.companyName` (poblado desde `PrismaHardwareItemRepository.findById` con `include: { company: true }`).
   - `POST /hardware-items/barcode-labels/batch` $\rightarrow$ `src/modules/hardware-items/application/use-cases/get-batch-barcode-labels.use-case.ts` (líneas 69 y 76): devuelve `barcodeValue: item.serialNumber` (limpio) y `companyName: item.companyName` (poblado).
   - `POST /inventory/barcode-labels/by-model` $\rightarrow$ `src/modules/inventory/application/use-cases/print-model-barcode-labels.use-case.ts` (líneas 121 y 130): devuelve `barcodeValue: catalogItem.sku` (limpio) y `companyName: resolvedCompanyName` (resuelto desde `dto.companyId` o desde el último `QuantityStock` encontrado en la ubicación; `null` si no hay stock ni `companyId` seleccionado).
   - Verificación en backend: agregar/asegurar aserciones en specs (`get-barcode-label.use-case.spec.ts` y `print-model-barcode-labels.use-case.spec.ts`) validando que `barcodeValue` no tenga prefijos `S/N`/`SKU` y `companyName` venga poblado cuando existe empresa.

### 5.2. Diseño Detallado de Cabecera sin Desbordamiento y Código Limpio en `labelPdfService.ts`

1. **Cabecera (`MUNDO PORTÁTIL` + `companyName` + `ingressDate` en ancho `90 mm`):**
   - Dimensiones disponibles: `width = 90 mm`, `MARGIN_MM = 3 mm` $\Rightarrow$ `usableWidth = 84 mm`.
   - Medir el ancho exacto de la fecha derecha (`ingressDate`, ej. `12/12/2026`):
     ```ts
     measure.setFont('helvetica', 'normal');
     measure.setFontSize(headerSize);
     const dateWidth = measure.getTextWidth(ingressDate);
     const headerGapMm = 2.5;
     const maxHeaderLeftWidth = usableWidth - dateWidth - headerGapMm;
     ```
   - Construir el texto izquierdo:
     - Normalizar `const cleanCompany = label.companyName?.trim();`
     - Si `!cleanCompany`: `headerLeftText = 'MUNDO PORTÁTIL'`.
     - Si `cleanCompany`: `headerLeftText = `MUNDO PORTÁTIL | ${cleanCompany}``.
   - Ajuste dinámico de fuente y truncamiento seguro (sin colisionar jamás con `ingressDate`):
     - Probar con `measure.setFont('helvetica', 'bold')` reduciendo el tamaño de fuente desde `5.2 pt` en pasos de `0.2 pt` hasta un mínimo legible de `3.6 pt` mientras `measure.getTextWidth(headerLeftText) > maxHeaderLeftWidth`.
     - Si aún en `3.6 pt` el nombre de la empresa fuese extremadamente largo y superara `maxHeaderLeftWidth`, truncar `cleanCompany` carácter por carácter añadiendo `'…'` (conservando siempre el prefijo `'MUNDO PORTÁTIL | '`) hasta cumplir `measure.getTextWidth(candidate) <= maxHeaderLeftWidth`.
     - De esta forma:
       - Empresas habituales (ej. `MUNDO PORTÁTIL | Mundo Portátil S.A.C.`) se muestran completas en una sola línea limpia encima del divisor `dividerY = 6.2`.
       - Empresas muy largas nunca pisan la fecha `DD/MM/YYYY` ni desbordan el ancho físico de `90 mm`.
       - Si `companyName` viene `null` / `undefined` / `''`, se muestra exactamente `MUNDO PORTÁTIL` sin `|` ni `-` colgante.

2. **Limpieza del código impreso (sin `S/N:` ni `SKU:`):**
   - En `labelPdfService.ts` (línea 106), reemplazar:
     ```ts
     const footerText = `${label.serialNumber ? 'S/N: ' : 'SKU: '}${label.serialNumber ?? label.barcodeValue}`;
     ```
     por una función helper `formatCleanBarcodeFooter(label)`:
     ```ts
     const rawCode = (label.serialNumber ?? label.barcodeValue).trim();
     const footerText = rawCode.replace(/^(?:S\/N|SKU)\s*:\s*/i, '').trim();
     ```
     *(Nota: limpia cualquier prefijo `S/N:` o `SKU:` residual incluso si llegara en datos heredados, manteniendo intactos valores puros como `AAAA`, `AAFDASF`, `SN-1234`, `MP-20261120-AD04D9` o `LOG-M170-GR`.)*

3. **Actualización de pruebas de etiquetas:**
   - `frontend-web/src/services/printer/labelPdfService.test.ts`:
     - Actualizar aserciones antiguas que esperaban `S/N: ...` y `SKU: ...` para exigir el valor limpio (`SN-0`, `SN-1234`, `MO-1`) y verificar explícitamente `not.toContain('S/N')` y `not.toContain('SKU:')`.
     - Agregar pruebas para:
       - `companyName` corto/estándar (`MUNDO PORTÁTIL | Mundo Portátil S.A.C.`) verificando que no solapa en X con `ingressDate`.
       - `companyName` muy largo verificando reducción de fuente / truncamiento dentro de `maxHeaderLeftWidth`.
       - `companyName` ausente/vacío mostrando solo `MUNDO PORTÁTIL` sin separador colgante.
   - `frontend-web/src/modules/inventory/pages/InventoryLabelsPage.test.tsx`:
     - Verificar que `companyName` recibido desde `getBatchLabels` / `getModelLabels` se propague en el arreglo pasado a `createLabelsPreviewPages` y `downloadLabelsPdf`.

---

## 6. Estrategia de Verificación Final
1. **Backend (`backend-api`):**
   - `npx prisma validate`, `npx prisma db push`, `npx prisma generate` (manteniendo Prisma `5.22.0`).
   - `npm test` (incluyendo specs de `gift-kits` y verificación de etiquetas).
   - `npm run lint` y `npm run build` con **0 errores**.
   - Auditar ausencia total de `@prisma/client`, `@nestjs/swagger` y `class-validator` en `src/modules/gift-kits/domain/` y `src/modules/gift-kits/application/`.
   - Actualizar `backend-api/specs/API_CONTRACTS.md` con los endpoints de `Gift Kits`.
2. **Frontend (`frontend-web`):**
   - `npm test` (Vitest) verificando todas las suites nuevas y actualizadas (`labelPdfService.test.ts`, `InventoryLabelsPage.test.tsx`, `navigation.test.ts`, `router.test.tsx`, `giftKitService.test.ts`, `GiftKitsPage.test.tsx`, `SaleCreatePage.test.tsx`).
   - `npm run lint` (ESLint) y `npm run build` (`tsc -b && vite build`) con **0 errores**.
