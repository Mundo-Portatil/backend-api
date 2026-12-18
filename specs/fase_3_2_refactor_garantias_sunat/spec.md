# Especificación Técnica — Fase 3.2: Refactorización Integral de Garantías (SUNAT-Ready) y Manejo de Regalos

## 1. Objetivo y Alcance
Refactorizar el flujo de **Garantías** en `backend-api` y `frontend-web` para:
1. Eliminar la exigencia obligatoria de un equipo serializado devuelto, permitiendo gestionar garantías sobre **todos los productos de un comprobante** (con serie, por cantidad y regalos) desde una única lista seleccionable.
2. Soportar de forma alineada a **SUNAT** (con documentos y datos simulados listos para futura conexión) las **4 modalidades reales de garantía**, incluyendo el tratamiento tributario y de almacén para **productos de regalo (bonificaciones)**:
   - **Devolución de dinero (Total o Parcial)** con Nota de Crédito SUNAT (`Cód. 06` o `Cód. 07`).
   - **Cambio por el mismo modelo** (producto pagado o regalo idéntico) mediante **Acta de Garantía / Canje** sin emitir Nota de Crédito.
   - **Cambio de producto pagado por otro modelo** (igual, mayor o menor valor) mediante Nota de Crédito (`06` o `07`) + nueva boleta/factura.
   - **Cambio de regalo por otro modelo diferente** (sin cobro al cliente) mediante Acta de Garantía + **Comprobante de Transferencia Gratuita** (leyenda SUNAT y valor referencial).
3. Soportar **productos por cantidad** (además de equipos con serie) en estado **En Garantía**, unificando ambos tipos en una sola bandeja de **Productos en Garantía** para resolverlos como *Reingresar a stock* o *Dar de baja*.

### Alcance Excluido
- **NO** incluir flujos de anulación o corrección administrativa de comprobantes por error de digitación (códigos SUNAT `01`, `02`, `03`, `09`). Esta fase cubre exclusivamente casos de garantía y devolución de mercadería.

### Reglas Obligatorias
- **Full-Stack:** Se actualizan tanto `backend-api` como `frontend-web`.
- **Arquitectura Hexagonal (`@specs/CONSTITUTION.md`):** `domain/` y `application/` en `backend-api` con 0 imports de `@prisma/client`, `@nestjs/swagger` o `class-validator`.
- **Prisma v5.22.0:** Prohibido actualizar versión de Prisma.
- **Integridad de Stock (`TransactionManagerPort`):** Todas las operaciones son atómicas y nunca alteran `QuantityStock.lastInboundAt` ni sobreescriben `purchasePrice` con `null`.
- **Lenguaje de negocio en UI:** Todo texto visible en `frontend-web` debe estar en español natural de tienda/almacén (sin tecnicismos).

---

## 2. Reglas de Negocio por Modalidad

### 2.1. Selección Unificada de Productos del Comprobante (Regla Base)
- Un comprobante en estado `EMITIDA` o `DEVUELTA_PARCIAL` puede tener **una o más garantías** mientras le queden ítems/unidades disponibles (`remainingQuantity > 0`).
- El detalle de venta (`GET /sales/:id`) debe exponer en cada `SaleItem`: `returnedQuantity` y `remainingQuantity` para impedir devoluciones o canjes duplicados.
- Al registrar una garantía, se exige marcar **al menos 1 producto** de la lista con cantidad entre `1` y `remainingQuantity`.
- Cada ítem marcado define su **destino de almacén (`disposition`)**:
  - **`EN_GARANTIA`:** El producto fallado ingresa a control de garantía (**no** suma a `QuantityStock` vendible).
    - Si es serializado: `HardwareItem.status = 'EN_GARANTIA'` y `locationId = sedeRecepcion`.
    - Si es por cantidad: se registra en `WarrantyReturnItem` con `resolutionStatus = 'PENDIENTE'` (sin sumar a `QuantityStock`).
  - **`REINGRESO_STOCK`:** Producto sano devuelto junto a una garantía (por ejemplo, una funda o mouse de regalo que el cliente devuelve sin falla al devolver la laptop). Reingresa de inmediato al stock vendible en `sedeRecepcion`:
    - Si es serializado: `HardwareItem.status = 'EN_STOCK'`, `locationId = sedeRecepcion`, `+1` en `QuantityStock`.
    - Si es por cantidad: `+quantity` en `QuantityStock` para `(catalogId, sedeRecepcion, companyId)`.
