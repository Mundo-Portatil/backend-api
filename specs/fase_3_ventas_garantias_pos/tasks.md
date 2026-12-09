# Tareas de Implementación — Fase 3: Ventas, Garantías (POS), Pases de Terceros y Ajustes de Catálogo

Seguir estrictamente el orden secuencial definido a continuación, respetando la Arquitectura Monolito Modular Hexagonal (`@specs/CONSTITUTION.md`), la especificación (`@specs/fase_3_ventas_garantias_pos/spec.md`) y el plan técnico (`@specs/fase_3_ventas_garantias_pos/plan.md`).

---

## Fase 3.1: Esquema Prisma, Migración en Supabase y Reconciliación de Inventario
- [x] **Tarea 3.1.1 — Actualizar `prisma/schema.prisma`**:
  - Agregar nuevos enums: `ReceiptType`, `SaleStatus`, `CustomerDocType`, `SunatStatus`, `WarrantyType`.
  - En `model Company`, agregar `phone String?`, `receiptTerms String?` y relación `sales Sale[]`.
  - En `model User`, agregar relaciones `salesAsSeller`, `salesRegistered`, `salesVoided`, `warrantiesProcessed`.
  - En `model Location`, agregar relaciones `sales`, `saleItemsSource`, `warranties`.
  - En `model ProductCatalog` y `model HardwareItem`, agregar relaciones `saleItems` y `warrantyReturns`.
  - Evolucionar `model Sale` (`@@map("sales")`) y `model SaleItem` (`@@map("sale_items")`) con todos los campos, índices y restricciones únicas (`@@unique([companyId, series, correlative])`, `@@unique([companyId, receiptNumber])`, `@@index([receiptNumber])`).
  - Crear `model WarrantyReturn` (`@@map("warranty_returns")`).
- [x] **Tarea 3.1.2 — Validar y Sincronizar Base de Datos (Prisma v5.22.0)**:
  - Ejecutar `npx prisma validate`.
  - Ejecutar `npx prisma db push` (sin actualizar la versión de Prisma `5.22.0`).
  - Ejecutar `npx prisma generate`.
- [x] **Tarea 3.1.3 — Reconciliación Idempotente de `HardwareItem` vs `QuantityStock` en Supabase**:
  - Ejecutar script idempotente de reconciliación para crear/sincronizar las 2 tuplas faltantes detectadas en el catálogo `b6f0c590-c2e1-47c3-9964-01d361400111` (`SKU: 874598` — `Puesto 105`: 2 unidades, `Puesto 102`: 1 unidad) y cualquier otro grupo `EN_STOCK`.
  - Re-ejecutar auditoría en Supabase verificando `missingInQs = []`, `qtyMismatch = []`, `serializedQsWithoutHw = []`.

---

## Fase 3.2: Ajustes en Módulos Existentes (`companies`, `catalog`, `hardware-items`)
- [x] **Tarea 3.2.1 — Extender Módulo `companies` (`phone` y `receiptTerms`)**:
  - Actualizar `src/modules/companies/domain/entities/company.entity.ts`.
  - Actualizar `create-company-command.dto.ts`, `update-company-command.dto.ts`, `company-response.dto.ts` y sus respectivos HTTP DTOs (`create-company.http-dto.ts`, `update-company.http-dto.ts`) con decoradores Swagger y `class-validator`.
  - Actualizar `company.mapper.ts`, `create-company.use-case.ts`, `update-company.use-case.ts` y `get-companies.use-case.ts`.
- [x] **Tarea 3.2.2 — Ordenamiento Activos/Inactivos en `GET /catalog`**:
  - Actualizar `src/modules/catalog/infrastructure/adapters/out/persistence/prisma-catalog.repository.ts` (`findAll`) usando `orderBy: [{ active: 'desc' }, { createdAt: 'desc' }]`.
  - Verificar que `totalStock`, `centralStock` y `puestosStock` mantengan su cálculo real tanto para productos activos como inactivos cuando se omite `?active=`, y que `?active=true`/`false` filtre estrictamente.
- [x] **Tarea 3.2.3 — Eventos de Venta y Garantía en Hoja de Vida (`hardware-items`)**:
  - Actualizar `src/modules/hardware-items/application/use-cases/get-hardware-lifecycle.use-case.ts` agregando formateo descriptivo en `formatDescription()` para `SALE_CREATED`, `WARRANTY_RETURN_CREATED`, `WARRANTY_ITEM_RESOLVED` y `UPDATE_HARDWARE_ITEM`.

