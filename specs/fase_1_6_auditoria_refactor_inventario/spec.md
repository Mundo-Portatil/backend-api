# Especificación Técnica — Fase 1.6: Auditoría de Base de Datos, Rendimiento y Refactorización de Inventario

## 1. Objetivo y Restricciones Operativas
Ejecutar una fase de **auditoría técnica, optimización de base de datos y refactorización controlada** sobre el Módulo de Inventario (Fase 1 / 1.5) en `backend-api`, respetando la Arquitectura Monolito Modular Hexagonal (`@specs/CONSTITUTION.md`) y Prisma v5.22.0.

### Regla Estricta de Alcance (Backend vs. Frontend)
- **Prohibido modificar archivos del Frontend:** El repositorio/workspace contiene tanto el proyecto `backend-api` como el `frontend`. Se debe **inspeccionar** el código del frontend únicamente para auditar cómo consume los endpoints actuales y garantizar retrocompatibilidad sin romper pantallas existentes.
- **Entregable para Frontend:** Cualquier cambio requerido o mejora recomendada en la interfaz (ej. eliminar llamadas N+1 en catálogo, consumir nuevos campos de fecha o formularios de edición) debe documentarse de forma explícita y detallada en `@specs/fase_1_6_auditoria_refactor_inventario/FRONTEND_HANDOFF.md` y en `@specs/API_CONTRACTS.md`.

---

## 2. Requerimientos Funcionales y Técnicos

### 2.1. Fecha de Ingreso y Etiquetas Térmicas (`HardwareItem` vs. `QuantityStock`)
- **Regla de Negocio para Fechas de Ingreso:**
  1. **Productos Serializados (`HardwareItem`):** Cada unidad física conserva inmutable su fecha de ingreso individual (`createdAt`), correspondiente al momento exacto en que ese número de serie entró al almacén. Al ingresar nuevas unidades del mismo modelo, las series anteriores mantienen su `createdAt` original y las nuevas registran su propia fecha de ingreso.
  2. **Productos por Cantidad (`QuantityStock`):** Dado que las unidades cuantitativas son fungibles y las etiquetas se imprimen al recibir un lote nuevo, la fecha relevante es la **fecha del último ingreso de mercadería (`lastInboundAt`)** de ese `(catalogId, locationId, companyId)`.
     - Se debe agregar `createdAt DateTime @default(now())` y `lastInboundAt DateTime @default(now())` en `QuantityStock`.
     - `lastInboundAt` se actualiza a `now()` **únicamente** en operaciones de ingreso (`POST /inventory/inbound` y `POST /quantity-stock/inbound`), **nunca** en ventas, traslados (`POST /transfers/direct`) ni ajustes manuales (`PATCH /quantity-stock/adjust`).
- **Impacto en Endpoints de Etiquetas Térmicas:**
  - `GET /hardware-items/:id/barcode-label` y `POST /hardware-items/barcode-labels/batch`: Deben incluir explícitamente `entryDate` (ISO string igual a `HardwareItem.createdAt`), además de `color`, `companyName` y `companyRuc`.
  - `POST /inventory/barcode-labels/by-model`: Aceptar `companyId` opcional en el body para resolver el registro exacto en `QuantityStock` y devolver `entryDate` usando `QuantityStock.lastInboundAt` (si no se envía `companyId`, tomar el `lastInboundAt` más reciente de ese `catalogId` en la ubicación, o `ProductCatalog.createdAt` como fallback si aún no tiene ingresos), manteniendo retrocompatibilidad con los campos actuales de respuesta.

---

### 2.2. Auditoría y Optimización de Rendimiento en Catálogo (`GET /catalog`)
- **Problema Detectado:** En la vista de Catálogo de Productos del frontend, la información base carga al instante pero la columna **"Cantidad disponible"** tarda en aparecer progresivamente.
- **Auditoría Requerida:**
  1. Inspeccionar el componente/servicio de Catálogo en el frontend para confirmar si realiza llamadas individuales por fila (`N+1` peticiones a `GET /catalog/:id` o `GET /quantity-stock?catalogItemId=...`).
  2. Auditar las consultas SQL/Prisma en `PrismaCatalogRepository.findAll`.