- **Regalos en devolución de equipo principal:** Marcar regalos como devueltos es **opcional** (no obligatorio). Cuando se marcan junto a una devolución de dinero de un equipo principal, la interfaz sugiere por defecto `REINGRESO_STOCK` (sano) y su monto de devolución es `S/ 0.00`.
- **Productos por pase (terceros):** Si el comprobante incluye ítems marcados `isThirdPartyPass: true`, pueden seleccionarse para efectos de devolución de dinero/trazabilidad, sin modificar stock propio (`HardwareItem` ni `QuantityStock`).

---

### 2.2. Modalidad 1: Devolución de Dinero (`DEVOLUCION_DINERO` — Total o Parcial)
- **Requisitos:**
  - Al menos 1 ítem **pagado** (`isGift === false`) marcado para devolución (no se puede emitir devolución de dinero únicamente por regalos de `S/ 0.00`).
  - El monto a devolver (`refundAmount`) se calcula automáticamente como la suma de `(quantity * unitPrice)` únicamente de los ítems pagados marcados (los regalos devueltos aportan `0.00`).
- **Determinación automática Total vs. Parcial:**
  - **Devolución Total:** Si todos los ítems pagados restantes del comprobante quedan en `remainingQuantity === 0`:
    - La boleta original pasa a `status = 'ANULADA'`.
    - Si el comprobante original era `BOLETA` o `FACTURA`, se genera automáticamente una **Nota de Crédito** con código SUNAT **`06` (Devolución total)**.
  - **Devolución Parcial:** Si aún quedan ítems o unidades pagadas vigentes en el comprobante:
    - La boleta original pasa a `status = 'DEVUELTA_PARCIAL'`.
    - Si el comprobante original era `BOLETA` o `FACTURA`, se genera automáticamente una **Nota de Crédito** con código SUNAT **`07` (Devolución por ítem)** por el subtotal devuelto (`taxableAmount`, `igvAmount`, `totalAmount`).
  - Si el comprobante original era `NOTA_VENTA`, no se emite Nota de Crédito SUNAT (`creditNoteId = null`); queda respaldado por el Acta de Garantía interna.

---

### 2.3. Modalidad 2: Cambio por el Mismo Modelo (`CAMBIO_MISMO_MODELO`)
- Aplica tanto a **productos pagados** (ej. laptop defectuosa cambiada por otra del mismo modelo/SKU) como a **regalos** (ej. mouse de regalo fallado cambiado por otro mouse del mismo modelo/SKU).
- **Regla SUNAT:** **No** se emite Nota de Crédito ni se anula la boleta original (`Sale.status` se mantiene intacto).
- **Movimiento atómico:**
  - Cada ítem marcado entra como `EN_GARANTIA`.
  - Por cada ítem marcado se entrega un reemplazo del **mismo `catalogId`** y misma empresa/cantidad:
    - Si es serializado: se selecciona/escanea un `replacementHardwareItemId` en estado `EN_STOCK` del mismo `catalogId` (en la `replacementLocationId` elegida); pasa a `VENDIDO` y descuenta `-1` en `QuantityStock`.
    - Si es por cantidad: se descuenta `-quantity` en `QuantityStock` del mismo `catalogId` en la `replacementLocationId` (y `replacementCompanyId`) elegida.
  - `refundAmount = 0`, `extraChargedAmount = 0`.
