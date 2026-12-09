# Frontend Handoff — Fase 1.6: Auditoría, Rendimiento y Refactorización de Inventario

> **Destinatario:** Equipo / Desarrollador de `frontend-web`  
> **Propósito:** Documentar con exactitud los cambios realizados/planificados en `backend-api` (Fase 1.6), qué sigue funcionando sin cambios (retrocompatibilidad garantizada) y qué mejoras/adaptaciones exactas debe implementar `frontend-web` para aprovechar las optimizaciones y nuevos endpoints.

---

## 1. Garantía de Retrocompatibilidad Inmediata

Durante la auditoría del código actual en `frontend-web`, se verificó cada endpoint para asegurar que **ninguna pantalla existente se rompa** antes de aplicar los cambios de este handoff:
- Se conserva `ProductCatalog.isSecondHand` en `POST /catalog`, `PATCH /catalog/:id`, `GET /catalog` y `GET /catalog/:id` (usado por `CatalogForm.tsx`, `CatalogDetailPanel.tsx`, `MerchandiseInboundPage.tsx`).
- Se conserva temporalmente el query param `onlyParents` en `GET /hardware-items` y la propiedad `parentChassisId` en las respuestas de `HardwareItem` (usado por `QuantityStockPage.tsx`, `InventoryPage.tsx`, `useTransferResources.ts`), marcados como `@deprecated` en backend hasta que el frontend complete la limpieza indicada en la Sección 5.
- Se conserva la estructura paginada `{ items, total, page, limit }` de `GET /catalog`.

---

## 2. Cambio 1 — Eliminar N+1 en Catálogo (`GET /catalog`)

### Diagnóstico Detectado en `frontend-web`
- Actualmente, `src/modules/inventory/pages/CatalogPage.tsx` utiliza `src/modules/inventory/hooks/useCatalogAvailability.ts`, el cual dispara **1 petición `GET /catalog/:id` por cada producto de la página** (en lotes de 4) solo para calcular la columna **"Cantidad disponible"**.
- Además, `CatalogPage.tsx` busca `categoryName` haciendo `categories.items.find(...)`.

### Nuevo Contrato de `GET /catalog`
- **Query Param opcional nuevo:** `locationId?: string` (UUIDv4).
- **Campos nuevos en cada elemento de `items[]`:**
  ```ts
  export interface CatalogItemResponse {
    // ...campos existentes (id, sku, brand, model, categoryId, processor, etc.)
    categoryName: string;   // Nuevo: nombre de la categoría asociada
    totalStock: number;     // Nuevo: stock total disponible (filtrado a locationId si se envía, o suma de ubicaciones activas)
    centralStock: number;   // Nuevo: suma disponible en ALMACEN_CENTRAL
    puestosStock: number;   // Nuevo: suma disponible en ubicaciones tipo PUESTO
  }
  ```

### Instrucciones Exactas para Frontend
1. Actualizar `src/modules/inventory/catalogModels.ts` (`CatalogItem` y `CatalogItemResponse`) agregando `categoryName: string`, `totalStock: number`, `centralStock: number` y `puestosStock: number`, y agregar `locationId?: string` a `CatalogQuery`.
2. En `src/modules/inventory/pages/CatalogPage.tsx` y `src/modules/inventory/hooks/useCatalog.ts`:
   - Pasar `locationId: activeLocation?.id` en la query de `GET /catalog` cuando exista una ubicación activa seleccionada en `useLocationStore` (para mostrar el stock de esa sede, o sin `locationId` para mostrar el total global en ubicaciones activas).
   - Eliminar el uso de `useCatalogAvailability` en `CatalogPage.tsx` (ya no se necesitan llamadas N+1 a `GET /catalog/:id`).
   - Renderizar la columna **"Cantidad disponible"** directamente desde `item.totalStock` (y opcionalmente mostrar tooltip o subtítulo con `Almacén: ${item.centralStock} · Puestos: ${item.puestosStock}` cuando no haya ubicación filtrada).
   - Usar `item.categoryName` directamente en la columna **"Categoría"** (con fallback a `categories.items` si fuese necesario).
   - Mantener `GET /catalog/:id` únicamente cuando el usuario haga clic en **"Ver ficha"** (`CatalogDetailPanel.tsx`).
3. *(Opcional recomendado)* En `src/modules/inventory/pages/QuantityStockPage.tsx`:
   - Si en Fase 1.6 `GET /quantity-stock` incluye `isSerialized` en cada fila (o se mantiene en cache), se podrá evitar el bucle de llamadas a `getCatalogDetail` para la columna **"Control"**. Confirmar tras implementación si `QuantityStockResponseDto` ya expone `isSerialized`.

