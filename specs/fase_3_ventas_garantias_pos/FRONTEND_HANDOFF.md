# Frontend Handoff — Fase 3: Módulo de Ventas (POS), Garantías, Pases de Terceros y Ajustes de Catálogo/Empresas

> **Destinatario:** Equipo / Desarrollador de `frontend-web`  
> **Propósito:** Documentar todos los nuevos endpoints, contratos TypeScript, reglas de validación, roles y cambios en endpoints existentes introducidos en la **Fase 3** del `backend-api`.

---

## 1. Cambios en Endpoints Existentes (Retrocompatibles)

### 1.1. Empresas (`POST /companies`, `PATCH /companies/:id`, `GET /companies`)
Se agregaron dos campos opcionales pensados para la cabecera y pie del ticket térmico SUNAT-ready:
- `phone?: string | null` (teléfono/WhatsApp de contacto de la empresa)
- `receiptTerms?: string | null` (términos y condiciones de garantía al pie del comprobante)

```ts
export interface Company {
  id: string;
  name: string;
  ruc: string;
  address: string;
  phone: string | null;          // NUEVO
  receiptTerms: string | null;   // NUEVO
  active: boolean;
  createdAt: string;
  updatedAt: string;
}
```
> **Acción recomendada en Frontend:** Agregar ambos inputs opcionales en el modal de crear/editar empresa (`CompaniesPage` / `CompanyForm`).

### 1.2. Catálogo Maestro (`GET /catalog`)
- Cuando se consulta **sin** `?active=`, el backend ahora ordena automáticamente:
  1. Productos activos (`active: true`) arriba (`createdAt: desc`).
  2. Productos inactivos (`active: false`) al final (`createdAt: desc`).
- Los productos inactivos conservan el cálculo real de `totalStock`, `centralStock` y `puestosStock`.
- Cuando se envía `?active=true` o `?active=false`, filtra estrictamente por ese estado.

### 1.3. Selector de Vendedores (`GET /users` y nuevo `GET /sales/sellers`)
- **`GET /users`:** Ahora permite el acceso a `ENCARGADO_ALMACEN` (además de `ADMIN`), manteniendo `POST /users` y `PATCH /users/:id` exclusivos de `ADMIN`. Así, si el frontend consulta `GET /users` como encargado de almacén, ya no recibirá `403 Forbidden`.
- **`GET /sales/sellers` (Nuevo, recomendado para el POS):** Devuelve directamente los usuarios activos con rol `VENDEDOR`, `ENCARGADO_ALMACEN` o `ADMIN` ordenados por nombre (`{ id, name, role, locationId, locationName }`), con filtro opcional `?locationId=`.

---

## 2. Tipos e Interfaces TypeScript para Fase 3 (`Sales`)

```ts
export type ReceiptType = 'BOLETA' | 'FACTURA' | 'NOTA_VENTA';
export type SaleStatus = 'EMITIDA' | 'ANULADA';
export type CustomerDocType = 'SIN_DOC' | 'DNI' | 'RUC';
export type SunatStatus = 'PENDIENTE_ENVIO' | 'NO_APLICA' | 'ACEPTADO_SIMULADO';
export type PaymentMethod = 'EFECTIVO' | 'TARJETA' | 'TRANSFERENCIA' | 'MIXTO' | 'YAPE' | 'PLIN';
export type SinglePaymentMethod = Exclude<PaymentMethod, 'MIXTO'>;
export type WarrantyType = 'DEVOLUCION_DINERO' | 'CAMBIO_EQUIPO';

export interface PaymentBreakdownItem {
  method: SinglePaymentMethod;
  amount: number;
}

export interface CreateSaleItemInput {
  isThirdPartyPass?: boolean;
  // Producto propio
  sourceLocationId?: string;
  hardwareItemId?: string;
  catalogId?: string;
  companyId?: string; // Opcional para desambiguar si hay múltiples empresas en esa sede
  // Producto por pase (terceros)
  passOriginStore?: string;
  passBrand?: string;
  passModel?: string;
  serialNumber?: string;
  passAgreedCost?: number;
  // Comunes
  quantity?: number; // Default 1; serializados siempre = 1
  unitPrice: number; // >= 0; si isGift === true debe ser 0
  isGift?: boolean;
}

export interface CreateSaleInput {
  receiptType: ReceiptType;
  companyId?: string; // Obligatorio si todos los ítems son isThirdPartyPass: true
  locationId: string; // Sede/puesto donde se concretó la venta
  sellerUserId: string; // VENDEDOR, ENCARGADO_ALMACEN o ADMIN activo
  customerDocType: CustomerDocType;
  customerDocNumber?: string; // Obligatorio si DNI (8 dígitos) o RUC (11 dígitos)
  customerName: string;
  customerAddress?: string;
  paymentMethod: PaymentMethod;
  paymentBreakdown?: PaymentBreakdownItem[]; // Obligatorio si paymentMethod === 'MIXTO'
  observation?: string;
  items: CreateSaleItemInput[];
}
```