- **Documento emitido:** **Acta de Garantía / Canje (`GAR-XXXXXX`)** imprimible, referenciando el comprobante original, el producto/serie recibido con falla y el producto/serie nuevo entregado.

---

### 2.4. Modalidad 3: Cambio de Producto Pagado por Otro Modelo (`CAMBIO_OTRO_MODELO`)
- Aplica cuando el cliente devuelve uno o más **productos pagados** (`isGift === false`) para llevarse otro modelo diferente (igual, mayor o menor precio).
- **Movimiento atómico:**
  - Los ítems marcados pasan a `EN_GARANTIA` (o `REINGRESO_STOCK` si el usuario marca también regalos sanos devueltos).
  - Se actualiza la boleta original a `ANULADA` (si no quedan ítems pagados pendientes) o `DEVUELTA_PARCIAL` (si quedan ítems pagados pendientes).
  - Si la venta original era `BOLETA` o `FACTURA`, se emite automáticamente la **Nota de Crédito** (`Cód. 06` si total, `Cód. 07` si parcial) por el valor devuelto (`returnedPaidAmount`).
  - En la **misma transacción**, se emite una **nueva venta (`replacementSale`)** con el nuevo producto (descontando su stock normal y vinculando `originalSaleId`).
  - Cálculo automático de diferencia de caja:
    - `extraChargedAmount = Math.max(0, replacementSale.totalAmount - returnedPaidAmount)`
    - `refundAmount = Math.max(0, returnedPaidAmount - replacementSale.totalAmount)`

---

### 2.5. Modalidad 4: Cambio de Regalo por Otro Modelo Diferente (`CAMBIO_REGALO_OTRO_MODELO`)
- Aplica cuando uno o más **productos de regalo** (`isGift === true`) de la boleta fallan y se reemplazan por un modelo distinto **sin cobrar diferencia al cliente**.
- **Regla SUNAT:** **No** se emite Nota de Crédito sobre la boleta original ni se anula la venta principal (la laptop sigue vigente).
- **Movimiento atómico:**
  - Los regalos fallados marcados pasan a `EN_GARANTIA`.
  - Se emite un **Comprobante de Transferencia Gratuita (`Sale` con `isFreeTransfer = true`)** del mismo tipo de documento base (`BOLETA` o `FACTURA` o `NOTA_VENTA`) con:
    - `referenceSaleId = originalSale.id`
    - `taxableAmount = 0`, `igvAmount = 0`, `totalAmount = 0`
    - `freeTransferLegend = 'TRANSFERENCIA GRATUITA DE UN BIEN Y/O SERVICIO PRESTADO GRATUITAMENTE'`
    - Cada línea de reemplazo registra su `referenceUnitValue` (valor referencial de mercado/compra), `unitPrice = 0`, `subtotal = 0`, `isGift = true` y descuenta su stock desde `sourceLocationId`.
    - `observation` prellenada automáticamente: `"Reemplazo por garantía de obsequio correspondiente al comprobante <receiptNumber>"` (editable).
  - `refundAmount = 0`, `extraChargedAmount = 0`.
- **Documentos emitidos:** **Acta de Garantía (`GAR-XXXXXX`)** + **Comprobante de Transferencia Gratuita** imprimible.

---

