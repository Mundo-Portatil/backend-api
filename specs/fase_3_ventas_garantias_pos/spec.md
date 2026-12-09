# Especificación Técnica — Fase 3: Módulo de Ventas, Garantías (POS), Pases de Terceros y Ajustes de Catálogo

## 1. Objetivo y Alcance
Implementar el **Módulo de Ventas y Garantías (`sales`)** centralizado en el **Encargado de Almacén** (`ENCARGADO_ALMACEN` / `ADMIN`), con descuento de stock por ubicación individual en cada línea de venta, soporte para regalos y upgrades, registro y control de cuentas por pagar de productos por "pase" (terceros), estructura de comprobantes electrónicos **SUNAT-ready** (con datos y QR simulados por ahora), gestión atómica de garantías (devolución total de dinero y cambio por equipo), y el ordenamiento de productos activos/inactivos en `GET /catalog`.

### Reglas Obligatorias (`@specs/CONSTITUTION.md`)
- **Arquitectura Hexagonal estricta:** `domain/` y `application/` deben permanecer libres de imports de `@prisma/client` y `@nestjs/swagger`.
- **Prohibido modificar `frontend-web`:** Solo inspección de lectura. Documentar todos los nuevos contratos y cambios en `@specs/API_CONTRACTS.md` y `@specs/fase_1_6_auditoria_refactor_inventario/FRONTEND_HANDOFF.md`.
- **Prisma v5.22.0:** Prohibido actualizar la versión de Prisma.

---

## 2. Reglas de Negocio Detalladas

### 2.1. Flujo Presencial de Ventas (`POST /sales`)
- **Roles que registran la venta:** Exclusivamente `ADMIN` y `ENCARGADO_ALMACEN` (`registeredByUserId` tomado del JWT). No existe bandeja de borradores ni envío digital al puesto; el encargado registra la venta y genera el comprobante para su impresión física.
- **Atribución de Vendedor y Puesto:**
  - `sellerUserId` (obligatorio): ID del colaborador activo que cerró la venta (`VENDEDOR`, `ENCARGADO_ALMACEN` o `ADMIN`).
  - `locationId` (obligatorio): ID de la ubicación activa (puesto de venta o almacén) donde se concretó la venta.
- **Ubicación de Descuento por Línea (`sourceLocationId`):**
  - Cada línea de producto propio en `items[]` especifica su `sourceLocationId` (puede ser `ALMACEN_CENTRAL` o cualquier `PUESTO`). Esto permite vender en un solo comprobante, por ejemplo, una laptop ubicada en `Almacén Central` y un mouse de regalo ubicado en `Puesto 102`.
  - Para ítems serializados (`hardwareItemId`), el backend valida que `HardwareItem.status === 'EN_STOCK'` y que `HardwareItem.locationId === line.sourceLocationId`.
  - Para ítems cuantitativos (`catalogId`), el backend valida existencias suficientes en `QuantityStock` para `(catalogId, sourceLocationId, companyId)`.
- **Regla Multi-Empresa (`companyId`):**
  - Todos los productos propios incluidos en una misma venta deben pertenecer a la **misma empresa** (`Company`).
  - Si se intentan mezclar productos propios de distintas empresas en una venta, rechazar con `400 Bad Request`: `"No se pueden mezclar productos de distintas empresas en un mismo comprobante. Genere comprobantes separados por empresa."`
  - Si la venta está compuesta únicamente por productos por pase (sin ítems propios), se requiere enviar explícitamente `companyId` activo en la cabecera para determinar la empresa emisora.
- **Upgrades (RAM / SSD) y Kits de Regalo:**
  - Componentes adicionales y accesorios de regalo (`isGift: true`, `unitPrice: 0`) se registran como líneas individuales, se descuentan de su `sourceLocationId` y se imprimen como líneas independientes en el comprobante (incluyendo su `SERIE` si son serializados).
  - Si en un upgrade se retira una memoria RAM o SSD original del equipo (aplica únicamente a RAM y SSD), dicha pieza retirada queda físicamente en almacén para que el encargado la registre manualmente después como segunda mano en el módulo de inventario; el POS no la auto-ingresa (opcionalmente puede registrarse en `observation`).

### 2.2. Productos por "Pase" (Terceros) y Recordatorio de Cuentas por Pagar
- Cualquier venta puede incluir una o más líneas marcadas con `isThirdPartyPass: true`.
- **Campos requeridos por línea de pase:**
  - `passOriginStore` (`string`, obligatorio): Puesto o tienda vecina de origen (ej. `"Puesto 115 - Bolognesi"`).
  - `passBrand` (`string`, obligatorio): Marca del producto.
  - `passModel` (`string`, obligatorio): Modelo del producto.
  - `serialNumber` (`string`, opcional): Número de serie si el producto lo posee.
  - `quantity` (`number`, default `1`): Cantidad vendida.
  - `unitPrice` (`number`, obligatorio, `>= 0`): Precio de venta al cliente final.
  - `passAgreedCost` (`number`, opcional, `>= 0`): Costo acordado a pagar al puesto vecino.