---

## 3. Endpoints Nuevos del Módulo `Sales`

### 3.1. Registrar Venta Presencial (`POST /sales`)
- **Roles permitidos:** `ADMIN`, `ENCARGADO_ALMACEN` (`VENDEDOR` y `TECNICO` reciben `403 Forbidden`).
- **Reglas de negocio clave para el formulario POS:**
  1. **Descuento por línea (`sourceLocationId`):** Cada línea propia indica desde qué sede se descuenta (`Almacén Central` o un `PUESTO`). Esto permite vender en una misma boleta una laptop desde `Almacén Central` y un mouse de regalo desde `Puesto 102`.
  2. **Empresa única:** No se pueden mezclar productos propios de distintas empresas en un mismo comprobante (`400 Bad Request`: *"No se pueden mezclar productos de distintas empresas en un mismo comprobante. Genere comprobantes separados por empresa."*).
  3. **Comprobantes y documento del cliente:**
     - `BOLETA`: serie `B001`.
     - `FACTURA`: serie `F001`, **exige** `customerDocType: 'RUC'` y `customerDocNumber` de 11 dígitos (`^\d{11}$`).
     - `NOTA_VENTA`: serie `NV01`, `sunatStatus = 'NO_APLICA'`.
  4. **Regalos y Upgrades:**
     - Regalos: enviar `isGift: true`, `unitPrice: 0` como línea independiente (se descuenta de stock y aparece en el comprobante).
     - Upgrades (RAM / SSD adicional): agregar el componente como línea independiente con su `sourceLocationId` y precio. Si se retira una RAM/SSD original del equipo, anotarlo en `observation` y registrarlo luego manualmente en inventario como segunda mano.
  5. **Productos por "Pase" (Terceros):**
     - Marcar `isThirdPartyPass: true` con `passOriginStore`, `passBrand`, `passModel`, `serialNumber?`, `quantity`, `unitPrice` y `passAgreedCost?`.
     - Si la venta solo tiene pases de terceros, enviar `companyId` en la cabecera para determinar la empresa emisora.
  6. **Pagos:** Si `paymentMethod === 'MIXTO'`, enviar `paymentBreakdown` cuya suma coincida exactamente con `totalAmount` (tolerancia `0.01`).
- **Respuesta (`201 Created`):** `SaleDetailResponse` con `id`, `receiptNumber` (`B001-00000001`), `taxableAmount`, `igvAmount`, `totalAmount`, `sunatStatus`, `sunatHash` y `items[]`.

### 3.2. Listar Ventas (`GET /sales`) y Consultar Detalle (`GET /sales/:id`)
- **Roles permitidos:** `ADMIN`, `ENCARGADO_ALMACEN`, `VENDEDOR`, `TECNICO`.
- **Ámbito por rol:** `VENDEDOR` y `TECNICO` quedan acotados automáticamente a las ventas de su `locationId`.
- **`GET /sales` Query Params:** `search` (busca por `receiptNumber`, `serialNumberSnapshot`, `customerDocNumber` o `customerName`), `companyId`, `locationId`, `sellerUserId`, `receiptType`, `status` (`EMITIDA` | `ANULADA`), `startDate`, `endDate`, `page` (default `1`), `limit` (default `20`).
- **`GET /sales/:id`:** Acepta UUIDv4 o `receiptNumber` (ej. `B001-00000001`). Acepta query param opcional `?companyId=` para desambiguar si dos empresas comparten el mismo `receiptNumber`.