- **Solución en Backend:**
  - Optimizar `GET /catalog` para calcular en **una sola consulta agregada (`groupBy` en `QuantityStock`)** para todos los `catalogId` de la página actual:
    - `totalStock`: suma total de `quantity` en todas las ubicaciones (o filtrada si se pasa `locationId` opcional).
    - `centralStock`: suma disponible en `ALMACEN_CENTRAL`.
    - `puestosStock`: suma disponible en ubicaciones tipo `PUESTO`.
    - `categoryName`: nombre de la categoría asociada para evitar lookups adicionales.
  - Mantener intacta la estructura paginada `{ items, total, page, limit }` añadiendo estos campos calculados en cada objeto de `items[]` para que el frontend pueda renderizar la columna en **1 sola petición HTTP** (<100 ms).

---

### 2.3. Edición Completa de Productos (Serializados y por Cantidad)
Auditar y completar los endpoints de edición para cubrir todos los atributos de negocio actuales (incluyendo `color` y `companyId`):

1. **Edición de Ficha Técnica Maestra (`PATCH /catalog/:id`):**
   - Edita atributos compartidos del modelo (`sku`, `brand`, `model`, `categoryId`, `processor`, `ramCapacity`, `storageCapacity`, `gpu`, `screenSize`, `isSerialized`, `minStockThreshold`, `basePrice`, `active`).
   - Validar regla de integridad: si se intenta cambiar `isSerialized` cuando ya existen existencias físicas (`HardwareItem` en `EN_STOCK` o `QuantityStock` con `quantity > 0`), rechazar con `400 Bad Request`.

2. **Edición de Unidad Serializada (`PATCH /hardware-items/:id`):**
   - Permitir editar:
     - `color` (`string | null`, opcional — variante específica de la serie).
     - `companyId` (`UUID`, opcional — empresa remitente/facturadora vinculada a esa serie, validando que exista y esté activa).
     - `serialNumber` (`string`, opcional — para corregir errores de tipeo al pistolear, validando unicidad global con `409 Conflict` si ya existe).
     - `costPrice` y `salePrice` (`number`, opcionales).
     - `locationId` (`UUID`, opcional) y `status` (`ItemStatus`, opcional).
   - **Sincronización Atómica Obligatoria:** Si se modifica `companyId`, `locationId` o `status` (entrando o saliendo de `EN_STOCK`) en un `HardwareItem`, ejecutar una transacción atómica que decremente `-1` en `QuantityStock` de la combinación anterior `(catalogId, oldLocationId, oldCompanyId)` e incremente `+1` en la nueva `(catalogId, newLocationId, newCompanyId)`.
   - Devolver en la respuesta los datos actualizados incluyendo `color`, `companyId`, `companyName` y `companyRuc`.

3. **Edición de Registro de Stock Cuantitativo (`PATCH /quantity-stock/:id`):**
   - Crear el endpoint `PATCH /quantity-stock/:id` (roles `ADMIN`, `ENCARGADO_ALMACEN`) para editar los datos comerciales/administrativos de una línea de inventario por cantidad (sin alterar conteo físico, el cual sigue siendo exclusivo de `PATCH /quantity-stock/adjust`):
     - `companyId` (`UUID`, opcional — corregir la empresa facturadora asignada al lote cuantitativo).
     - `costPrice` y `salePrice` (`number`, opcionales).
   - **Regla de Fusión Atómica:** Si al cambiar `companyId` ya existe otro registro en `QuantityStock` con la misma tupla `(catalogId, locationId, newCompanyId)`, fusionar atómicamente ambas filas sumando sus `quantity`, conservando el `lastInboundAt` más reciente, actualizando precios y eliminando la fila origen redundante, registrando `UPDATE_QUANTITY_STOCK` en `AuditLog`.
   - Bloquear con `400 Bad Request` si el `catalogId` pertenece a un producto serializado (`isSerialized === true`).

