# Tareas de Implementación — Fase 3.1: Kits de Regalo (Backend + Frontend) y Ajustes de Etiquetas Térmicas

Seguir estrictamente el orden secuencial definido a continuación, respetando `@specs/CONSTITUTION.md`, `@specs/fase_3_1_kits_regalo_y_etiquetas/spec.txt` y `@specs/fase_3_1_kits_regalo_y_etiquetas/plan.md`.

---

## Bloque A: Base de Datos y Módulo `gift-kits` en `backend-api`

### A.1. Esquema Prisma y Sincronización (Prisma v5.22.0)
- [x] **Tarea A.1.1 — Actualizar `backend-api/prisma/schema.prisma`**:
  - Agregar relación inversa `giftKitItems GiftKitItem[]` en `model ProductCatalog`.
  - Crear `model GiftKit` (`@@map("gift_kits")`) con `id`, `name @unique`, `description?`, `active @default(true)`, `createdAt`, `updatedAt`, `items GiftKitItem[]` e índice `@@index([active, name])`.
  - Crear `model GiftKitItem` (`@@map("gift_kit_items")`) con `id`, `giftKitId`, `catalogId`, `quantity @default(1)`, relaciones a `GiftKit` (`onDelete: Cascade`) y `ProductCatalog`, restricción `@@unique([giftKitId, catalogId])` e índice `@@index([catalogId])`.
- [x] **Tarea A.1.2 — Validar y sincronizar base de datos**:
  - Ejecutar `npx prisma validate`.
  - Ejecutar `npx prisma db push` (manteniendo `@prisma/client@5.22.0` y `prisma@5.22.0`).
  - Ejecutar `npx prisma generate` (cliente TypeScript `GiftKit` / `GiftKitItem` generado).

### A.2. Capa de Dominio de `src/modules/gift-kits/` (Pura)
- [x] **Tarea A.2.1 — Entidades de dominio**:
  - Crear `src/modules/gift-kits/domain/entities/gift-kit-item.entity.ts` (validación `catalogId` no vacío y `quantity` entero `>= 1`).
  - Crear `src/modules/gift-kits/domain/entities/gift-kit.entity.ts` (validación de `name` no vacío, mínimo 1 ítem, unicidad de `catalogId` en `items`, método `updateDetails()`).
- [x] **Tarea A.2.2 — Puerto de salida**:
  - Crear `src/modules/gift-kits/domain/ports/out/gift-kit-repository.port.ts` con símbolo `GIFT_KIT_REPOSITORY` e interfaz `GiftKitRepositoryPort` (`create`, `findById`, `findByNameCaseInsensitive`, `findAll`, `update`).

### A.3. Capa de Aplicación de `src/modules/gift-kits/` (Pura)
- [x] **Tarea A.3.1 — DTOs de aplicación**:
  - Crear `src/modules/gift-kits/application/dto/create-gift-kit-command.dto.ts`.
  - Crear `src/modules/gift-kits/application/dto/update-gift-kit-command.dto.ts`.
  - Crear `src/modules/gift-kits/application/dto/query-gift-kits.dto.ts`.
  - Crear `src/modules/gift-kits/application/dto/gift-kit-response.dto.ts` (`GiftKitResponseDto` y `GiftKitItemResponseDto` incluyendo `catalogActive`).
- [x] **Tarea A.3.2 — Casos de uso**:
  - Crear `src/modules/gift-kits/application/use-cases/create-gift-kit.use-case.ts` (validación nombre único case-insensitive, sin `catalogId` duplicados, productos existentes y activos vía `CATALOG_REPOSITORY`, auditoría `CREATE_GIFT_KIT`).
  - Crear `src/modules/gift-kits/application/use-cases/get-gift-kits.use-case.ts` (filtros `active` y `search`, ordenamiento activos arriba / inactivos abajo cuando se omite `active`).
  - Crear `src/modules/gift-kits/application/use-cases/get-gift-kit-detail.use-case.ts` (detalle o `404`).
  - Crear `src/modules/gift-kits/application/use-cases/update-gift-kit.use-case.ts` (edición de metadatos y reemplazo atómico de `items` dentro de `TRANSACTION_MANAGER_PORT`, auditoría `UPDATE_GIFT_KIT`).