---

## 3. Cambio 2 — Fechas Reales (`entryDate` / `lastInboundAt`) en Etiquetas Térmicas

### Diagnóstico Detectado en `frontend-web`
- `src/services/printer/labelPdfService.ts` requiere `ingressDate` para generar SVG/PDF.
- `src/modules/inventory/pages/InventoryLabelsPage.tsx` actualmente:
  - Para **serializados**: toma `createdAt` desde la lista previa de `listHardwareUnits` (`GET /hardware-items`).
  - Para **productos por cantidad**: hace peticiones adicionales paginadas a `GET /quantity-stock` y toma `stock.updatedAt` (lo cual es incorrecto porque `updatedAt` cambia con traslados, ajustes manuales y ventas).

### Nuevos Contratos de Backend
1. **`GET /hardware-items/:id/barcode-label` y `POST /hardware-items/barcode-labels/batch`:**
   Cada etiqueta ahora retorna:
   ```ts
   export interface BarcodeLabel {
     hardwareItemId: string;
     barcodeValue: string;
     title: string;
     specsSummary: string;
     locationName: string;
     price: number | null;
     entryDate: string;          // NUEVO: ISO 8601 = HardwareItem.createdAt (inmutable por serie)
     color: string | null;       // NUEVO
     companyName: string | null; // NUEVO
     companyRuc: string | null;  // NUEVO
   }
   ```
2. **`POST /inventory/barcode-labels/by-model`:**
   - **Body aceptado:**
     ```ts
     export interface ModelBarcodeLabelsInput {
       catalogId: string;
       copies: number;
       locationId?: string;
       companyId?: string; // NUEVO (opcional): resuelve la fecha exacta del lote de esa empresa
     }
     ```
   - **Respuesta por cada copia:**
     ```ts
     export interface ModelBarcodeLabel {
       catalogId: string;
       barcodeValue: string;
       title: string;
       specsSummary: string;
       locationName: string;
       price: number | null;
       copyNumber: number;
       totalCopies: number;
       entryDate: string;           // NUEVO: ISO 8601 = QuantityStock.lastInboundAt (o fallback ProductCatalog.createdAt)
       companyId?: string | null;   // NUEVO (cuando aplica)
       companyName?: string | null; // NUEVO (cuando aplica)
       companyRuc?: string | null;  // NUEVO (cuando aplica)
     }
     ```
3. **`QuantityStock` (`GET /quantity-stock`, `POST /quantity-stock/inbound`, `PATCH /quantity-stock/adjust`, `PATCH /quantity-stock/:id`):**
   - Ahora incluye `createdAt: string` y `lastInboundAt: string` (ISO 8601). `lastInboundAt` **solo** cambia en ingresos de mercadería.

### Instrucciones Exactas para Frontend
1. Actualizar `src/modules/inventory/hardwareModels.ts` (`BarcodeLabel`) y `src/modules/inventory/barcodeLabelModels.ts` (`ModelBarcodeLabelsInput`, `ModelBarcodeLabel`) con `entryDate`, `color`, `companyName`, `companyRuc` y `companyId?`.
2. Actualizar `src/modules/inventory/quantityModels.ts` (`QuantityStock`) agregando `createdAt?: string` y `lastInboundAt?: string`.
3. En `src/modules/inventory/pages/InventoryLabelsPage.tsx`:
   - **Eliminar por completo** el bloque `if (!model.isSerialized) { ... listQuantityStock(...) ... }` que consultaba `GET /quantity-stock` para obtener `updatedAt`.
   - Pasar directamente `ingressDate: label.entryDate` tanto para etiquetas serializadas (`getBatchLabels`) como por modelo (`getModelLabels`).
   - *(Mejora recomendada)* En productos por cantidad (`!model.isSerialized`), permitir seleccionar opcionalmente la empresa (`companyId`) cuando el modelo tenga stock de más de una empresa en la ubicación, enviando `companyId` en `POST /inventory/barcode-labels/by-model`.
   - *(Mejora recomendada)* Mostrar `color` y `companyName` en `BarcodeLabelsPanel.tsx` si se desea enriquecer la vista previa.

---

## 4. Cambio 3 — Formularios de Edición Completa de Productos