---

### 2.4. Auditoría Completa de Base de Datos (`prisma/schema.prisma`) y Limpieza
Auditar todas las tablas, columnas, relaciones, enums e índices de `prisma/schema.prisma` frente al código actual de `backend-api` y los registros reales en Supabase:

1. **Clasificación Exhaustiva de las Tablas Actuales (Documentar en `plan.md`):**
   - **Activas en Producción (Fases 0, 1, 1.5, 2):** `users`, `locations`, `companies`, `component_categories`, `product_catalog`, `hardware_items`, `quantity_stocks`, `internal_transfers`, `internal_transfer_items`, `audit_logs`.
   - **Implementadas en Espera de Validación (Fase 3 / M7):** `technical_service_orders`, `service_items`.
   - **Reservadas para Fases Futuras (Fase 4 / M2, M4, M8):** `sales`, `sale_items`, `audit_sessions`, `audit_items`, `cash_closings`.
   - **Obsoletas de Flujos Descartados (Auditar referencias y eliminar si no tienen uso activo):**
     - `second_hand_approval_queue` (`SecondHandApprovalQueue`) y enum/flujo de aprobación de segunda mano (`approve-used`, `ProductCatalog.isSecondHand`, `ItemStatus.SEGUNDA_MANO_PENDIENTE`).
     - `pass_through_approval_queue` (`PassThroughApprovalQueue`) y campos asociados (`SaleItem.isPassThrough`, `SaleItem.isUpgradeReplacement`, `CashClosing.passThroughExpenses`).
     - Relación Padre-Hijo en `HardwareItem` (`parentChassisId`, `parentChassis`, `components`).

2. **Protocolo Seguro de Limpieza e Indexación:**
   - Verificar mediante búsqueda estática en `backend-api` y `frontend` si algún endpoint activo o vista del frontend referencia las tablas/campos obsoletos antes de eliminarlos.
   - Si existe código muerto en `hardware-items` (ej. `approve-used`, `attach`/`detach` padre-hijo) que ya no forma parte del negocio y no rompe el frontend, limpiar o deprecar ordenadamente.
   - Agregar índices faltantes para rendimiento en consultas frecuentes:
     - `HardwareItem`: `@@index([catalogId, status])`, `@@index([locationId, status])`.
     - `QuantityStock`: `@@index([catalogId])`, `@@index([locationId])`.
     - `ProductCatalog`: `@@index([categoryId, active])`.
     - `AuditLog`: `@@index([module, createdAt])`, `@@index([userId])`.

---

## 3. Criterios de Aceptación
1. **Auditoría completa de BD** documentada en `plan.md` detallando el propósito de cada tabla, qué estaba mal usado u obsoleto, y aplicando la limpieza e índices en `prisma/schema.prisma` (`npx prisma validate`, `npx prisma db push`, `npx prisma generate` con Prisma v5.22.0).
2. **Fechas de ingreso consistentes:** `HardwareItem.createdAt` inmutable por serie y `QuantityStock.lastInboundAt` actualizado solo en ingresos, reflejados en los endpoints de etiquetas térmicas (`entryDate`).
3. **`GET /catalog` optimizado** devolviendo `totalStock`, `centralStock`, `puestosStock` y `categoryName` en una sola consulta agregada sin N+1.
4. **Edición completa operativa:** `PATCH /hardware-items/:id` (con soporte de `color`, `companyId`, `serialNumber` y sincronización atómica con `QuantityStock`) y `PATCH /quantity-stock/:id` (edición de precios y reasignación/fusión de `companyId`) funcionando y cubiertos por pruebas unitarias.
5. **Cero modificaciones en el código fuente del Frontend**, entregando `@specs/fase_1_6_auditoria_refactor_inventario/FRONTEND_HANDOFF.md` y actualizando `@specs/API_CONTRACTS.md` con total precisión.
6. `npm run build` y `npm test` pasando al 100% sin errores.