### 2.6. Bandeja Unificada y Resolución de Productos en Garantía (Serie + Cantidad)
- Todo `WarrantyReturnItem` con `disposition === 'EN_GARANTIA'` nace con `resolutionStatus = 'PENDIENTE'`.
- `GET /sales/warranties/pending-items`: Lista unificada de todos los ítems en garantía (tanto equipos serializados como productos por cantidad), filtrable por `resolutionStatus` (`PENDIENTE`, `REINGRESO_STOCK`, `DE_BAJA`), `search` (código `GAR-`, comprobante, serie, marca/modelo) y `locationId`.
- `PATCH /sales/warranties/pending-items/:warrantyReturnItemId/resolve` (`ADMIN`, `ENCARGADO_ALMACEN`):
  - Resuelve el ítem en garantía:
    - **`REINGRESO_STOCK`:** Exige `locationId` activo. Si es serializado, pasa `HardwareItem` a `EN_STOCK` en `locationId` y suma `+1` en `QuantityStock`. Si es por cantidad, suma `+quantity` en `QuantityStock` para `(catalogId, locationId, companyId)`.
    - **`DE_BAJA`:** Si es serializado, pasa `HardwareItem` a `DE_BAJA` (sin sumar stock). Si es por cantidad, marca el `WarrantyReturnItem` como `DE_BAJA` (sin sumar stock).
  - Registra `resolvedAt`, `resolvedByUserId`, `resolvedLocationId`, `resolutionNotes` y evento `WARRANTY_ITEM_RESOLVED` en bitácora.

---

## 3. Cambios en Base de Datos (`backend-api/prisma/schema.prisma`)

1. **Enums:**
   - `SaleStatus`: agregar `DEVUELTA_PARCIAL` (`EMITIDA`, `DEVUELTA_PARCIAL`, `ANULADA`).
   - `WarrantyType`: actualizar a `DEVOLUCION_DINERO`, `CAMBIO_MISMO_MODELO`, `CAMBIO_OTRO_MODELO`, `CAMBIO_REGALO_OTRO_MODELO`.
   - Nuevos enums:
     - `WarrantyItemDisposition`: `EN_GARANTIA`, `REINGRESO_STOCK`
     - `WarrantyResolutionStatus`: `NO_APLICA`, `PENDIENTE`, `REINGRESO_STOCK`, `DE_BAJA`
     - `CreditNoteReasonCode`: `DEVOLUCION_TOTAL` (`06`), `DEVOLUCION_POR_ITEM` (`07`)
2. **Evolución de `Sale` y `SaleItem`:**
   - En `Sale`: agregar `isFreeTransfer Boolean @default(false)`, `freeTransferLegend String?`, `referenceSaleId String?` (relación opcional a la venta original para transferencias gratuitas).
   - En `SaleItem`: agregar `referenceUnitValue Decimal? @db.Decimal(10, 2)` (usado en líneas de transferencia gratuita).
3. **Evolución de `WarrantyReturn` (`warranty_returns`):**
   - Quitar `@unique` de `originalSaleId` (para permitir múltiples garantías parciales sobre una misma boleta) manteniendo índice `@@index([originalSaleId])`.
   - Hacer opcional/retirar la dependencia única `returnedHardwareItemId` (ahora los ítems devueltos viven en `items WarrantyReturnItem[]`).
   - Agregar `creditNoteId String? @unique` y `freeTransferSaleId String? @unique`.
4. **Nuevo modelo `WarrantyReturnItem` (`@@map("warranty_return_items")`):**
   - `id`, `warrantyReturnId`, `saleItemId`, `hardwareItemId?`, `catalogId?`, `companyId?`, `descriptionSnapshot`, `serialNumberSnapshot?`, `quantity`, `unitPriceSnapshot`, `isGift`, `isThirdPartyPass`, `disposition`, `resolutionStatus`, `resolvedAt?`, `resolvedByUserId?`, `resolvedLocationId?`, `resolutionNotes?`, y campos de reemplazo para `CAMBIO_MISMO_MODELO` (`replacementHardwareItemId?`, `replacementSerialSnapshot?`, `replacementLocationId?`, `replacementCompanyId?`).
5. **Nuevo modelo `CreditNote` (`@@map("credit_notes")`):**
   - `id`, `series` (`BC01` para boleta, `FC01` para factura), `correlative`, `creditNoteNumber` (`BC01-00000001`), `companyId`, `originalSaleId`, `reasonCode` (`DEVOLUCION_TOTAL` | `DEVOLUCION_POR_ITEM`), `reasonDescription`, `taxableAmount`, `igvAmount`, `totalAmount`, `sunatStatus` (`PENDIENTE_ENVIO`), `sunatHash`, `issuedByUserId`, `createdAt`.
   - Restricciones multi-empresa: `@@unique([companyId, series, correlative])` y `@@unique([companyId, creditNoteNumber])`.