### 4.1. Edición de Catálogo Maestro (`PATCH /catalog/:id`)
- **Nuevos soportes/validaciones en backend:**
  - Ahora acepta `sku?: string` (opcional; valida unicidad y devuelve `409 Conflict` si ya existe otro producto con ese SKU).
  - Si se intenta cambiar `isSerialized`, el backend responderá `400 Bad Request` cuando ya existan unidades físicas (`HardwareItem` `EN_STOCK` o `QuantityStock` con `quantity > 0`).
- **Instrucciones para `CatalogForm.tsx` y `catalogService.ts`:**
  - Añadir `'sku'` (y opcionalmente `'isSerialized'` solo si no tiene stock) a `UPDATE_FIELDS` en `catalogService.ts` y `UpdateCatalogInput` en `catalogModels.ts`.
  - Habilitar edición de `sku` en `CatalogForm.tsx` si el negocio lo requiere, manejando el error `409 Conflict` con mensaje claro.

### 4.2. Edición de Unidad Serializada (`PATCH /hardware-items/:id`)
- **Roles permitidos:** `ADMIN`, `ENCARGADO_ALMACEN`.
- **Body completo soportado:**
  ```ts
  export interface UpdateHardwareItemInput {
    serialNumber?: string;
    color?: string | null;
    companyId?: string;
    locationId?: string;
    costPrice?: number | null;
    salePrice?: number | null;
    status?: ItemStatus;
  }
  ```
- **Comportamiento del backend:**
  - Si cambia `companyId`, `locationId` o `status` (entrando o saliendo de `EN_STOCK`), el backend sincroniza atómicamente `QuantityStock` (`-1` tupla anterior, `+1` tupla nueva).
  - Si `serialNumber` ya existe en otro equipo, responde `409 Conflict`.
  - Devuelve el objeto actualizado con `color`, `companyId`, `companyName` y `companyRuc`.
- **Instrucciones para Frontend:**
  - Crear función `updateHardwareItem(id: string, payload: UpdateHardwareItemInput)` en `src/modules/inventory/services/hardwareItemService.ts`.
  - Agregar acción **"Editar unidad"** (visible para `ADMIN` y `ENCARGADO_ALMACEN`) en `CatalogUnitsPanel.tsx` (o ficha de unidad), permitiendo editar `serialNumber`, `color` (con `ColorSelector`), `companyId`, `costPrice`, `salePrice` y `status` (recordando que los traslados formales entre sedes deben seguir usando el módulo de Logística `/transfers/direct`, y las bajas definitivas `/hardware-items/:id/decommission`).

### 4.3. Edición de Stock por Cantidad (`PATCH /quantity-stock/:id`) — **Nuevo Endpoint**
- **Roles permitidos:** `ADMIN`, `ENCARGADO_ALMACEN`.
- **Body soportado:**
  ```ts
  export interface UpdateQuantityStockInput {
    companyId?: string;
    costPrice?: number | null;
    salePrice?: number | null;
  }
  ```
  *(Nota: No enviar `quantity`; `ValidationPipe` con `forbidNonWhitelisted: true` rechazará campos extra. El conteo físico sigue haciéndose únicamente por `PATCH /quantity-stock/adjust`).*
- **Comportamiento importante (Fusión Atómica):**
  - Si el modelo tiene `isSerialized === true`, el backend responde `400 Bad Request`.
  - Si al cambiar `companyId` ya existe otra fila en `QuantityStock` para `(catalogId, locationId, newCompanyId)`, el backend **fusiona ambas filas** sumando `quantity`, conservando el `lastInboundAt` más reciente y eliminando la fila origen. La respuesta devolverá la fila resultante (con su `id` definitivo).
- **Instrucciones para Frontend:**
  - Crear `updateQuantityStock(id: string, payload: UpdateQuantityStockInput)` en `src/modules/inventory/services/quantityStockService.ts`.
  - En `QuantityStockPage.tsx`, para filas de control **"Por cantidad"** (`!isSerialized`) y roles `ADMIN` / `ENCARGADO_ALMACEN`, agregar botón **"Editar"** para modificar `companyId`, `costPrice` y `salePrice`, y recargar la tabla al guardar (ya que una fusión cambia los IDs y totales de la lista).

---

## 5. Cambio 4 — Limpieza Coordinada de Campos Obsoletos (Requerida para Fase 1.6b)

Los siguientes elementos corresponden a flujos descartados del negocio (aprobación de segunda mano, pases entre puestos, y relación chasis padre-hijo). Para poder eliminarlos definitivamente de `prisma/schema.prisma` sin romper el frontend, `frontend-web` debe realizar estas limpiezas:

1. **Eliminar envío de `onlyParents: true` en `GET /hardware-items`:**
   - Archivo afectado: `src/modules/inventory/pages/QuantityStockPage.tsx` (línea 130) y `src/modules/inventory/hardwareReadModels.ts`.
   - Acción: Dejar de enviar `onlyParents: true` en `listHardwareUnits(...)`.
2. **Eliminar referencias UI y validaciones a `parentChassisId` / `components`:**
   - Archivos afectados:
     - `src/modules/logistics/hooks/useTransferResources.ts` (línea 59: quitar `|| item.parentChassisId`)
     - `src/modules/logistics/validation.ts` (línea 17: quitar `|| item.parentChassisId`)
     - `src/modules/inventory/components/CatalogUnitsPanel.tsx` (líneas 83-84)
     - `src/modules/inventory/pages/InventoryPage.tsx` (líneas 63-94)
3. **Limpiar `SEGUNDA_MANO_PENDIENTE`:**
   - El flujo `POST /hardware-items/approve-used` y la tabla `second_hand_approval_queue` ya fueron eliminados del backend.
   - Remover `SEGUNDA_MANO_PENDIENTE` de los diccionarios UI y tipo `ItemStatus` en `hardwareModels.ts`, `CatalogUnitsPanel.tsx`, `CatalogPage.tsx`, `InventoryLabelsPage.tsx`, `InventoryPage.tsx`.
4. **Confirmación de `ProductCatalog.isSecondHand`:**
   - Actualmente `CatalogForm.tsx`, `CatalogDetailPanel.tsx`, `MerchandiseInboundPage.tsx` y `TransferLinesList.tsx` usan `isSecondHand` como etiqueta de condición (*Nuevo* vs. *Segunda mano*). Confirmar con producto si se conserva como campo descriptivo simple del catálogo o si también se retira en Fase 1.6b.

---

## 6. Cambio 5 — Unificación Limpia a Precio Único de Compra (`purchasePrice`)

### Resumen de Cambio en Backend
- Se eliminaron **por completo** `basePrice` (de `ProductCatalog`), `costPrice` y `salePrice` (de `HardwareItem` y `QuantityStock`), y `price` (de las respuestas de etiquetas térmicas), sin alias temporales.
- Todo el inventario opera únicamente con `purchasePrice: number | null` (**Precio de compra**).
- **Endpoints afectados:**
  - `POST /catalog`, `PATCH /catalog/:id`, `GET /catalog`, `GET /catalog/:id`: ya **no** aceptan ni devuelven `basePrice` (`ValidationPipe` con `forbidNonWhitelisted: true` rechazará `basePrice` con `400 Bad Request`).
  - `POST /inventory/inbound`, `POST /hardware-items`, `PATCH /hardware-items/:id`, `GET /hardware-items`, `GET /hardware-items/:id`, `GET /hardware-items/available-serials`, `GET /hardware-items/scan/:code`, `POST /quantity-stock/inbound`, `PATCH /quantity-stock/:id`, `GET /quantity-stock`: aceptan y devuelven únicamente `purchasePrice: number | null`.
  - Etiquetas térmicas (`GET /hardware-items/:id/barcode-label`, `POST /hardware-items/barcode-labels/batch`, `POST /inventory/barcode-labels/by-model`): ahora devuelven `purchasePrice: number | null` en lugar de `price`.

### Instrucciones Exactas para Frontend
1. **Catálogo Maestro (`CatalogForm.tsx`, `catalogModels.ts`, `catalogService.ts`, `CatalogPage.tsx`, `CatalogDetailPanel.tsx`):**
   - Eliminar el campo `basePrice` de los tipos (`CatalogItem`, `CreateCatalogInput`, `UpdateCatalogInput`), de `UPDATE_FIELDS`, del formulario `CatalogForm.tsx` y de las tablas/fichas del catálogo.
2. **Ingreso y Stock (`MerchandiseInboundPage.tsx`, `hardwareItemService.ts`, `quantityStockService.ts`, `QuantityStockPage.tsx`, `CatalogUnitsPanel.tsx`, `hardwareModels.ts`, `quantityModels.ts`):**
   - Reemplazar los inputs, columnas y propiedades `costPrice` y `salePrice` por un único campo **"Precio de compra"** (`purchasePrice?: number | null`).
   - En `UpdateHardwareItemInput` (`PATCH /hardware-items/:id`) y `UpdateQuantityStockInput` (`PATCH /quantity-stock/:id`), enviar únicamente `purchasePrice` (no enviar `costPrice` ni `salePrice`).