- **Comportamiento en Stock y Comprobante:**
  - No descuenta inventario propio ni interviene en la validación de empresa única.
  - En el comprobante impreso (`GET /sales/:id/receipt`), la línea de pase se renderiza exactamente igual que un producto propio (`<MARCA> <MODELO>` + `SERIE: <serialNumber>` si tiene), **sin mostrar ningún texto ni marca que indique que fue por pase**.
- **Bandeja / Recordatorio de Pases por Pagar:**
  - `GET /sales/third-party-passes`: Lista todos los `SaleItem` con `isThirdPartyPass = true` (filtrables por `paid: boolean`, `passOriginStore`, `startDate`, `endDate`, `page`, `limit`), mostrando el comprobante (`receiptNumber`), fecha de venta, vendedor, puesto origen, marca, modelo, serie, precio de venta (`unitPrice`), costo acordado (`passAgreedCost`), estado de pago (`passPaid`), fecha de pago (`passPaidAt`) y notas (`passPaidNotes`).
  - `PATCH /sales/third-party-passes/:saleItemId/pay`: Permite a `ADMIN` o `ENCARGADO_ALMACEN` marcar el pase como pagado (`passPaid = true`, `passPaidAt = now()`, `passPaidNotes` opcional y actualización opcional de `passAgreedCost`).

### 2.3. Comprobante Electrónico SUNAT-Ready (Datos Simulados)
- **Tipos de Comprobante (`ReceiptType`):**
  - `BOLETA`: Serie `B001`, correlativo secuencial de 8 dígitos por empresa (`B001-00000001`), `sunatStatus = PENDIENTE_ENVIO`.
  - `FACTURA`: Serie `F001`, correlativo secuencial de 8 dígitos por empresa (`F001-00000001`), exige `customerDocType = RUC` con 11 dígitos numéricos (`^\d{11}$`), `sunatStatus = PENDIENTE_ENVIO`.
  - `NOTA_VENTA`: Serie `NV01`, correlativo secuencial de 8 dígitos por empresa (`NV01-00000001`), `sunatStatus = NO_APLICA`.
- **Cálculo Tributario (IGV 18% incluido en los precios de venta):**
  - `totalAmount`: Suma de `subtotal` (`quantity * unitPrice`) de todas las líneas con `isGift === false`.
  - `taxableAmount` (`OP. GRAVADAS`): `Number((totalAmount / 1.18).toFixed(2))`.
  - `igvAmount` (`IGV (18%)`): `Number((totalAmount - taxableAmount).toFixed(2))`.
  - `amountInWords`: Conversión exacta a texto en español (ej. `"Dos mil cuatrocientos cincuenta con 00/100 Soles"`).
- **Pagos (`paymentMethod` y `paymentBreakdown`):**
  - Soporta `EFECTIVO`, `TARJETA`, `TRANSFERENCIA`, `YAPE`, `PLIN` y `MIXTO` (con arreglo `paymentBreakdown: [{ method, amount }]` cuya suma debe igualar `totalAmount`).
- **Endpoint de Impresión (`GET /sales/:id/receipt`):**
  - Entrega el objeto estructurado listo para renderizar el ticket térmico:
    - **Emisor (`company`):** `name`, `ruc`, `address`, `phone`, `receiptTerms`.
    - **Comprobante:** `receiptType`, `receiptTitle` (`BOLETA DE VENTA ELECTRÓNICA` / `FACTURA ELECTRÓNICA` / `NOTA DE VENTA`), `receiptNumber`, `issuedAt`.
    - **Cliente:** `docType`, `docNumber`, `name`, `address`.
    - **Operación:** `paymentCondition` (`CONTADO`), `sellerName`, `observation`.
    - **Ítems:** `description` (ficha técnica completa en formato limpio), `serialNumber` (`null` si no aplica), `quantity`, `unitMeasure` (`"UND"`), `unitPrice`, `subtotal`, `isGift`.
    - **Totales y Pie:** `taxableAmount`, `igvAmount`, `totalAmount`, `paymentBreakdown`, `amountInWords`, `qrPayload` (cadena estándar SUNAT simulada), `consultationUrl` (URL simulada), `termsAndConditions`.