### A.4. Capa de Infraestructura, Cableado y Verificación de Etiquetas en Backend
- [x] **Tarea A.4.1 — Adaptador de persistencia Prisma**:
  - Crear `src/modules/gift-kits/infrastructure/adapters/out/persistence/gift-kit.mapper.ts`.
  - Crear `src/modules/gift-kits/infrastructure/adapters/out/persistence/prisma-gift-kit.repository.ts` (incluyendo ordenamiento `[{ active: 'desc' }, { name: 'asc' }]` y reemplazo transaccional de `gift_kit_items`).
- [x] **Tarea A.4.2 — DTOs HTTP y Controlador**:
  - Crear `src/modules/gift-kits/infrastructure/adapters/in/http/dto/create-gift-kit.http-dto.ts`, `update-gift-kit.http-dto.ts` y `query-gift-kits.http-dto.ts` con `class-validator` y `@nestjs/swagger`.
  - Crear `src/modules/gift-kits/infrastructure/adapters/in/http/gift-kits.controller.ts` (`POST /gift-kits`, `GET /gift-kits`, `GET /gift-kits/:id`, `PATCH /gift-kits/:id` con `JwtAuthGuard`, `RolesGuard`, `@Roles(...)` y `ParseUUIDPipe`).
- [x] **Tarea A.4.3 — Módulo y registro**:
  - Crear `src/modules/gift-kits/gift-kits.module.ts` importando `CatalogModule`.
  - Registrar `GiftKitsModule` en `src/app.module.ts`.
- [x] **Tarea A.4.4 — Verificar endpoints de etiquetas térmicas en `backend-api`**:
  - Confirmar y reforzar pruebas unitarias de `GetBarcodeLabelUseCase`, `GetBatchBarcodeLabelsUseCase` y `PrintModelBarcodeLabelsUseCase` verificando `barcodeValue` limpio (sin `S/N` ni `SKU`) y `companyName` poblado.
- [x] **Tarea A.4.5 — Pruebas unitarias, auditoría hexagonal, build y contratos**:
  - Crear `create-gift-kit.use-case.spec.ts`, `get-gift-kits.use-case.spec.ts`, `get-gift-kit-detail.use-case.spec.ts` y `update-gift-kit.use-case.spec.ts`.
  - Ejecutar `npm test`, `npm run lint` y `npm run build` en `backend-api` con **0 errores**.
  - Verificar 0 imports de `@prisma/client`, `@nestjs/swagger` y `class-validator` en `domain/` y `application/` de `gift-kits`.
  - Actualizar `backend-api/specs/API_CONTRACTS.md` con los 4 endpoints de `Gift Kits` y el nombre comercial `Mundo Portátiles`.

---

## Bloque B: Ajustes de Etiquetas Térmicas y Nombre del Negocio en `frontend-web`

- [x] **Tarea B.1 — Actualizar `frontend-web/src/services/printer/labelPdfService.ts` y textos del negocio**:
  - Agregar `companyName?: string | null` a `PrintableBarcodeLabel`.
  - Crear helper puro `formatCompanyInitials(companyName?: string | null): string | null` (eliminando sufijos legales y conectores).
  - En `planLabelSheets()`, renderizar `MUNDO PORTÁTILES | ${initials}` en una sola línea cuando existan iniciales (y solo `MUNDO PORTÁTILES` si es nulo/vacío), con protección de ancho frente a `ingressDate`.
  - Limpiar `footerText` eliminando los prefijos `S/N: ` y `SKU: `.
  - Actualizar `"Mundo Portátil"` $\rightarrow$ `"Mundo Portátiles"` en `frontend-web/index.html`, `AppLayout.tsx` y `LoginPage.tsx` (sin alterar empresas de facturación ni correos).
- [x] **Tarea B.2 — Actualizar `frontend-web/src/modules/inventory/pages/InventoryLabelsPage.tsx`**:
  - Agregar `companyName?: string | null` a `LabelData` y garantizar su paso en `printable` tanto para etiquetas serializadas (`getBatchLabels`) como por modelo/SKU (`getModelLabels`).