3. **Etiquetas Térmicas (`barcodeLabelModels.ts`, `InventoryLabelsPage.tsx`, `BarcodeLabelsPanel.tsx`, `labelPdfService.ts`):**
   - Actualizar `BarcodeLabel` y `ModelBarcodeLabel` reemplazando `price: number | null` por `purchasePrice: number | null`.
   - Pasar `label.purchasePrice` al generador de PDF/SVG (`labelPdfService.ts`) y vista previa.

---

## 7. Fase 3 — Ventas, Garantías (POS), Pases de Terceros y Ajustes en Empresas / Catálogo

### 7.1. Cambios en Endpoints Existentes
1. **Empresas (`POST /companies`, `PATCH /companies/:id`, `GET /companies`):**
   - Ahora aceptan y retornan `phone: string | null` y `receiptTerms: string | null` para configurar los datos del emisor en el ticket SUNAT-ready.
2. **Catálogo (`GET /catalog`):**
   - Sin el query param `?active=`, el backend retorna primero los productos `active: true` y al final los `active: false`, manteniendo `totalStock`, `centralStock` y `puestosStock` reales en ambos casos.

### 7.2. Nuevos Endpoints del Módulo POS (`Sales`)
1. **`POST /sales`** (`ADMIN`, `ENCARGADO_ALMACEN`):
   - Emite `BOLETA` (`B001`), `FACTURA` (`F001`, exige `customerDocType: 'RUC'` de 11 dígitos) o `NOTA_VENTA` (`NV01`).
   - Cada línea propia especifica `sourceLocationId` (permite combinar en una venta una laptop de `Almacén Central` y accesorios/regalos de un `PUESTO`).
   - No permite mezclar productos propios de distintas empresas en un mismo comprobante (`400 Bad Request`).
   - Soporta `isGift: true` (`unitPrice: 0`), upgrades (RAM/SSD en línea separada) y `isThirdPartyPass: true` (`passOriginStore`, `passBrand`, `passModel`, `serialNumber?`, `passAgreedCost?`). Si todos los ítems son por pase, `companyId` es obligatorio en cabecera.
   - Soporta `paymentMethod: 'MIXTO'` con `paymentBreakdown: [{ method, amount }]` cuya suma debe igualar `totalAmount`.
2. **`GET /sales`** y **`GET /sales/:id`** (`ADMIN`, `ENCARGADO_ALMACEN`, `VENDEDOR`, `TECNICO`):
   - `GET /sales` filtra por `search` (número de comprobante, serie de hardware, DNI/RUC o nombre de cliente), `companyId`, `locationId`, `sellerUserId`, `receiptType`, `status`, `startDate`, `endDate`.
   - `GET /sales/:id` y `GET /sales/:id/receipt` aceptan UUIDv4 o `receiptNumber` (ej. `B001-00000001`), con query param opcional `?companyId=` para desambiguar entre empresas.
   - `VENDEDOR` y `TECNICO` solo visualizan comprobantes de su `locationId`.
3. **`GET /sales/:id/receipt`**:
   - Entrega la estructura completa para impresión térmica SUNAT-ready (`company`, `receiptTitle`, `customer`, `items[]` sin revelar marcas de pase de terceros, `taxableAmount`, `igvAmount`, `totalAmount`, `paymentBreakdown`, `amountInWords`, `qrPayload`, `consultationUrl`, `termsAndConditions`).
4. **`GET /sales/third-party-passes`** y **`PATCH /sales/third-party-passes/:saleItemId/pay`** (`ADMIN`, `ENCARGADO_ALMACEN`):
   - Bandeja de cuentas por pagar por pases de terceros (filtrable por `paid`, `passOriginStore`, `companyId`, fechas) y liquidación con `passAgreedCost?` y `passPaidNotes?`.
5. **`POST /sales/warranties`**, **`GET /sales/warranties`** y **`PATCH /sales/warranties/items/:hardwareItemId/resolve`**:
   - `DEVOLUCION_DINERO` o `CAMBIO_EQUIPO` atómicos: anula boleta original (`ANULADA`), mueve el equipo devuelto a `EN_GARANTIA`, opcionalmente reingresa `restockSaleItemIds` a `EN_STOCK`, emite nueva boleta vinculada en `CAMBIO_EQUIPO` y genera código `GAR-XXXXXX`.
   - `PATCH /sales/warranties/items/:hardwareItemId/resolve` permite resolver un equipo `EN_GARANTIA` a `REINGRESO_STOCK` (`+1` en `QuantityStock` en `locationId`) o `DE_BAJA`.