### 2.4. Gestión Integral de Garantías (`POST /sales/warranties`)
- **Búsqueda de operación original:** `GET /sales` soporta filtro `search` por número de comprobante (`receiptNumber`), número de serie de equipo vendido (`serialNumber`) o documento/nombre del cliente.
- **Modalidades Atómicas (`ADMIN` / `ENCARGADO_ALMACEN`):**
  1. **Devolución total de dinero (`type: 'DEVOLUCION_DINERO'`):**
     - Anula la boleta original (`status = 'ANULADA'`, `voidReason`, `voidedAt`, `voidedByUserId`).
     - Pasa el equipo serializado devuelto (`returnedHardwareItemId`) de `VENDIDO` a `EN_GARANTIA` (no suma en `QuantityStock` ni está disponible para venta, pero sigue visible en `GET /hardware-items?status=EN_GARANTIA`).
     - Si la boleta original tenía otros ítems operativos que regresan a tienda (`restockSaleItemIds` opcional), los devuelve a `EN_STOCK` (`+1` o `+quantity` en `QuantityStock`).
     - Registra `WarrantyReturn` (`GAR-XXXXXX`) con `refundAmount = originalSale.totalAmount` y `extraChargedAmount = 0`.
  2. **Cambio por otro equipo (`type: 'CAMBIO_EQUIPO'`):**
     - Anula la boleta original (`status = 'ANULADA'`) y pasa `returnedHardwareItemId` a `EN_GARANTIA` (reingresando `restockSaleItemIds` si se indica).
     - En la **misma transacción atómica**, emite una **nueva venta (`Sale`)** con el equipo de reemplazo (`replacementSale`, ya sea del mismo modelo, mayor valor o menor valor), vinculando `originalSaleId` en la nueva boleta y descontando el stock del nuevo equipo.
     - Registra `WarrantyReturn` (`GAR-XXXXXX`) con `replacementSaleId`, `extraChargedAmount = Math.max(0, newSale.totalAmount - originalSale.totalAmount)` y `refundAmount = Math.max(0, originalSale.totalAmount - newSale.totalAmount)`.
- **Resolución posterior de equipos en garantía:**
  - `PATCH /sales/warranties/items/:hardwareItemId/resolve`: Permite a `ADMIN` o `ENCARGADO_ALMACEN` resolver un equipo que está `EN_GARANTIA`, pasándolo nuevamente a `EN_STOCK` (`+1 QuantityStock` en la ubicación indicada) cuando proveedor lo repara/cambia, o pasándolo a `DE_BAJA` si es irreparable.

### 2.5. Ajustes en Catálogo (`GET /catalog`) y Auditoría en Supabase
- **Ordenamiento Activos vs. Inactivos:**
  - Se mantiene permitido desactivar productos con stock (`PATCH /catalog/:id` con `active: false`).
  - Cuando `GET /catalog` se consulta **sin** `?active=`, devuelve todos los productos ordenados con **`active: true` arriba y `active: false` al final**, manteniendo el cálculo real de `totalStock`, `centralStock` y `puestosStock` también en los productos inactivos.
  - Cuando se envía `?active=true` o `?active=false`, filtra estrictamente por ese estado.
- **Reconciliación en Supabase:** Auditar si existe algún `HardwareItem` con `status = 'EN_STOCK'` sin su fila correspondiente en `quantity_stocks` para garantizar consistencia total.

---

## 3. Cambios en Base de Datos (`prisma/schema.prisma`)

1. **Nuevos Enums:**
   - `ReceiptType`: `BOLETA`, `FACTURA`, `NOTA_VENTA`
   - `SaleStatus`: `EMITIDA`, `ANULADA`
   - `CustomerDocType`: `SIN_DOC`, `DNI`, `RUC`
   - `SunatStatus`: `PENDIENTE_ENVIO`, `NO_APLICA`, `ACEPTADO_SIMULADO`
   - `WarrantyType`: `DEVOLUCION_DINERO`, `CAMBIO_EQUIPO`
2. **Modelo `Company`:** Agregar `phone String?` y `receiptTerms String?`.
3. **Modelo `Sale`:** Evolucionar con `receiptType`, `series`, `correlative`, `receiptNumber`, `companyId`, `locationId`, `sellerUserId`, `registeredByUserId`, `customerDocType`, `customerDocNumber`, `customerName`, `customerAddress`, `paymentCondition`, `observation`, `taxableAmount`, `igvAmount`, `totalAmount`, `paymentMethod`, `paymentBreakdown`, `status`, `sunatStatus`, `sunatHash`, `originalSaleId`, `voidReason`, `voidedAt`, `voidedByUserId`, `createdAt`, `updatedAt`.
4. **Modelo `SaleItem`:** Evolucionar con `sourceLocationId`, `itemId`, `quantityStockId`, `catalogId`, `descriptionSnapshot`, `serialNumberSnapshot`, `unitMeasure`, `quantity`, `unitPrice`, `subtotal`, `isGift`, `isThirdPartyPass`, `passOriginStore`, `passBrand`, `passModel`, `passAgreedCost`, `passPaid`, `passPaidAt`, `passPaidNotes`.
5. **Nuevo Modelo `WarrantyReturn` (`@@map("warranty_returns")`):** `id`, `code` (`GAR-XXXXXX`), `type`, `originalSaleId`, `replacementSaleId`, `returnedHardwareItemId`, `reason`, `refundAmount`, `extraChargedAmount`, `processedByUserId`, `locationId`, `createdAt`.