- [x] **Tarea B.3 — Actualizar pruebas de etiquetas en `frontend-web`**:
  - Actualizar `src/services/printer/labelPdfService.test.ts` (pruebas de `formatCompanyInitials`, cabecera `MUNDO PORTÁTILES | <INICIALES>`, ausencia de separador colgante, protección de ancho y código limpio sin `S/N:` / `SKU:`).
  - Actualizar `src/modules/inventory/pages/InventoryLabelsPage.test.tsx` verificando propagación de `companyName`.

---

## Bloque C: Gestión de Kits de Regalo e Integración en POS (`frontend-web`)

- [x] **Tarea C.1 — Rutas, navegación y traducciones de bitácora**:
  - Agregar `salesKits: '/sales/kits'` en `src/router/routes.ts`.
  - Agregar el hijo `Kits de regalo` (`id: 'sales-kits'`, roles `['ADMIN', 'ENCARGADO_ALMACEN']`) bajo `Ventas` en `src/components/layout/navigation.ts`.
  - Registrar la ruta protegida `/sales/kits` con `RoleGuard(SALES_MANAGEMENT_ROLES)` **antes** de `/sales/:id` en `src/router/index.tsx`.
  - Agregar `CREATE_GIFT_KIT`, `UPDATE_GIFT_KIT` y `'gift-kits': 'Kits de regalo'` en `src/modules/foundation/audit-logs/actionTranslations.ts` y `moduleTranslations.ts`.
- [x] **Tarea C.2 — Modelos y servicio HTTP de Kits de Regalo**:
  - Crear `src/modules/sales/giftKitModels.ts`.
  - Crear `src/modules/sales/services/giftKitService.ts` y `src/modules/sales/services/giftKitService.test.ts`.
- [x] **Tarea C.3 — Pantalla CRUD de Kits de Regalo**:
  - Crear `src/modules/sales/components/GiftKitForm.tsx` (nombre, descripción, activo, selector `CatalogProductPicker` + cantidad `>= 1` sin duplicados, alerta si algún ítem está inactivo en catálogo).
  - Crear `src/modules/sales/pages/GiftKitsPage.tsx` (buscador, filtro de estado, listado con ítems, acciones crear/editar/activar-desactivar).
  - Crear `src/modules/sales/pages/GiftKitsPage.test.tsx`.
- [x] **Tarea C.4 — Integración y expansión de Kits en el POS (`SaleCreatePage`)**:
  - Extender `src/modules/sales/draftModels.ts` con la acción `addLines` en `saleDraftReducer` (acumulando cantidades idénticas `(catalogId, sourceLocationId, companyId, isGift)` sin exceder stock disponible).
  - Actualizar `src/modules/sales/components/SaleLinesList.tsx` para mostrar/permitir `Regalo` (`isGift`) también en líneas `serial` además de `quantity`.
  - Crear `src/modules/sales/components/SaleGiftKitPicker.tsx` para listar kits activos (`GET /gift-kits?active=true`), advertir si algún ítem tiene `catalogActive === false`, seleccionar sede de retiro (`sourceLocationId`), resolver stock/empresa en cuantitativos, expandir ítems serializados de `quantity > 1` en `quantity` líneas de 1 unidad con asignación de serie, y agregar todas las líneas con `isGift: true` y `unitPrice: 0`.
  - Integrar **"Agregar Kit de Regalo"** en `src/modules/sales/pages/SaleCreatePage.tsx`.
  - Actualizar `src/modules/sales/validation.ts`, `src/modules/sales/validation.test.ts`, `src/modules/sales/pages/SaleCreatePage.test.tsx` y `src/router/router.test.tsx`.

---

## Bloque D: Validación Integral Final
- [x] **Tarea D.1 — Suite completa en `backend-api`**: `npm run build`, `npm run lint` (`oxlint`) y `npm test` (27 suites, 82 tests) con 0 errores.
- [x] **Tarea D.2 — Suite completa en `frontend-web`**: `npm run lint` (`eslint`), `npm run build` (`tsc -b && vite build`) y `npm test` (69 archivos, 540 tests) con 0 errores.