---

## 4. Endpoints en `backend-api`

- `POST /sales/warranties` (`ADMIN`, `ENCARGADO_ALMACEN`): Procesa cualquiera de las 4 modalidades atómicamente.
- `GET /sales/warranties` (`ADMIN`, `ENCARGADO_ALMACEN`, `VENDEDOR`, `TECNICO`): Lista paginada con detalle de ítems, nota de crédito y comprobante asociado.
- `GET /sales/warranties/:id/act` (`ADMIN`, `ENCARGADO_ALMACEN`, `VENDEDOR`, `TECNICO`): Payload estructurado para vista previa e impresión del **Acta de Garantía / Canje**.
- `GET /sales/credit-notes` y `GET /sales/credit-notes/:id/receipt` (`ADMIN`, `ENCARGADO_ALMACEN`, `VENDEDOR`, `TECNICO`): Listado y payload imprimible de **Nota de Crédito** (formato ticket térmico SUNAT-ready con referencia al comprobante modificado, código `06`/`07`, montos, monto en letras y QR simulado).
- `GET /sales/warranties/pending-items` (`ADMIN`, `ENCARGADO_ALMACEN`): Bandeja unificada de productos en garantía (con serie y por cantidad).
- `PATCH /sales/warranties/pending-items/:warrantyReturnItemId/resolve` (`ADMIN`, `ENCARGADO_ALMACEN`): Resuelve un ítem en garantía (`REINGRESO_STOCK` o `DE_BAJA`).
- `GET /sales/:id` y `GET /sales/:id/receipt`:
  - `GET /sales/:id` incluye `returnedQuantity` y `remainingQuantity` por cada `SaleItem`, además de referencias a `warranties` y `creditNotes`.
  - `GET /sales/:id/receipt` soporta comprobantes de transferencia gratuita (`isFreeTransfer: true`, valor referencial por ítem, totales en `0.00` y leyenda SUNAT).

---

## 5. Requisitos de Interfaz en `frontend-web`

1. **Formulario de Registro de Garantía:**
   - Eliminar por completo el selector superior *"Equipo serializado devuelto"*.
   - Al cargar un comprobante (buscado por número o por serie), mostrar las 4 modalidades claras en lenguaje de negocio:
     1. *Devolución de dinero*
     2. *Cambio por el mismo modelo*
     3. *Cambio por otro modelo*
     4. *Cambio de regalo por otro modelo*
   - Mostrar una **única lista** con todos los productos del comprobante que aún tengan unidades disponibles (mostrando badge si es `Regalo`, su serie si tiene, precio y unidades disponibles).
   - Exigir mínimo 1 producto seleccionado; si `remainingQuantity > 1`, mostrar control numérico de cantidad a devolver.
   - Por cada ítem marcado, selector simple de destino: **`En garantía (Falla)`** o **`Regresa a stock normal (Sano)`** (si se marca un regalo en una devolución de dinero, preseleccionar `Regresa a stock normal (Sano)` de forma editable y opcional).
   - Mostrar resumen en vivo del monto a devolver / diferencia de caja y qué documento se generará (Nota de Crédito, Acta de Garantía y/o Comprobante de Transferencia Gratuita).
2. **Bandeja "Productos en Garantía":**
   - Mostrar en una sola tabla tanto equipos con serie como productos por cantidad en estado `PENDIENTE`, con acciones **Reingresar a stock** (eligiendo sede destino) y **Dar de baja**.
3. **Impresión de Documentos:**
   - Vista previa e impresión térmica para **Acta de Garantía / Canje**, **Nota de Crédito** y **Comprobante de Transferencia Gratuita** (con leyenda SUNAT y valor referencial).