---

## Fase 3.3: Capa de Dominio del Módulo `sales` (Pura, sin Prisma ni Swagger)
- [x] **Tarea 3.3.1 — Entidades y Reglas de Dominio**:
  - Crear `src/modules/sales/domain/entities/sale.entity.ts` (tipos puros, resolución de series `B001`/`F001`/`NV01`, formato `receiptNumber`, cálculo tributario IGV 18% incluido, método `void()`).
  - Crear `src/modules/sales/domain/entities/sale-item.entity.ts` (invariantes de producto propio vs pase de terceros, regalos `isGift` con `unitPrice = 0`, método `markPassPaid()`).
  - Crear `src/modules/sales/domain/entities/warranty-return.entity.ts` (invariantes `DEVOLUCION_DINERO` vs `CAMBIO_EQUIPO`, cálculo de `refundAmount` y `extraChargedAmount`).
- [x] **Tarea 3.3.2 — Utilidades Puras de Dominio**:
  - Crear `src/modules/sales/domain/services/amount-in-words.util.ts` (conversión exacta a texto en español `"con XX/100 Soles"`).
  - Crear `src/modules/sales/domain/services/sunat-payload.util.ts` (generación de `sunatHash` simulado, cadena `qrPayload` formato SUNAT y `consultationUrl`).
- [x] **Tarea 3.3.3 — Puertos de Salida (`domain/ports/out/`)**:
  - Crear `src/modules/sales/domain/ports/out/sale-repository.port.ts` (`SALE_REPOSITORY`).
  - Crear `src/modules/sales/domain/ports/out/warranty-repository.port.ts` (`WARRANTY_REPOSITORY`).
  - Crear `src/modules/sales/domain/ports/out/warranty-code-generator.port.ts` (`WARRANTY_CODE_GENERATOR`).

---

## Fase 3.4: Capa de Aplicación del Módulo `sales` (Pura, sin Prisma ni Swagger)
- [x] **Tarea 3.4.1 — DTOs de Aplicación**:
  - Crear en `src/modules/sales/application/dto/`: `create-sale-command.dto.ts`, `query-sales.dto.ts`, `sale-response.dto.ts`, `receipt-response.dto.ts`, `query-third-party-passes.dto.ts`, `pay-third-party-pass-command.dto.ts`, `third-party-pass-response.dto.ts`, `create-warranty-command.dto.ts`, `resolve-warranty-item-command.dto.ts`, `warranty-response.dto.ts`, `query-warranties.dto.ts`.
- [x] **Tarea 3.4.2 — Casos de Uso de Ventas y Comprobantes**:
  - Crear `src/modules/sales/application/use-cases/create-sale.use-case.ts` con `execute()` y `executeWithinTransaction()` (soporte multi-ubicación por línea, regla multi-empresa estricta, validación de `FACTURA` con RUC, pago `MIXTO`, regalos, upgrades, pases de terceros, correlativo atómico y descuento de `HardwareItem` + `QuantityStock` vía `TransactionManagerPort`, más bitácora `AuditLogPort`).
  - Crear `src/modules/sales/application/use-cases/get-sales.use-case.ts` (búsqueda por comprobante, serie o cliente y acotamiento por puesto para `VENDEDOR`/`TECNICO`).
  - Crear `src/modules/sales/application/use-cases/get-sale-detail.use-case.ts` (búsqueda por UUID o `receiptNumber` con `companyId` opcional y control de acceso por puesto).
  - Crear `src/modules/sales/application/use-cases/get-sale-receipt.use-case.ts` (construcción de ticket térmico SUNAT-ready sin marcas de pase de terceros).
- [x] **Tarea 3.4.3 — Casos de Uso de Pases de Terceros**:
  - Crear `src/modules/sales/application/use-cases/get-third-party-passes.use-case.ts`.
  - Crear `src/modules/sales/application/use-cases/pay-third-party-pass.use-case.ts`.