### 3.3. Comprobante SUNAT-Ready para Impresión Térmica (`GET /sales/:id/receipt`)
- **Roles permitidos:** `ADMIN`, `ENCARGADO_ALMACEN`, `VENDEDOR`, `TECNICO`.
- **Query Params:** `?companyId=` (opcional si `:id` es `receiptNumber`).
- **Respuesta (`200 OK`):**
  ```ts
  export interface ReceiptResponse {
    saleId: string;
    company: {
      id: string;
      name: string;
      ruc: string;
      address: string;
      phone: string | null;
      receiptTerms: string | null;
    };
    receiptType: ReceiptType;
    receiptTitle: string; // "BOLETA DE VENTA ELECTRÓNICA" | "FACTURA ELECTRÓNICA" | "NOTA DE VENTA"
    receiptNumber: string;
    status: SaleStatus;
    issuedAt: string;
    customer: {
      docType: CustomerDocType;
      docNumber: string | null;
      name: string;
      address: string | null;
    };
    paymentCondition: string; // "CONTADO"
    sellerName: string;
    observation: string | null;
    items: Array<{
      description: string;
      serialNumber: string | null;
      quantity: number;
      unitMeasure: string; // "UND"
      unitPrice: number;
      subtotal: number;
      isGift: boolean;
    }>;
    taxableAmount: number;
    igvAmount: number;
    totalAmount: number;
    paymentBreakdown: PaymentBreakdownItem[];
    amountInWords: string;      // Ej: "Dos mil ochocientos con 00/100 Soles"
    qrPayload: string;          // Cadena estándar SUNAT simulada para renderizar QR
    consultationUrl: string;    // URL simulada de consulta CPE
    termsAndConditions: string | null;
  }
  ```
> **Importante:** Las líneas por pase de terceros se devuelven en `items[]` con formato limpio sin revelar ni mostrar texto de "pase" en el comprobante impreso.

### 3.4. Bandeja de Pases de Terceros por Pagar
1. **`GET /sales/third-party-passes`** (`ADMIN`, `ENCARGADO_ALMACEN`):
   - **Query Params:** `paid` (`true` | `false`), `passOriginStore`, `companyId`, `startDate`, `endDate`, `page`, `limit`.
   - Devuelve `{ items, total, page, limit }`, ordenando pendientes (`passPaid: false`) primero.
2. **`PATCH /sales/third-party-passes/:saleItemId/pay`** (`ADMIN`, `ENCARGADO_ALMACEN`):
   - **Body:** `{ passAgreedCost?: number, passPaidNotes?: string }`
   - Marca el pase como pagado (`passPaid: true`, `passPaidAt`) y registra auditoría.

### 3.5. Gestión Atómica de Garantías y Resolución
1. **`POST /sales/warranties`** (`ADMIN`, `ENCARGADO_ALMACEN`):
   - **Body:**
     ```ts
     export interface CreateWarrantyInput {
       type: 'DEVOLUCION_DINERO' | 'CAMBIO_EQUIPO';
       originalSaleId: string;
       returnedHardwareItemId: string;
       reason: string;
       locationId: string; // Sede de recepción del equipo defectuoso
       restockSaleItemIds?: string[]; // Otros ítems propios de la boleta que regresan a EN_STOCK
       replacementSale?: CreateSaleInput; // Obligatorio en CAMBIO_EQUIPO, prohibido en DEVOLUCION_DINERO
     }
     ```
   - **Efecto atómico:** Anula la boleta original (`status = 'ANULADA'`), pasa `returnedHardwareItemId` a `EN_GARANTIA` (sin sumar `QuantityStock`), reingresa `restockSaleItemIds` si aplica, emite `replacementSale` en `CAMBIO_EQUIPO`, y calcula automáticamente `refundAmount` y `extraChargedAmount` con código `GAR-XXXXXX`.
2. **`GET /sales/warranties`** (`ADMIN`, `ENCARGADO_ALMACEN`, `VENDEDOR`, `TECNICO`):
   - **Query Params:** `type`, `locationId`, `search` (código `GAR-...`, comprobante o serie), `startDate`, `endDate`, `page`, `limit`.
3. **`PATCH /sales/warranties/items/:hardwareItemId/resolve`** (`ADMIN`, `ENCARGADO_ALMACEN`):
   - **Body:**
     ```ts
     export interface ResolveWarrantyItemInput {
       resolution: 'REINGRESO_STOCK' | 'DE_BAJA';
       locationId?: string; // Obligatorio cuando resolution === 'REINGRESO_STOCK'
       notes: string;
     }
     ```
   - Permite sacar un equipo de la bandeja `GET /hardware-items?status=EN_GARANTIA` pasándolo nuevamente a `EN_STOCK` (`+1 QuantityStock` en `locationId`) o a `DE_BAJA`.