- [x] **Tarea 3.4.4 — Casos de Uso de Garantías y Resolución**:
  - Crear `src/modules/sales/application/use-cases/create-warranty.use-case.ts` (gestión atómica de `DEVOLUCION_DINERO` y `CAMBIO_EQUIPO`, anulación de boleta original, movimiento a `EN_GARANTIA`, restock opcional de ítems y emisión de venta de reemplazo en la misma `tx`).
  - Crear `src/modules/sales/application/use-cases/get-warranties.use-case.ts`.
  - Crear `src/modules/sales/application/use-cases/resolve-warranty-item.use-case.ts` (`REINGRESO_STOCK` con `+1` en `QuantityStock` o `DE_BAJA`).

---

## Fase 3.5: Capa de Infraestructura y Cableado del Módulo `sales`
- [x] **Tarea 3.5.1 — Adaptadores de Salida (Persistencia y Generadores)**:
  - Crear `src/modules/sales/infrastructure/adapters/out/persistence/sale.mapper.ts` y `prisma-sale.repository.ts`.
  - Crear `src/modules/sales/infrastructure/adapters/out/persistence/warranty.mapper.ts` y `prisma-warranty.repository.ts`.
  - Crear `src/modules/sales/infrastructure/adapters/out/generators/crypto-warranty-code-generator.adapter.ts`.
- [x] **Tarea 3.5.2 — DTOs HTTP y Controlador `SalesController`**:
  - Crear en `src/modules/sales/infrastructure/adapters/in/http/dto/`: `create-sale.http-dto.ts`, `query-sales.http-dto.ts`, `query-sale-detail.http-dto.ts`, `query-third-party-passes.http-dto.ts`, `pay-third-party-pass.http-dto.ts`, `create-warranty.http-dto.ts`, `query-warranties.http-dto.ts`, `resolve-warranty-item.http-dto.ts` con validaciones `class-validator` y decoradores `@nestjs/swagger`.
  - Crear `src/modules/sales/infrastructure/adapters/in/http/sales.controller.ts` respetando el orden de rutas estáticas antes de `:id`, `JwtAuthGuard`, `RolesGuard`, `@Roles(...)`, `ParseUUIDPipe` y `@Ip()`.
- [x] **Tarea 3.5.3 — Registrar `SalesModule` en `AppModule`**:
  - Crear `src/modules/sales/sales.module.ts` conectando todos los puertos con adaptadores e importando `LocationsModule`, `CompaniesModule`, `UsersModule`, `CatalogModule`, `HardwareItemsModule`, `QuantityStockModule`.
  - Registrar `SalesModule` en `src/app.module.ts`.

---

## Fase 3.6: Pruebas Unitarias, Compilación y Documentación Contractual
- [x] **Tarea 3.6.1 — Pruebas Unitarias de Dominio y Casos de Uso**:
  - Crear `src/modules/sales/domain/services/amount-in-words.util.spec.ts`.
  - Crear `src/modules/sales/application/use-cases/create-sale.use-case.spec.ts`.
  - Crear `src/modules/sales/application/use-cases/pay-third-party-pass.use-case.spec.ts`.
  - Crear `src/modules/sales/application/use-cases/create-warranty.use-case.spec.ts`.
  - Crear `src/modules/sales/application/use-cases/resolve-warranty-item.use-case.spec.ts`.
  - Actualizar/ampliar `src/modules/catalog/application/use-cases/get-catalog-items.use-case.spec.ts`.
- [x] **Tarea 3.6.2 — Verificación de Tests, Build y Pureza Hexagonal**:
  - Ejecutar `npm test` verificando 100% de pruebas en verde.
  - Ejecutar `npm run lint` verificando **0 errores**.
  - Ejecutar `npm run build` verificando **0 errores** de TypeScript.
  - Auditar que `src/modules/sales/domain/` y `src/modules/sales/application/` tengan **0 imports** de `@prisma/client`, `@nestjs/swagger` o `class-validator`.
  - Verificar arranque del servidor y carga de Swagger en `/api`.
- [x] **Tarea 3.6.3 — Actualizar Documentación Oficial de Contratos**:
  - Actualizar `@specs/API_CONTRACTS.md` con todos los endpoints de Fase 3 (`Sales`, `ThirdPartyPasses`, `Warranties`, cambios en `Companies` y ordenamiento en `GET /catalog`) y la tabla resumen de rutas.
  - Actualizar `@specs/fase_1_6_auditoria_refactor_inventario/FRONTEND_HANDOFF.md` con las instrucciones y contratos de integración para `frontend-web`.
