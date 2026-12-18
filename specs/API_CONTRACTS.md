# Guía Oficial de Contratos de API — Backend "Mundo Portátiles"

Este documento constituye el contrato de integración oficial para el equipo de **Frontend** (Web y Móvil). Cualquier comunicación cliente-servidor debe apegarse estrictamente a las especificaciones, rutas, tipos de datos y formatos descritos en esta guía.

---

## 1. Configuración General

### 1.1 Entorno y URL Base
- **Servidor Local (Desarrollo):** `http://localhost:3000`
- **Documentación Swagger / OpenAPI interactiva:** `http://localhost:3000/api`

### 1.2 Formato de Encabezados (Headers)
Excepto en rutas marcadas como **`Público`**, todas las peticiones deben incluir la cabecera estándar de autorización con el token JWT Bearer:

```http
Authorization: Bearer <access_token>
Content-Type: application/json
Accept: application/json
```

### 1.3 Formato Global de Errores (RFC 7807 / NestJS Standard)
El backend procesa todas las peticiones con un `ValidationPipe` estricto (`whitelist: true`, `forbidNonWhitelisted: true`, `transform: true`). En caso de error, el payload de respuesta tiene la siguiente estructura:

```json
{
  "message": [
    "El email es obligatorio",
    "La contraseña debe tener al menos 6 caracteres"
  ],
  "error": "Bad Request",
  "statusCode": 400
}
```

O para errores de negocio / autorización:

```json
{
  "message": "Credenciales inválidas o usuario inactivo",
  "error": "Unauthorized",
  "statusCode": 401
}
```

### 1.4 Enums Globales del Sistema
Valores exactos que el Frontend debe enviar y renderizar:

#### `Role` (Roles de Personal)
| Valor | Descripción |
| :--- | :--- |
| `ADMIN` | Administrador total del sistema (gestión de personal, bitácora, configuración). |
| `ENCARGADO_ALMACEN` | Encargado de almacén (gestión de categorías, catálogo maestro, ingresos unificados a Almacén Central, validación y consulta de series, bajas y aprobación de usados). |
| `VENDEDOR` | Operador del punto de venta (POS, ventas, transferencias). |
| `TECNICO` | Operador de taller y servicio técnico. |

#### `LocationType` (Tipos de Ubicación)
| Valor | Descripción |
| :--- | :--- |
| `ALMACEN_CENTRAL` | Depósito físico central de mercadería. |
| `PUESTO` | Tienda física o punto de venta en galería/mercadillo. |

#### `ItemStatus` (Estados de Hardware Serializado)
| Valor | Descripción |
| :--- | :--- |
| `EN_STOCK` | Disponible para venta, acoplamiento o distribución directa. |
| `VENDIDO` | Vendido a cliente final en el POS. |
| `SEGUNDA_MANO_PENDIENTE` | Extraído tras upgrade, pendiente de revisión/aprobación por Admin. |
| `EN_GARANTIA` | Retirado por falla o enviado a garantía técnica. |
| `DE_BAJA` | Decomisionado / dado de baja lógica por error de ingreso o daño irreparable. |

#### `TransferType` (Tipos de Traslado / Movimiento Logístico)
| Valor | Descripción |
| :--- | :--- |
| `DIRECTO` | Distribución directa inmediata entre Almacén Central y un Puesto de Venta (estado `COMPLETED`). |

#### `TransferStatus` (Estados del Ciclo de Vida de Transferencias)
| Valor | Descripción |
| :--- | :--- |
| `COMPLETED` | Guía de distribución completada y ejecutada atómicamente. Existencias acreditadas de inmediato al destino. |

---

## 2. Endpoints por Módulo (Fase 0)

---

### Módulo: Autenticación (`Auth`)

#### 1. Iniciar Sesión (Login)
Autentica un usuario activo mediante correo y contraseña, emitiendo un token de acceso JWT y registrando el evento de auditoría `LOGIN` con la IP del cliente.

- **Método y Ruta:** `POST /auth/login`
- **Roles Permitidos:** `Público` (no requiere token)
- **Parámetros de Ruta:** Ninguno
- **Query Params:** Ninguno
- **Body de Entrada (`application/json`):**
  | Atributo | Tipo | Requerido | Reglas de Validación | Descripción |
  | :--- | :--- | :--- | :--- | :--- |
  | `email` | `string` | **Sí** | Formato de correo válido (`@IsEmail`) | Correo del usuario registrado |
  | `password` | `string` | **Sí** | Mínimo 6 caracteres (`@MinLength(6)`) | Contraseña en texto plano |

  *Ejemplo de Request:*
  ```json
  {
    "email": "admin@mundoportatil.pe",
    "password": "Admin123!"
  }
  ```

- **Respuesta Exitosa:** `200 OK`
  ```json
  {
    "access_token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
    "user": {
      "id": "59673086-e125-4a1c-b549-f243e19e42d4",
      "email": "admin@mundoportatil.pe",
      "name": "Administrador Principal",
      "role": "ADMIN",
      "locationId": null,
      "locationName": null
    }
  }
  ```

- **Códigos de Error:**
  - `400 Bad Request`: Payload incompleto o email no válido.
  - `401 Unauthorized`: Contraseña incorrecta, email inexistente o usuario inactivo (`active: false`).

---

#### 2. Consultar Perfil en Sesión (GET /auth/me y GET /auth/profile)
Recupera los datos del usuario autenticado a partir del token JWT enviado en el header, incluyendo su puesto físico asignado.

- **Método y Ruta:** `GET /auth/me` *(recomendado)* o `GET /auth/profile` *(alias)*
- **Roles Permitidos:** `ADMIN`, `ENCARGADO_ALMACEN`, `VENDEDOR`, `TECNICO`
- **Parámetros de Ruta:** Ninguno
- **Query Params:** Ninguno
- **Body de Entrada:** Ninguno

- **Respuesta Exitosa:** `200 OK`
  ```json
  {
    "id": "e7b2c9d0-1234-4a5b-8c9d-0123456789ab",
    "email": "carlos.vendedor@mundoportatil.pe",
    "name": "Carlos Mendoza",
    "role": "VENDEDOR",
    "active": true,
    "locationId": "9547ad29-dfdf-493b-a362-56e43835f9b3",
    "locationName": "Puesto 102 - Mercadillo Bolognesi"
  }
  ```

- **Códigos de Error:**
  - `401 Unauthorized`: Token ausente, expirado o adulterado.
  - `404 Not Found`: El usuario ya no existe en la base de datos.

---

### Módulo: Personal y Usuarios (`Users`)

> **Control de Acceso:** Los endpoints de creación y edición de usuarios (`POST /users`, `PATCH /users/:id`) requieren rol `ADMIN`. La consulta general de personal (`GET /users`) está habilitada para `ADMIN` y `ENCARGADO_ALMACEN` (para asignación de vendedores en el POS; jamás expone contraseñas). El endpoint de actualización de perfil propio (`PATCH /users/me`) está habilitado para todos los colaboradores autenticados (`ADMIN`, `ENCARGADO_ALMACEN`, `VENDEDOR`, `TECNICO`).
> 
> **Reglas de Asignación de Ubicación por Rol:**
> - `ADMIN`: `locationId = null` (no opera ningún puesto en particular).
> - `ENCARGADO_ALMACEN`: Si se omite, se vincula automáticamente al `ALMACEN_CENTRAL` activo; si se envía, debe existir y estar activo.
> - `VENDEDOR` y `TECNICO`: `locationId` es **estrictamente obligatorio**. Debe pertenecer a una ubicación activa de tipo `PUESTO` (`400 Bad Request` si falta o si se intenta asignar a un Almacén Central).

#### 3. Crear Usuario
Crea un nuevo usuario en el sistema, valida su asignación de puesto físico, encripta su contraseña de forma segura y registra `CREATE_USER` en la bitácora inalterable.

- **Método y Ruta:** `POST /users`
- **Roles Permitidos:** `ADMIN`
- **Parámetros de Ruta:** Ninguno
- **Query Params:** Ninguno
- **Body de Entrada (`application/json`):**
  | Atributo | Tipo | Requerido | Reglas de Validación | Descripción |
  | :--- | :--- | :--- | :--- | :--- |
  | `email` | `string` | **Sí** | Formato de correo válido | Correo único corporativo |
  | `name` | `string` | **Sí** | Texto no vacío | Nombre completo del colaborador |
  | `password` | `string` | **Sí** | Mínimo 6 caracteres | Contraseña inicial de acceso |
  | `role` | `string` (Enum) | No | `ADMIN`, `ENCARGADO_ALMACEN`, `VENDEDOR`, `TECNICO` (default: `VENDEDOR`) | Rol operativo asignado |
  | `locationId` | `string` (UUID) | Condicional | Obligatorio para `VENDEDOR` y `TECNICO`. Debe ser tipo `PUESTO` activo. | Puesto físico asignado |

  *Ejemplo de Request (Vendedor):*
  ```json
  {
    "email": "carlos.vendedor@mundoportatil.pe",
    "name": "Carlos Mendoza",
    "password": "Password123!",
    "role": "VENDEDOR",
    "locationId": "9547ad29-dfdf-493b-a362-56e43835f9b3"
  }
  ```

- **Respuesta Exitosa:** `201 Created`
  *(Nótese que la contraseña jamás es retornada)*
  ```json
  {
    "id": "e7b2c9d0-1234-4a5b-8c9d-0123456789ab",
    "email": "carlos.vendedor@mundoportatil.pe",
    "name": "Carlos Mendoza",
    "role": "VENDEDOR",
    "active": true,
    "locationId": "9547ad29-dfdf-493b-a362-56e43835f9b3",
    "locationName": "Puesto 102 - Mercadillo Bolognesi",
    "createdAt": "2026-11-14T20:30:00.000Z",
    "updatedAt": "2026-11-14T20:30:00.000Z"
  }
  ```

- **Códigos de Error:**
  - `400 Bad Request`: Atributos faltantes, formato inválido, o puesto no válido según rol.
  - `401 Unauthorized`: Token ausente o inválido.
  - `403 Forbidden`: Usuario autenticado no posee rol `ADMIN`.
  - `409 Conflict`: El correo electrónico ya se encuentra registrado.

---

#### 4. Listar Usuarios
Obtiene la lista de todos los usuarios registrados, con sus puestos asignados, ordenados por fecha de creación descendente (`createdAt: desc`).

- **Método y Ruta:** `GET /users`
- **Roles Permitidos:** `ADMIN`, `ENCARGADO_ALMACEN`
- **Parámetros de Ruta:** Ninguno
- **Query Params:** Ninguno
- **Body de Entrada:** Ninguno

- **Respuesta Exitosa:** `200 OK`
  ```json
  [
    {
      "id": "e7b2c9d0-1234-4a5b-8c9d-0123456789ab",
      "email": "carlos.vendedor@mundoportatil.pe",
      "name": "Carlos Mendoza",
      "role": "VENDEDOR",
      "active": true,
      "locationId": "9547ad29-dfdf-493b-a362-56e43835f9b3",
      "locationName": "Puesto 102 - Mercadillo Bolognesi",
      "createdAt": "2026-11-14T20:30:00.000Z",
      "updatedAt": "2026-11-14T20:30:00.000Z"
    },
    {
      "id": "59673086-e125-4a1c-b549-f243e19e42d4",
      "email": "admin@mundoportatil.pe",
      "name": "Administrador Principal",
      "role": "ADMIN",
      "active": true,
      "locationId": null,
      "locationName": null,
      "createdAt": "2026-11-14T20:00:00.000Z",
      "updatedAt": "2026-11-14T20:00:00.000Z"
    }
  ]
  ```

- **Códigos de Error:**
  - `401 Unauthorized`: Token inválido o ausente.
  - `403 Forbidden`: No autorizado (requiere `ADMIN`).

---

#### 5. Actualizar Usuario (Modificación / Reasignación / Soft Delete)
Permite modificar los datos de un usuario, reasignar su puesto físico (`locationId`), re-establecer contraseña o deshabilitarlo (`active: false`).

- **Método y Ruta:** `PATCH /users/:id`
- **Roles Permitidos:** `ADMIN`
- **Body de Entrada (`application/json`):**
  | Atributo | Tipo | Requerido | Descripción |
  | :--- | :--- | :--- | :--- |
  | `name` | `string` | No | Nombre completo |
  | `role` | `string` | No | `ADMIN`, `ENCARGADO_ALMACEN`, `VENDEDOR`, `TECNICO` |
  | `locationId` | `string` (UUID) | No | Puesto físico asignado (o `null` para Admin) |
  | `active` | `boolean` | No | Activar o desactivar usuario |
  | `password` | `string` | No | Nueva clave |
- **Parámetros de Ruta:**
  | Parámetro | Tipo | Requerido | Validación | Descripción |
  | :--- | :--- | :--- | :--- | :--- |
  | `id` | `string` | **Sí** | UUIDv4 obligatorio (`ParseUUIDPipe`) | ID único del usuario |
- **Query Params:** Ninguno
- **Body de Entrada (`application/json`):**
  *(Todos los campos son opcionales; solo se envían los que se desean modificar)*
  | Atributo | Tipo | Requerido | Reglas de Validación | Descripción |
  | :--- | :--- | :--- | :--- | :--- |
  | `name` | `string` | No | Texto | Nuevo nombre del usuario |
  | `role` | `string` (Enum) | No | `ADMIN`, `VENDEDOR`, `TECNICO` | Nuevo rol asignado |
  | `active` | `boolean` | No | `true` o `false` | `false` para desactivar acceso |
  | `password` | `string` | No | Mínimo 6 caracteres | Nueva contraseña (será re-hasheada) |

  *Ejemplo de Request (Desactivar usuario y ascender de rol):*
  ```json
  {
    "role": "TECNICO",
    "active": false
  }
  ```

- **Respuesta Exitosa:** `200 OK`
  ```json
  {
    "id": "e7b2c9d0-1234-4a5b-8c9d-0123456789ab",
    "email": "carlos.vendedor@mundoportatil.pe",
    "name": "Carlos Mendoza",
    "role": "TECNICO",
    "active": false,
    "createdAt": "2026-11-14T20:30:00.000Z",
    "updatedAt": "2026-11-14T20:45:00.000Z"
  }
  ```

- **Códigos de Error:**
  - `400 Bad Request`: Formato de UUID incorrecto en `:id` o tipo de dato inválido en el body.
  - `401 Unauthorized`: Token no proporcionado.
  - `403 Forbidden`: Acceso denegado (requiere `ADMIN`).
  - `404 Not Found`: No existe usuario con el `:id` especificado.

---

#### 6. Actualizar Perfil Propio (Nombres, Correo y Contraseña)
Permite a cualquier usuario autenticado (incluyendo roles que no son administradores: `VENDEDOR`, `TECNICO`, y también `ADMIN`) actualizar sus datos personales: correo electrónico, nombres y/o contraseña. El usuario se identifica automáticamente mediante su token JWT de sesión. Si se actualiza el correo, el sistema valida que no esté en uso por otra cuenta; si se actualiza la contraseña, se cifra con bcrypt. Emite el evento `UPDATE_PROFILE` en la bitácora inalterable.

- **Método y Ruta:** `PATCH /users/me`
- **Roles Permitidos:** `ADMIN`, `ENCARGADO_ALMACEN`, `VENDEDOR`, `TECNICO` (todos los usuarios autenticados)
- **Parámetros de Ruta:** Ninguno (el usuario se identifica por su Bearer token)
- **Query Params:** Ninguno
- **Body de Entrada (`application/json`):**
  *(Todos los campos son opcionales; solo se envían los que se desean modificar)*
  | Atributo | Tipo | Requerido | Reglas de Validación | Descripción |
  | :--- | :--- | :--- | :--- | :--- |
  | `email` | `string` | No | Formato de correo válido (`@IsEmail`) | Nuevo correo electrónico corporativo/personal |
  | `name` | `string` | No | Texto no vacío (`@IsString`) | Nombres y apellidos actualizados |
  | `password` | `string` | No | Mínimo 6 caracteres (`@MinLength(6)`) | Nueva contraseña de acceso (será cifrada) |

  *Ejemplo de Request:*
  ```json
  {
    "email": "carlos.mendoza.nuevo@mundoportatil.pe",
    "name": "Carlos Mendoza Ramos",
    "password": "NuevaPasswordSegura123!"
  }
  ```

- **Respuesta Exitosa:** `200 OK`
  *(La contraseña nunca es expuesta en la respuesta)*
  ```json
  {
    "id": "e7b2c9d0-1234-4a5b-8c9d-0123456789ab",
    "email": "carlos.mendoza.nuevo@mundoportatil.pe",
    "name": "Carlos Mendoza Ramos",
    "role": "VENDEDOR",
    "active": true,
    "createdAt": "2026-11-14T20:30:00.000Z",
    "updatedAt": "2026-11-18T23:50:00.000Z"
  }
  ```

- **Códigos de Error:**
  - `400 Bad Request`: Formato de correo inválido o contraseña con menos de 6 caracteres.
  - `401 Unauthorized`: Token ausente, vencido o inválido.
  - `404 Not Found`: Usuario no encontrado en la base de datos.
  - `409 Conflict`: El nuevo correo electrónico ya está registrado por otro usuario.

---

### Módulo: Ubicaciones Físicas (`Locations`)

#### 7. Crear Ubicación
Crea un almacén central o puesto de venta y registra `CREATE_LOCATION` en bitácora.

- **Método y Ruta:** `POST /locations`
- **Roles Permitidos:** `ADMIN`
- **Parámetros de Ruta:** Ninguno
- **Query Params:** Ninguno
- **Body de Entrada (`application/json`):**
  | Atributo | Tipo | Requerido | Reglas de Validación | Descripción |
  | :--- | :--- | :--- | :--- | :--- |
  | `name` | `string` | **Sí** | Texto no vacío | Nombre descriptivo del almacén o puesto |
  | `type` | `string` (Enum) | No | `ALMACEN_CENTRAL`, `PUESTO` (default: `PUESTO`) | Tipo de locación física |

  *Ejemplo de Request:*
  ```json
  {
    "name": "Puesto 105 - Galería Tacna Centro",
    "type": "PUESTO"
  }
  ```

- **Respuesta Exitosa:** `201 Created`
  ```json
  {
    "id": "18cf3994-3a21-4f12-9c1a-28952a1290bb",
    "name": "Puesto 105 - Galería Tacna Centro",
    "type": "PUESTO",
    "active": true,
    "createdAt": "2026-11-14T20:50:00.000Z"
  }
  ```

- **Códigos de Error:**
  - `400 Bad Request`: Nombre vacío o tipo de ubicación no válido.
  - `401 Unauthorized`: Token ausente o vencido.
  - `403 Forbidden`: Solo accesible por administradores.

---

#### 8. Listar Ubicaciones
Retorna todas las ubicaciones registradas, con soporte para filtrar únicamente ubicaciones operativas/activas.

- **Método y Ruta:** `GET /locations`
- **Roles Permitidos:** `ADMIN`, `ENCARGADO_ALMACEN`, `VENDEDOR`, `TECNICO`
- **Parámetros de Ruta:** Ninguno
- **Query Params:**
  | Parámetro | Tipo | Requerido | Descripción |
  | :--- | :--- | :--- | :--- |
  | `active` | `boolean` | No | Si se envía `?active=true`, retorna solo activas. Si se omite, retorna todas. |

  *Ejemplo de Petición:*
  `GET /locations?active=true`

- **Respuesta Exitosa:** `200 OK`
  ```json
  [
    {
      "id": "ed85bb8e-25e9-42d5-af3d-4b3f5d42e0b7",
      "name": "Almacén Central",
      "type": "ALMACEN_CENTRAL",
      "active": true,
      "createdAt": "2026-11-14T20:00:00.000Z"
    },
    {
      "id": "44b6b4ff-0f4d-48ee-b119-8ae66e48e32e",
      "name": "Puesto 102 - Mercadillo Bolognesi",
      "type": "PUESTO",
      "active": true,
      "createdAt": "2026-11-14T20:00:00.000Z"
    }
  ]
  ```

- **Códigos de Error:**
  - `400 Bad Request`: Si el query parameter `active` no es un booleano convertible.
  - `401 Unauthorized`: Token no válido o ausente.

---

#### 9. Actualizar Ubicación (Modificación / Soft Delete)
Permite renombrar una ubicación o desactivarla lógicamente mediante `active: false`.

- **Método y Ruta:** `PATCH /locations/:id`
- **Roles Permitidos:** `ADMIN`
- **Parámetros de Ruta:**
  | Parámetro | Tipo | Requerido | Validación | Descripción |
  | :--- | :--- | :--- | :--- | :--- |
  | `id` | `string` | **Sí** | UUIDv4 obligatorio (`ParseUUIDPipe`) | ID único de la ubicación |
- **Query Params:** Ninguno
- **Body de Entrada (`application/json`):**
  | Atributo | Tipo | Requerido | Reglas de Validación | Descripción |
  | :--- | :--- | :--- | :--- | :--- |
  | `name` | `string` | No | Texto | Nuevo nombre de la ubicación |
  | `active` | `boolean` | No | `true` o `false` | Desactivar / reactivar ubicación |

  *Ejemplo de Request (Soft Delete):*
  ```json
  {
    "active": false
  }
  ```

- **Respuesta Exitosa:** `200 OK`
  ```json
  {
    "id": "44b6b4ff-0f4d-48ee-b119-8ae66e48e32e",
    "name": "Puesto 102 - Mercadillo Bolognesi",
    "type": "PUESTO",
    "active": false,
    "createdAt": "2026-11-14T20:00:00.000Z"
  }
  ```

- **Códigos de Error:**
  - `400 Bad Request`: Formato de UUID incorrecto.
  - `401 Unauthorized`: Token no proporcionado.
  - `403 Forbidden`: Requiere rol `ADMIN`.
  - `404 Not Found`: Ubicación no encontrada.

---

### Módulo: Bitácora Inalterable (`Audit Logs` - M6)

#### 10. Consultar Registros de Auditoría
Consulta paginada y filtrable de todos los eventos del sistema (login, creaciones, modificaciones), ordenados por fecha descendente.

- **Método y Ruta:** `GET /audit-logs`
- **Roles Permitidos:** `ADMIN`
- **Parámetros de Ruta:** Ninguno
- **Query Params:**
  | Parámetro | Tipo | Requerido | Default | Descripción |
  | :--- | :--- | :--- | :--- | :--- |
  | `module` | `string` | No | — | Filtrar por módulo (`auth`, `users`, `locations`, etc.) |
  | `userId` | `string` (UUIDv4) | No | — | Filtrar por el ID del usuario autor |
  | `excludeAction` | `string` | No | — | Excluir una acción específica (e.g. `LOGIN`). Cuando se active «Incluir inicios de sesión» en el frontend, se omite este parámetro |
  | `startDate` | `string` (ISO 8601) | No | — | Fecha y hora inicial de consulta (e.g. `2026-11-01T00:00:00.000Z` o `2026-11-01`) |
  | `endDate` | `string` (ISO 8601) | No | — | Fecha y hora final de consulta (e.g. `2026-11-30T23:59:59.999Z` o `2026-11-30`) |
  | `page` | `integer` | No | `1` | Número de página (mínimo 1) |
  | `limit` | `integer` | No | `20` | Cantidad de registros por página (máx. 100) |

  *Ejemplos de Petición:*
  - `GET /audit-logs?module=users&page=1&limit=10`
  - `GET /audit-logs?excludeAction=LOGIN&startDate=2026-11-01T00:00:00.000Z&endDate=2026-11-30T23:59:59.999Z`

- **Respuesta Exitosa:** `200 OK`
  ```json
  {
    "items": [
      {
        "id": "78a9c0d1-b2c3-4d5e-8f90-123456789abc",
        "userId": "59673086-e125-4a1c-b549-f243e19e42d4",
        "action": "CREATE_USER",
        "module": "users",
        "payload": {
          "id": "e7b2c9d0-1234-4a5b-8c9d-0123456789ab",
          "email": "carlos.vendedor@mundoportatil.pe",
          "name": "Carlos Mendoza",
          "role": "VENDEDOR",
          "active": true
        },
        "ipAddress": "127.0.0.1",
        "createdAt": "2026-11-14T20:30:00.000Z"
      },
      {
        "id": "67f8b9a0-c1d2-3e4f-7a89-0123456789de",
        "userId": "59673086-e125-4a1c-b549-f243e19e42d4",
        "action": "LOGIN",
        "module": "auth",
        "payload": {
          "email": "admin@mundoportatil.pe",
          "role": "ADMIN"
        },
        "ipAddress": "190.235.12.44",
        "createdAt": "2026-11-14T20:25:00.000Z"
      }
    ],
    "total": 2,
    "page": 1,
    "limit": 10
  }
  ```

- **Códigos de Error:**
  - `400 Bad Request`: Si `userId` no es un UUID válido o `page`/`limit` no son enteros positivos.
  - `401 Unauthorized`: Token no válido o ausente.
  - `403 Forbidden`: Solo accesible para `ADMIN`.

---

## 3. Endpoints por Módulo (Fase 1: Inventario y Fase 1.5: Multi-Empresa)

---

### Módulo: Empresas Remitentes / Facturadoras (`Companies` - Fase 1.5)

Permite registrar y gestionar las distintas empresas o razones sociales que son propietarias del stock, emiten guías de remisión y facturan los productos (ej. Mundo Portátil S.A.C., Importadora Tacna Tech S.A.C., etc.).

#### 1. Crear Empresa
- **Ruta:** `POST /companies`
- **Roles Permitidos:** `ADMIN`, `ENCARGADO_ALMACEN`
- **Descripción:** Registra una nueva empresa remitente/facturadora con validación de nombre único y RUC único de 11 dígitos numéricos. Emite `CREATE_COMPANY` en la bitácora de auditoría.
- **Cuerpo de la Petición (`application/json`):**
  | Atributo | Tipo | Requerido | Reglas | Descripción |
  | :--- | :--- | :--- | :--- | :--- |
  | `name` | `string` | **Sí** | No vacío | Razón social o nombre comercial |
  | `ruc` | `string` | **Sí** | Exactamente 11 dígitos numéricos (`^\d{11}$`) | RUC oficial ante SUNAT |
  | `address` | `string` | **Sí** | No vacío | Dirección fiscal |
  | `phone` | `string` | No | Opcional (`null`) | Teléfono de contacto para comprobantes |
  | `receiptTerms` | `string` | No | Opcional (`null`) | Términos y condiciones al pie del comprobante |
  | `active` | `boolean` | No | Default: `true` | Estado activo/inactivo |

  *Ejemplo de Request:*
  ```json
  {
    "name": "Mundo Portátil S.A.C.",
    "ruc": "20601234567",
    "address": "Av. Bolognesi 123, Tacna",
    "phone": "952123456",
    "receiptTerms": "Garantía de 12 meses por fallas de fábrica.",
    "active": true
  }
  ```

- **Respuesta Exitosa (`201 Created`):**
  ```json
  {
    "id": "10bd5ae0-ad2f-449a-93e3-69bd3f012724",
    "name": "Mundo Portátil S.A.C.",
    "ruc": "20601234567",
    "address": "Av. Bolognesi 123, Tacna",
    "phone": "952123456",
    "receiptTerms": "Garantía de 12 meses por fallas de fábrica.",
    "active": true,
    "createdAt": "2026-11-25T10:00:00.000Z",
    "updatedAt": "2026-11-25T10:00:00.000Z"
  }
  ```

- **Códigos de Error:**
  - `400 Bad Request`: RUC no contiene 11 dígitos numéricos o campos obligatorios vacíos.
  - `401 Unauthorized`: Token no válido o ausente.
  - `403 Forbidden`: Solo accesible para `ADMIN` y `ENCARGADO_ALMACEN`.
  - `409 Conflict`: Ya existe una empresa registrada con ese nombre o RUC.

---

#### 2. Listar Empresas
- **Ruta:** `GET /companies`
- **Roles Permitidos:** `ADMIN`, `ENCARGADO_ALMACEN`, `VENDEDOR`, `TECNICO`
- **Descripción:** Obtiene la lista completa de empresas remitentes/facturadoras. Permite filtrar por estado activo y realizar búsquedas por coincidencia en nombre o RUC.
- **Query Params:**
  | Parámetro | Tipo | Requerido | Descripción |
  | :--- | :--- | :--- | :--- |
  | `active` | `boolean` | No | Filtrar por estado activo (`true`/`false`) |
  | `search` | `string` | No | Búsqueda por texto en nombre o RUC |

- **Respuesta Exitosa (`200 OK`):**
  ```json
  [
    {
      "id": "10bd5ae0-ad2f-449a-93e3-69bd3f012724",
      "name": "Mundo Portátil S.A.C.",
      "ruc": "20601234567",
      "address": "Av. Bolognesi 123, Tacna",
      "phone": "952123456",
      "receiptTerms": "Garantía de 12 meses por fallas de fábrica.",
      "active": true,
      "createdAt": "2026-11-25T10:00:00.000Z",
      "updatedAt": "2026-11-25T10:00:00.000Z"
    }
  ]
  ```

---

#### 3. Actualizar Empresa (Modificación / Soft Delete)
- **Ruta:** `PATCH /companies/:id`
- **Roles Permitidos:** `ADMIN`, `ENCARGADO_ALMACEN`
- **Parámetros de Ruta:**
  - `id`: UUID de la empresa a actualizar.
- **Cuerpo de la Petición (`application/json`):**
  ```json
  {
    "name": "Mundo Portátil S.A.C. - Sede Central",
    "address": "Av. Bolognesi 125, Tacna",
    "phone": "952123456",
    "receiptTerms": "Garantía de 12 meses por fallas de fábrica.",
    "active": true
  }
  ```
- **Respuesta Exitosa (`200 OK`):**
  ```json
  {
    "id": "10bd5ae0-ad2f-449a-93e3-69bd3f012724",
    "name": "Mundo Portátil S.A.C. - Sede Central",
    "ruc": "20601234567",
    "address": "Av. Bolognesi 125, Tacna",
    "phone": "952123456",
    "receiptTerms": "Garantía de 12 meses por fallas de fábrica.",
    "active": true,
    "createdAt": "2026-11-25T10:00:00.000Z",
    "updatedAt": "2026-11-25T10:30:00.000Z"
  }
  ```
- **Códigos de Error:**
  - `400 Bad Request`: Formato de RUC inválido si se envía.
  - `404 Not Found`: Si la empresa no existe.
  - `409 Conflict`: Si el nuevo nombre o RUC colisiona con otra empresa registrada.

---

### Módulo: Categorías Dinámicas (`Categories`)

#### 1. Crear Categoría
- **Ruta:** `POST /categories`
- **Roles Permitidos:** `ADMIN`, `ENCARGADO_ALMACEN`
- **Descripción:** Registra una nueva categoría de productos (Laptops, RAM, SSD, etc.) con validación de nombre único case-insensitive. Emite `CREATE_CATEGORY` en bitácora.
- **Cuerpo de la Petición (`application/json`):**
  ```json
  {
    "name": "LAPTOP",
    "description": "Equipos portátiles para trabajo y gaming",
    "active": true
  }
  ```
- **Respuesta Exitosa (`201 Created`):**
  ```json
  {
    "id": "77e45678-e89b-12d3-a456-426614174000",
    "name": "LAPTOP",
    "description": "Equipos portátiles para trabajo y gaming",
    "active": true,
    "createdAt": "2026-11-14T21:00:00.000Z"
  }
  ```
- **Códigos de Error:**
  - `400 Bad Request`: Nombre vacío o tipos incorrectos.
  - `409 Conflict`: Ya existe una categoría con ese nombre.

#### 2. Listar Categorías con Conteo de Productos
- **Ruta:** `GET /categories`
- **Roles Permitidos:** `ADMIN`, `ENCARGADO_ALMACEN`, `VENDEDOR`, `TECNICO`
- **Parámetros de Consulta (Query Params):**
  - `active` *(opcional, boolean)*: Filtrar por `true` o `false`.
- **Respuesta Exitosa (`200 OK`):**
  ```json
  [
    {
      "id": "77e45678-e89b-12d3-a456-426614174000",
      "name": "LAPTOP",
      "description": "Equipos portátiles para trabajo y gaming",
      "active": true,
      "productsCount": 14,
      "createdAt": "2026-11-14T21:00:00.000Z"
    },
    {
      "id": "88e45678-e89b-12d3-a456-426614174001",
      "name": "RAM",
      "description": "Memorias RAM DDR4 y DDR5",
      "active": true,
      "productsCount": 8,
      "createdAt": "2026-11-14T21:05:00.000Z"
    }
  ]
  ```

#### 3. Actualizar Categoría o Estado Activo (Soft Delete)
- **Ruta:** `PATCH /categories/:id`
- **Roles Permitidos:** `ADMIN`, `ENCARGADO_ALMACEN`
- **Parámetros de Ruta:** `:id` (UUIDv4)
- **Cuerpo de la Petición (`application/json`):**
  ```json
  {
    "name": "LAPTOP GAMING",
    "description": "Portátiles gaming y estaciones de trabajo",
    "active": true
  }
  ```
- **Respuesta Exitosa (`200 OK`):**
  ```json
  {
    "id": "77e45678-e89b-12d3-a456-426614174000",
    "name": "LAPTOP GAMING",
    "description": "Portátiles gaming y estaciones de trabajo",
    "active": true,
    "createdAt": "2026-11-14T21:00:00.000Z"
  }
  ```
- **Códigos de Error:**
  - `404 Not Found`: Si la categoría no existe.
  - `409 Conflict`: Si el nuevo nombre colisiona con otra categoría activa.

---

### Módulo: Catálogo Maestro de Productos (`Catalog`)

#### 1. Registrar Producto Maestro
- **Ruta:** `POST /catalog`
- **Roles Permitidos:** `ADMIN`, `ENCARGADO_ALMACEN`
- **Descripción:** Ficha técnica maestra de producto. La identidad del producto se define por `brand`, `model` y especificaciones técnicas (el campo `name` y `basePrice` han sido eliminados; el precio de compra se registra por lote/unidad en el ingreso o edición de stock). Si el `sku` se omite, el sistema auto-genera un identificador único con prefijo `MP-CAT-XXXXXX`. Valida que `categoryId` exista y esté activa, y que el `sku` sea único. Emite `CREATE_CATALOG_ITEM` en bitácora.
- **Cuerpo de la Petición (`application/json`):**
  ```json
  {
    "sku": "NB-ACER-A515-56-001",
    "brand": "Acer",
    "model": "A515-56",
    "categoryId": "77e45678-e89b-12d3-a456-426614174000",
    "processor": "Intel Core i5-1135G7",
    "ramCapacity": "16GB DDR4",
    "storageCapacity": "512GB NVMe SSD",
    "gpu": "Intel Iris Xe",
    "screenSize": "15.6\" FHD IPS",
    "isSerialized": true,
    "minStockThreshold": 2,
    "isSecondHand": false,
    "active": true
  }
  ```
- **Respuesta Exitosa (`201 Created`):**
  ```json
  {
    "id": "99e45678-e89b-12d3-a456-426614174002",
    "sku": "NB-ACER-A515-56-001",
    "brand": "Acer",
    "model": "A515-56",
    "categoryId": "77e45678-e89b-12d3-a456-426614174000",
    "processor": "Intel Core i5-1135G7",
    "ramCapacity": "16GB DDR4",
    "storageCapacity": "512GB NVMe SSD",
    "gpu": "Intel Iris Xe",
    "screenSize": "15.6\" FHD IPS",
    "isSerialized": true,
    "minStockThreshold": 2,
    "isSecondHand": false,
    "active": true,
    "createdAt": "2026-11-14T21:10:00.000Z"
  }
  ```
- **Códigos de Error:**
  - `400 Bad Request`: Categoría inexistente o inactiva.
  - `409 Conflict`: SKU duplicado.

#### 2. Listar Catálogo con Filtros y Paginación
- **Ruta:** `GET /catalog`
- **Roles Permitidos:** `ADMIN`, `ENCARGADO_ALMACEN`, `VENDEDOR`, `TECNICO`
- **Ordenamiento:** Cuando se omite `?active=`, ordena primero los productos activos (`active: true`) arriba y los inactivos (`active: false`) al final (`createdAt: desc` dentro de cada grupo), conservando el cálculo real de `totalStock`, `centralStock` y `puestosStock` en ambos casos. Si se envía `?active=true` o `?active=false`, filtra estrictamente por ese estado.
- **Parámetros de Consulta (Query Params):**
  - `categoryId` *(opcional, UUID)*
  - `locationId` *(opcional, UUID)*: Filtra el cálculo de `totalStock` a una ubicación específica (`centralStock` y `puestosStock` conservan el desglose global activo).
  - `active` *(opcional, boolean)*
  - `search` *(opcional, string)*: Coincidencia en SKU, marca, modelo o procesador.
  - `page` *(opcional, default: 1)*
  - `limit` *(opcional, default: 50)*
- **Respuesta Exitosa (`200 OK`):**
  ```json
  {
    "items": [
      {
        "id": "99e45678-e89b-12d3-a456-426614174002",
        "sku": "NB-ACER-A515-56-001",
        "brand": "Acer",
        "model": "A515-56",
        "categoryId": "77e45678-e89b-12d3-a456-426614174000",
        "categoryName": "LAPTOP",
        "processor": "Intel Core i5-1135G7",
        "ramCapacity": "16GB DDR4",
        "storageCapacity": "512GB NVMe SSD",
        "gpu": "Intel Iris Xe",
        "screenSize": "15.6\" FHD IPS",
        "isSerialized": true,
        "minStockThreshold": 2,
        "isSecondHand": false,
        "active": true,
        "createdAt": "2026-11-14T21:10:00.000Z",
        "totalStock": 7,
        "centralStock": 5,
        "puestosStock": 2
      }
    ],
    "total": 1,
    "page": 1,
    "limit": 50
  }
  ```

#### 3. Detalle de Producto Maestro con Desglose de Stock por Ubicación y Empresa
- **Ruta:** `GET /catalog/:id`
- **Roles Permitidos:** `ADMIN`, `ENCARGADO_ALMACEN`, `VENDEDOR`, `TECNICO`
- **Descripción:** Retorna la ficha técnica y calcula en tiempo real las existencias disponibles consolidadas exclusivamente desde `QuantityStock` desglosadas por `Almacén Central` y cada `Puesto`, incluyendo el desglose discriminado por empresa propietaria (`companyBreakdown`).
- **Respuesta Exitosa (`200 OK`):**
  ```json
  {
    "item": {
      "id": "99e45678-e89b-12d3-a456-426614174002",
      "sku": "NB-ACER-A515-56-001",
      "brand": "Acer",
      "model": "A515-56",
      "categoryId": "77e45678-e89b-12d3-a456-426614174000",
      "isSerialized": true,
      "active": true
    },
    "categoryName": "LAPTOP",
    "stockSummary": [
      {
        "locationId": "a1b2c3d4-e5f6-7a8b-9c0d-1e2f3a4b5c6d",
        "locationName": "Almacén Central",
        "locationType": "ALMACEN_CENTRAL",
        "serializedCount": 5,
        "quantityCount": 5,
        "totalAvailable": 5,
        "companyBreakdown": [
          {
            "companyId": "10bd5ae0-ad2f-449a-93e3-69bd3f012724",
            "companyName": "Mundo Portátil S.A.C.",
            "companyRuc": "20601234567",
            "quantity": 5
          }
        ]
      },
      {
        "locationId": "b2c3d4e5-f6a7-8b9c-0d1e-2f3a4b5c6d7e",
        "locationName": "Puesto 102 - Mercadillo Bolognesi",
        "locationType": "PUESTO",
        "serializedCount": 2,
        "quantityCount": 2,
        "totalAvailable": 2,
        "companyBreakdown": [
          {
            "companyId": "10bd5ae0-ad2f-449a-93e3-69bd3f012724",
            "companyName": "Mundo Portátil S.A.C.",
            "companyRuc": "20601234567",
            "quantity": 2
          }
        ]
      }
    ],
    "totalStockOverall": 7
  }
  ```

#### 4. Actualizar Producto Maestro
- **Ruta:** `PATCH /catalog/:id`
- **Roles Permitidos:** `ADMIN`, `ENCARGADO_ALMACEN`
- **Descripción:** Permite editar cualquier atributo de la ficha técnica maestra, incluyendo `sku` (validando unicidad global) y `isSerialized` (bloqueado con `400 Bad Request` si ya existen existencias físicas en inventario).
- **Cuerpo de la Petición (`application/json`):**
  ```json
  {
    "sku": "NB-ACER-A515-56-V2",
    "minStockThreshold": 3,
    "active": true
  }
  ```
- **Respuesta Exitosa (`200 OK`):** Producto actualizado con datos reflejados.
- **Códigos de Error:**
  - `400 Bad Request`: Categoría inexistente/inactiva o intento de cambiar `isSerialized` con existencias físicas activas.
  - `404 Not Found`: Producto de catálogo no encontrado.
  - `409 Conflict`: El nuevo `sku` ya pertenece a otro producto.

---

### Módulo: Inventario Serializado (`HardwareItems`)

#### 1. Validar Números de Serie en Vivo
- **Ruta:** `POST /hardware-items/validate-serials`
- **Roles Permitidos:** `ADMIN`, `ENCARGADO_ALMACEN`
- **Descripción:** Endpoint ultra-rápido para el formulario de ingreso; recibe un lote de números de serie y responde cuáles ya existen en la base de datos para prevenir colisiones antes de enviar el lote.
- **Cuerpo de la Petición (`application/json`):**
  ```json
  {
    "serialNumbers": ["SN-ACER-99881", "SN-NUEVO-001"]
  }
  ```
- **Respuesta Exitosa (`200 OK`):**
  ```json
  {
    "existingSerials": ["SN-ACER-99881"],
    "allValid": false
  }
  ```

#### 2. Impresión Masiva de Etiquetas Térmicas 1D (Por Números de Serie)
- **Ruta:** `POST /hardware-items/barcode-labels/batch`
- **Roles Permitidos:** `ADMIN`, `ENCARGADO_ALMACEN`, `VENDEDOR`, `TECNICO`
- **Cuerpo de la Petición (`application/json`):**
  ```json
  {
    "hardwareItemIds": [
      "11111111-2222-3333-4444-555555555555",
      "22222222-3333-4444-5555-666666666666"
    ]
  }
  ```
- **Respuesta Exitosa (`200 OK`):**
  ```json
  [
    {
      "hardwareItemId": "11111111-2222-3333-4444-555555555555",
      "barcodeValue": "SN-ACER-99881",
      "title": "Acer A515-56",
      "specsSummary": "Intel Core i5-1135G7 | 16GB DDR4 | 512GB NVMe SSD | Intel Iris Xe",
      "locationName": "Almacén Central",
      "purchasePrice": 2400,
      "entryDate": "2026-11-14T21:15:00.000Z",
      "color": "Plata",
      "companyName": "Mundo Portátil S.A.C.",
      "companyRuc": "20601234567"
    }
  ]
  ```

#### 3. Alta Individual de Hardware *(Nota: `POST /hardware-items/approve-used` fue retirado en Fase 1.6)*
- **Ruta:** `POST /hardware-items`
- **Roles Permitidos:** `ADMIN`, `ENCARGADO_ALMACEN`
- **Descripción:** Registra una unidad física individual serializada, asignando obligatoriamente su empresa propietaria (`companyId`), color opcional (`color`), precio único de compra (`purchasePrice`), sincronizando e incrementando en 1 el saldo correspondiente en `QuantityStock`.
- **Cuerpo de la Petición (`application/json`):**
  ```json
  {
    "catalogId": "99e45678-e89b-12d3-a456-426614174002",
    "locationId": "a1b2c3d4-e5f6-7a8b-9c0d-1e2f3a4b5c6d",
    "companyId": "10bd5ae0-ad2f-449a-93e3-69bd3f012724",
    "serialNumber": "SN-OPTIONAL-001",
    "color": "Negro",
    "purchasePrice": 1900.00
  }
  ```

#### 5. Scanner-First: Búsqueda Rápida por Serie o Código de Barras
- **Ruta:** `GET /hardware-items/scan/:code`
- **Roles Permitidos:** `ADMIN`, `ENCARGADO_ALMACEN`, `VENDEDOR`, `TECNICO`
- **Descripción:** Busca por `serialNumber` o código interno Code 128. Retorna el hardware, su catálogo, ubicación actual y datos de la empresa propietaria.
- **Respuesta Exitosa (`200 OK`):**
  ```json
  {
    "id": "11111111-2222-3333-4444-555555555555",
    "serialNumber": "SN-ACER-99881",
    "color": "Plata",
    "companyId": "10bd5ae0-ad2f-449a-93e3-69bd3f012724",
    "companyName": "Mundo Portátil S.A.C.",
    "companyRuc": "20601234567",
    "catalogId": "99e45678-e89b-12d3-a456-426614174002",
    "locationId": "a1b2c3d4-e5f6-7a8b-9c0d-1e2f3a4b5c6d",
    "status": "EN_STOCK",
    "parentChassisId": null
  }
  ```

#### 6. Consultar Series Disponibles para Distribución o Venta
- **Ruta:** `GET /hardware-items/available-serials`
- **Roles Permitidos:** `ADMIN`, `ENCARGADO_ALMACEN`, `VENDEDOR`, `TECNICO`
- **Descripción:** Lista los números de serie en stock (`status: EN_STOCK`) asociados a un producto del catálogo para despachar o vender. Si `locationId` se omite, resuelve por defecto el `Almacén Central`. Permite filtrar opcionalmente por empresa propietaria (`companyId`). Declarado antes de `GET /hardware-items/:id` para evitar colisiones con UUID.
- **Query Params:**
  - `catalogId` *(requerido, UUID)*: Identificador del catálogo.
  - `locationId` *(opcional, UUID)*: Identificador de la ubicación.
  - `companyId` *(opcional, UUID)*: Filtrar por empresa propietaria del hardware.
- **Respuesta Exitosa (`200 OK`):**
  ```json
  [
    {
      "id": "11111111-2222-3333-4444-555555555555",
      "serialNumber": "SN-ACER-99881",
      "color": "Negro",
      "companyId": "10bd5ae0-ad2f-449a-93e3-69bd3f012724",
      "companyName": "Mundo Portátil S.A.C.",
      "companyRuc": "20601234567",
      "catalogId": "99e45678-e89b-12d3-a456-426614174002",
      "locationId": "a1b2c3d4-e5f6-7a8b-9c0d-1e2f3a4b5c6d",
      "purchasePrice": 2400.00,
      "createdAt": "2026-11-14T21:15:00.000Z"
    },
    {
      "id": "33333333-4444-5555-6666-777777777777",
      "serialNumber": "SN-ACER-99882",
      "color": "Azul",
      "companyId": "10bd5ae0-ad2f-449a-93e3-69bd3f012724",
      "companyName": "Mundo Portátil S.A.C.",
      "companyRuc": "20601234567",
      "catalogId": "99e45678-e89b-12d3-a456-426614174002",
      "locationId": "a1b2c3d4-e5f6-7a8b-9c0d-1e2f3a4b5c6d",
      "purchasePrice": 2400.00,
      "createdAt": "2026-11-14T21:15:00.000Z"
    }
  ]
  ```

#### 7. Listar Hardware Serializado con Filtros
- **Ruta:** `GET /hardware-items`
- **Roles Permitidos:** `ADMIN`, `ENCARGADO_ALMACEN`, `VENDEDOR`, `TECNICO`
- **Parámetros de Consulta (Query Params):**
  - `locationId` *(opcional, UUID)*
  - `companyId` *(opcional, UUID)*: Filtrar por empresa propietaria del equipo.
  - `categoryId` *(opcional, UUID)*
  - `catalogItemId` *(opcional, UUID)*
  - `status` *(opcional, Enum: `EN_STOCK`, `VENDIDO`, `SEGUNDA_MANO_PENDIENTE`, `EN_GARANTIA`, `DE_BAJA`)*
  - `condition` *(opcional: `nuevo` o `usado`)*
  - `search` *(opcional, string)*: Búsqueda por N/S, marca, modelo o procesador.
  - `page` *(opcional, default: 1)*
  - `limit` *(opcional, default: 50)*

#### 8. Hoja de Vida de Hardware (M6)
- **Ruta:** `GET /hardware-items/:id/lifecycle`
- **Roles Permitidos:** `ADMIN`, `ENCARGADO_ALMACEN`, `VENDEDOR`, `TECNICO`
- **Descripción:** Línea de tiempo completa de todos los eventos de auditoría y movimientos asociados al ítem.
- **Respuesta Exitosa (`200 OK`):** Historial ordenado descendentemente por fecha con usuario y detalles del evento.

#### 9. Obtener Etiqueta Térmica 1D Individual
- **Ruta:** `GET /hardware-items/:id/barcode-label`
- **Roles Permitidos:** `ADMIN`, `ENCARGADO_ALMACEN`, `VENDEDOR`, `TECNICO`
- **Descripción:** Devuelve los datos formateados para impresión térmica de etiqueta 1D Code 128 usando el número de serie único, incluyendo `entryDate` (igual a `HardwareItem.createdAt`), `color`, `companyName` y `companyRuc`, y registra `PRINT_BARCODE_LABEL`.

#### 10. Detalle de Hardware
- **Ruta:** `GET /hardware-items/:id`
- **Roles Permitidos:** `ADMIN`, `ENCARGADO_ALMACEN`, `VENDEDOR`, `TECNICO`
- **Respuesta Exitosa (`200 OK`):** Datos del ítem físico y sus relaciones.

#### 11. Dar de Baja Lógica (Decommission)
- **Ruta:** `PATCH /hardware-items/:id/decommission`
- **Roles Permitidos:** `ADMIN`, `ENCARGADO_ALMACEN`
- **Descripción:** Pasa el ítem a estado `DE_BAJA` con motivo obligatorio `reason` y **decrementa atómicamente en 1 el saldo físico en `QuantityStock`** dentro de la misma transacción. Rechaza si el ítem ya fue vendido o ya está de baja.
- **Cuerpo de la Petición (`application/json`):**
  ```json
  {
    "reason": "Cortocircuito irreversible en placa detectado en banco de pruebas"
  }
  ```

#### 12. Actualizar Serie, Color, Empresa, Precio de Compra, Ubicación o Estado
- **Ruta:** `PATCH /hardware-items/:id`
- **Roles Permitidos:** `ADMIN`, `ENCARGADO_ALMACEN`
- **Descripción:** Actualiza los atributos operativos y comerciales de la unidad serializada (`serialNumber`, `color`, `companyId`, `purchasePrice`, `locationId`, `status`). Si modifica `companyId`, `locationId` o su pertenencia al estado `EN_STOCK`, sincroniza atómicamente `QuantityStock` (`-1` en la combinación anterior, `+1` en la nueva) sin alterar `lastInboundAt`.
- **Cuerpo de la Petición (`application/json`):**
  ```json
  {
    "serialNumber": "SN-ACER-99881-FIX",
    "color": "Plata",
    "companyId": "10bd5ae0-ad2f-449a-93e3-69bd3f012724",
    "purchasePrice": 1850.00,
    "locationId": "b2c3d4e5-f6a7-8b9c-0d1e-2f3a4b5c6d7e",
    "status": "EN_STOCK"
  }
  ```
- **Respuesta Exitosa (`200 OK`):** Objeto `HardwareItem` actualizado incluyendo `purchasePrice`, `color`, `companyId`, `companyName` y `companyRuc`.
- **Códigos de Error:**
  - `400 Bad Request`: Empresa o ubicación inactiva, o número de serie vacío.
  - `404 Not Found`: Hardware o empresa no encontrados.
  - `409 Conflict`: El nuevo `serialNumber` ya existe en otro equipo.

---

### Módulo: Inventario por Cantidad (`QuantityStock`)

#### 1. Entrada de Mercadería por Cantidad
- **Ruta:** `POST /quantity-stock/inbound`
- **Roles Permitidos:** `ADMIN`, `ENCARGADO_ALMACEN`
- **Descripción:** Incrementa el saldo físico cuantitativo para una ubicación y empresa propietaria (`companyId`). Realiza `upsert` atómico sobre la clave compuesta `(catalogId, locationId, companyId)` y actualiza precios de reposición si se especifican. Emite `INBOUND_QUANTITY_STOCK`.
- **Cuerpo de la Petición (`application/json`):**
  ```json
  {
    "catalogId": "55e45678-e89b-12d3-a456-426614174005",
    "locationId": "b2c3d4e5-f6a7-8b9c-0d1e-2f3a4b5c6d7e",
    "companyId": "10bd5ae0-ad2f-449a-93e3-69bd3f012724",
    "quantity": 25,
    "purchasePrice": 12.50
  }
  ```
- **Respuesta Exitosa (`201 Created`):**
  ```json
  {
    "id": "66e45678-e89b-12d3-a456-426614174006",
    "catalogId": "55e45678-e89b-12d3-a456-426614174005",
    "catalogBrand": "Logitech",
    "catalogModel": "M170",
    "catalogSku": "LOG-M170-GR",
    "locationId": "b2c3d4e5-f6a7-8b9c-0d1e-2f3a4b5c6d7e",
    "locationName": "Puesto 102 - Mercadillo Bolognesi",
    "companyId": "10bd5ae0-ad2f-449a-93e3-69bd3f012724",
    "companyName": "Mundo Portátil S.A.C.",
    "companyRuc": "20601234567",
    "quantity": 25,
    "purchasePrice": 12.5,
    "minStockThreshold": 5,
    "isLowStock": false,
    "isSerialized": false,
    "createdAt": "2026-11-14T21:40:00.000Z",
    "lastInboundAt": "2026-11-14T21:40:00.000Z",
    "updatedAt": "2026-11-14T21:40:00.000Z"
  }
  ```

#### 2. Ajuste Manual de Inventario (Conteo Físico o Merma)
- **Ruta:** `PATCH /quantity-stock/adjust`
- **Roles Permitidos:** `ADMIN`, `ENCARGADO_ALMACEN`
- **Descripción:** Ajusta la cantidad física total a un valor absoluto para un catálogo, ubicación y empresa propietaria con `reason` obligatorio (no modifica `lastInboundAt`). Calcula el delta y emite `ADJUST_QUANTITY_STOCK`.
  > [!IMPORTANT]
  > **Protección de Integridad:** Si el producto cuenta con números de serie físicos activos en stock (`HardwareItem` en estado `EN_STOCK`), la petición será **rechazada con `400 Bad Request`**, ya que el stock de productos serializados debe ajustarse mediante el ciclo de vida de sus series (baja o ingreso).
- **Cuerpo de la Petición (`application/json`):**
  ```json
  {
    "catalogId": "55e45678-e89b-12d3-a456-426614174005",
    "locationId": "b2c3d4e5-f6a7-8b9c-0d1e-2f3a4b5c6d7e",
    "companyId": "10bd5ae0-ad2f-449a-93e3-69bd3f012724",
    "newQuantity": 23,
    "reason": "Auditoría de cierre quincenal - 2 unidades dañadas en mostrador"
  }
  ```
- **Respuesta Exitosa (`200 OK`):** Stock ajustado con nuevo saldo reflejado.

#### 3. Editar Precio de Compra o Reasignar Empresa de Stock Cuantitativo
- **Ruta:** `PATCH /quantity-stock/:id`
- **Roles Permitidos:** `ADMIN`, `ENCARGADO_ALMACEN`
- **Descripción:** Actualiza `purchasePrice` o reasigna `companyId` de una línea de inventario por cantidad (sin alterar conteo físico ni actualizar `lastInboundAt`). Si al cambiar `companyId` ya existe otro registro para `(catalogId, locationId, newCompanyId)`, fusiona atómicamente ambas filas sumando `quantity`, conservando el `lastInboundAt` más reciente y eliminando la fila origen. Rechaza con `400 Bad Request` si el catálogo es serializado (`isSerialized === true`).
- **Parámetros de Ruta:** `:id` (UUIDv4 obligatorio).
- **Cuerpo de la Petición (`application/json`):**
  ```json
  {
    "companyId": "10bd5ae0-ad2f-449a-93e3-69bd3f012724",
    "purchasePrice": 14.00
  }
  ```
- **Respuesta Exitosa (`200 OK`):** Registro actualizado o resultante de la fusión con `createdAt`, `lastInboundAt` y `updatedAt`.
- **Códigos de Error:**
  - `400 Bad Request`: Producto serializado, body vacío o empresa destino inactiva.
  - `404 Not Found`: Registro de stock o empresa no encontrados.

#### 4. Listar Stock Cuantitativo y Alertas de Stock Bajo
- **Ruta:** `GET /quantity-stock`
- **Roles Permitidos:** `ADMIN`, `ENCARGADO_ALMACEN`, `VENDEDOR`, `TECNICO`
- **Parámetros de Consulta (Query Params):**
  - `locationId` *(opcional, UUID)*
  - `companyId` *(opcional, UUID)*: Filtrar por empresa propietaria del stock.
  - `categoryId` *(opcional, UUID)*
  - `catalogItemId` *(opcional, UUID)*
  - `lowStock` *(opcional, boolean)*: `true` filtra existencias menores o iguales al umbral `minStockThreshold`.
  - `page` *(opcional, default: 1)*
  - `limit` *(opcional, default: 50)*
- **Respuesta Exitosa (`200 OK`):**
  ```json
  {
    "items": [
      {
        "id": "66e45678-e89b-12d3-a456-426614174006",
        "catalogId": "55e45678-e89b-12d3-a456-426614174005",
        "catalogBrand": "Logitech",
        "catalogModel": "M170",
        "catalogSku": "LOG-M170-GR",
        "locationId": "b2c3d4e5-f6a7-8b9c-0d1e-2f3a4b5c6d7e",
        "locationName": "Puesto 102 - Mercadillo Bolognesi",
        "companyId": "10bd5ae0-ad2f-449a-93e3-69bd3f012724",
        "companyName": "Mundo Portátil S.A.C.",
        "companyRuc": "20601234567",
        "quantity": 2,
        "purchasePrice": 12.5,
        "minStockThreshold": 5,
        "isLowStock": true,
        "isSerialized": false,
        "createdAt": "2026-11-14T21:40:00.000Z",
        "lastInboundAt": "2026-11-14T21:40:00.000Z",
        "updatedAt": "2026-11-14T21:40:00.000Z"
      }
    ],
    "total": 1,
    "page": 1,
    "limit": 50
  }
  ```

---

### Módulo: Inventario Unificado Sincronizado (`Inventory`)

#### 1. Ingreso Unificado de Mercadería a Almacén Central
- **Ruta:** `POST /inventory/inbound`
- **Roles Permitidos:** `ADMIN`, `ENCARGADO_ALMACEN`
- **Descripción:** Es el **único punto de entrada oficial de mercadería al almacén**. Resuelve automáticamente la ubicación activa de tipo `ALMACEN_CENTRAL`. Ejecuta una transacción atómica completa donde:
  1. Siempre actualiza/incrementa las unidades físicas en `QuantityStock` agrupadas por `(catalogId, locationId, companyId)` (Fuente Única de la Verdad para saldos de todos los modelos).
  2. Si `hasSerialNumbers === true`, acepta `serialEntries: [{ serialNumber, color?, companyId }]` (o alternativamente `serialNumbers: string[]` plano junto con `companyId` a nivel de ítem). Valida que cada serie posea una empresa válida activa, registra su `color` opcional y crea los registros individuales en `HardwareItem` con `status: EN_STOCK` y `parentChassisId: null`.
  3. Si `hasSerialNumbers === false`, requiere obligatoriamente `companyId` a nivel de ítem.
  4. Registra el evento `UNIFIED_INVENTORY_INBOUND` en la bitácora con el `batchId` generado.
- **Cuerpo de la Petición (`application/json`):**
  ```json
  {
    "items": [
      {
        "catalogId": "99e45678-e89b-12d3-a456-426614174002",
        "quantity": 2,
        "hasSerialNumbers": true,
        "serialEntries": [
          {
            "serialNumber": "SN-NXA515-001",
            "color": "Negro",
            "companyId": "10bd5ae0-ad2f-449a-93e3-69bd3f012724"
          },
          {
            "serialNumber": "SN-NXA515-002",
            "color": "Plata",
            "companyId": "10bd5ae0-ad2f-449a-93e3-69bd3f012724"
          }
        ],
        "purchasePrice": 1800.00
      },
      {
        "catalogId": "55e45678-e89b-12d3-a456-426614174005",
        "quantity": 20,
        "hasSerialNumbers": false,
        "companyId": "10bd5ae0-ad2f-449a-93e3-69bd3f012724",
        "purchasePrice": 15.00
      }
    ],
    "notes": "Ingreso importación Lote Noviembre 2026 con empresa asignada"
  }
  ```
- **Respuesta Exitosa (`201 Created`):**
  ```json
  {
    "batchId": "a1b2c3d4-e5f6-7a8b-9c0d-1e2f3a4b5c6d",
    "locationId": "loc-almacen-central-uuid",
    "locationName": "Almacén Central",
    "totalItems": 2,
    "totalUnits": 22,
    "results": [
      {
        "catalogId": "99e45678-e89b-12d3-a456-426614174002",
        "catalogSku": "NB-ACER-A515-56-001",
        "catalogBrand": "Acer",
        "catalogModel": "A515-56",
        "quantity": 2,
        "hasSerialNumbers": true,
        "serialsCreated": ["SN-NXA515-001", "SN-NXA515-002"],
        "totalStockResulting": 7
      },
      {
        "catalogId": "55e45678-e89b-12d3-a456-426614174005",
        "catalogSku": "LOG-M170-GR",
        "catalogBrand": "Logitech",
        "catalogModel": "M170",
        "quantity": 20,
        "hasSerialNumbers": false,
        "serialsCreated": [],
        "totalStockResulting": 45
      }
    ],
    "createdAt": "2026-11-21T01:30:00.000Z"
  }
  ```
- **Códigos de Error:**
  - `400 Bad Request`: Cantidad menor a 1, discrepancia en número de series (`serialNumbers.length !== quantity`) o series vacías.
  - `404 Not Found`: Catálogo inexistente o Almacén Central no configurado.
  - `409 Conflict`: Serie duplicada dentro del mismo lote o existente previamente en la base de datos.

#### 2. Generar Lote de Etiquetas 1D por Modelo de Catálogo
- **Ruta:** `POST /inventory/barcode-labels/by-model`
- **Roles Permitidos:** `ADMIN`, `ENCARGADO_ALMACEN`, `VENDEDOR`, `TECNICO`
- **Descripción:** Genera $N$ copias de etiquetas térmicas idénticas para mercadería cuantitativa (mouses, teclados, fuentes, cables) utilizando el `sku` del catálogo maestro como valor de código de barras 1D Code 128. Resuelve `entryDate` usando `QuantityStock.lastInboundAt` (de la empresa enviada en `companyId` opcional, o del ingreso más reciente en `locationId` si se omite `companyId`, con fallback a `ProductCatalog.createdAt`). Emite `PRINT_MODEL_BARCODE_LABELS`.
- **Cuerpo de la Petición (`application/json`):**
  ```json
  {
    "catalogId": "55e45678-e89b-12d3-a456-426614174005",
    "copies": 5,
    "locationId": "loc-almacen-central-uuid",
    "companyId": "10bd5ae0-ad2f-449a-93e3-69bd3f012724"
  }
  ```
- **Respuesta Exitosa (`200 OK`):**
  ```json
  [
    {
      "catalogId": "55e45678-e89b-12d3-a456-426614174005",
      "barcodeValue": "LOG-M170-GR",
      "title": "Logitech M170",
      "specsSummary": "N/A",
      "locationName": "Almacén Central",
      "purchasePrice": 25.00,
      "copyNumber": 1,
      "totalCopies": 5,
      "entryDate": "2026-11-14T21:40:00.000Z",
      "companyId": "10bd5ae0-ad2f-449a-93e3-69bd3f012724",
      "companyName": "Mundo Portátil S.A.C.",
      "companyRuc": "20601234567"
    },
    {
      "catalogId": "55e45678-e89b-12d3-a456-426614174005",
      "barcodeValue": "LOG-M170-GR",
      "title": "Logitech M170",
      "specsSummary": "N/A",
      "locationName": "Almacén Central",
      "purchasePrice": 25.00,
      "copyNumber": 2,
      "totalCopies": 5,
      "entryDate": "2026-11-14T21:40:00.000Z",
      "companyId": "10bd5ae0-ad2f-449a-93e3-69bd3f012724",
      "companyName": "Mundo Portátil S.A.C.",
      "companyRuc": "20601234567"
    }
  ]
  ```

---

## 4. Endpoints por Módulo (Fase 2: Distribución Directa de Almacén — M3)

> **Reglas Clave de Distribución Directa:**
> 1. **Distribución Directa Inmediata (`POST /transfers/direct`):** Movimiento inmediato y atómico entre Almacén Central y un Puesto de Venta (`ALMACEN_CENTRAL <-> PUESTO`). Nace y finaliza directamente en estado `COMPLETED`.
> 2. **Roles Autorizados:** Exclusivamente `ADMIN` y `ENCARGADO_ALMACEN`. Vendedores y Técnicos son rechazados con `403 Forbidden` al intentar ejecutar traslados.
> 3. **Validación de Extremos:** Uno de los extremos (`fromLocationId` o `toLocationId`) debe ser obligatoriamente de tipo `ALMACEN_CENTRAL` y el otro de tipo `PUESTO`. Se rechazan traslados entre puestos o entre almacenes con `400 Bad Request`.
> 4. **Consulta y Ámbito (`GET /transfers` y `GET /transfers/:id`):** `ADMIN` y `ENCARGADO_ALMACEN` tienen visibilidad global de todas las guías. `VENDEDOR` y `TECNICO` tienen visibilidad acotada automáticamente a las guías donde su puesto asignado sea origen o destino.

---

### 1. Registrar Traslado Directo Inmediato (Almacén Central <-> Puesto)
Ejecuta el abastecimiento desde Almacén Central hacia un Puesto, o el retorno/devolución de mercadería desde un Puesto hacia Almacén Central. El traslado nace y finaliza en estado `COMPLETED` en una única transacción atómica (`TransactionManagerPort`).

- **Método y Ruta:** `POST /transfers/direct`
- **Roles Permitidos:** `ADMIN`, `ENCARGADO_ALMACEN`
- **Parámetros de Ruta:** Ninguno
- **Query Params:** Ninguno
- **Body de Entrada (`application/json`):**
  | Atributo | Tipo | Requerido | Descripción |
  | :--- | :--- | :--- | :--- |
  | `fromLocationId` | `string` (UUID) | **Sí** | Ubicación origen (Almacén Central o Puesto) |
  | `toLocationId` | `string` (UUID) | **Sí** | Ubicación destino (el extremo opuesto a origen) |
  | `hardwareItemIds` | `string[]` (UUID) | No | Lista de IDs de equipos serializados a trasladar (sin duplicados) |
  | `quantities` | `Array<{ catalogId, companyId, quantity }>` | No | Lista de productos por cantidad y empresa a trasladar (sin combinaciones duplicadas) |
  | `notes` | `string` | No | Observaciones o motivo del traslado directo |

  *Ejemplo de Request:*
  ```json
  {
    "fromLocationId": "ed85bb8e-25e9-42d5-af3d-4b3f5d42e0b7",
    "toLocationId": "9547ad29-dfdf-493b-a362-56e43835f9b3",
    "hardwareItemIds": [
      "110e8400-e29b-41d4-a716-446655440001",
      "110e8400-e29b-41d4-a716-446655440002"
    ],
    "quantities": [
      {
        "catalogId": "55e45678-e89b-12d3-a456-426614174005",
        "companyId": "10bd5ae0-ad2f-449a-93e3-69bd3f012724",
        "quantity": 10
      }
    ],
    "notes": "Abastecimiento matutino para Puesto 102"
  }
  ```

- **Respuesta Exitosa:** `201 Created`
  ```json
  {
    "id": "670e8400-e29b-41d4-a716-446655440099",
    "code": "TR-4A9B1C",
    "type": "DIRECTO",
    "status": "COMPLETED",
    "fromLocationId": "ed85bb8e-25e9-42d5-af3d-4b3f5d42e0b7",
    "fromLocationName": "Almacén Central",
    "toLocationId": "9547ad29-dfdf-493b-a362-56e43835f9b3",
    "toLocationName": "Puesto 102 - Mercadillo Bolognesi",
    "createdById": "59673086-e125-4a1c-b549-f243e19e42d4",
    "createdByName": "ADMIN",
    "notes": "Abastecimiento matutino para Puesto 102",
    "createdAt": "2026-11-21T10:00:00.000Z",
    "updatedAt": "2026-11-21T10:00:00.000Z",
    "itemsCount": 3,
    "items": [
      {
        "id": "item-uuid-1",
        "catalogId": "33e45678-e89b-12d3-a456-426614174000",
        "hardwareItemId": "110e8400-e29b-41d4-a716-446655440001",
        "serialNumber": "MP-LP-ACER-000101",
        "companyId": "10bd5ae0-ad2f-449a-93e3-69bd3f012724",
        "quantity": 1,
        "sku": "ACER-A515-I5",
        "model": "A515-56",
        "brand": "Acer"
      },
      {
        "id": "item-uuid-2",
        "catalogId": "33e45678-e89b-12d3-a456-426614174000",
        "hardwareItemId": "110e8400-e29b-41d4-a716-446655440002",
        "serialNumber": "MP-LP-ACER-000102",
        "companyId": "10bd5ae0-ad2f-449a-93e3-69bd3f012724",
        "quantity": 1,
        "sku": "ACER-A515-I5",
        "model": "A515-56",
        "brand": "Acer"
      },
      {
        "id": "item-uuid-3",
        "catalogId": "55e45678-e89b-12d3-a456-426614174005",
        "hardwareItemId": null,
        "serialNumber": null,
        "companyId": "10bd5ae0-ad2f-449a-93e3-69bd3f012724",
        "quantity": 10,
        "sku": "LOG-M170-GR",
        "model": "M170",
        "brand": "Logitech"
      }
    ]
  }
  ```

- **Códigos de Error:**
  - `400 Bad Request`: Duplicados en `hardwareItemIds`, duplicados en `quantities`, cantidades `<= 0`, o ubicaciones no compatibles (`PUESTO -> PUESTO` o `ALMACEN_CENTRAL -> ALMACEN_CENTRAL`).
  - `401 Unauthorized`: Token no válido o ausente.
  - `403 Forbidden`: Usuario con rol `VENDEDOR` o `TECNICO` intentando ejecutar el traslado.

---

### 2. Listar Guías de Distribución
Consulta el historial de traslados directos. Para usuarios con rol `VENDEDOR` o `TECNICO`, la consulta se acota automáticamente a las guías asociadas a su puesto físico asignado.

- **Método y Ruta:** `GET /transfers`
- **Roles Permitidos:** `ADMIN`, `ENCARGADO_ALMACEN`, `VENDEDOR`, `TECNICO`
- **Query Params:**
  | Parámetro | Tipo | Requerido | Descripción |
  | :--- | :--- | :--- | :--- |
  | `fromLocationId` | `string` (UUID) | No | Filtrar por ubicación origen |
  | `toLocationId` | `string` (UUID) | No | Filtrar por ubicación destino |
  | `locationId` | `string` (UUID) | No | Filtrar por ubicación (sea origen o destino) |
  | `startDate` | `string` (ISO) | No | Fecha inicial de creación |
  | `endDate` | `string` (ISO) | No | Fecha final de creación |

- **Respuesta Exitosa:** `200 OK`
  ```json
  [
    {
      "id": "670e8400-e29b-41d4-a716-446655440099",
      "code": "TR-4A9B1C",
      "type": "DIRECTO",
      "status": "COMPLETED",
      "fromLocationId": "ed85bb8e-25e9-42d5-af3d-4b3f5d42e0b7",
      "fromLocationName": "Almacén Central",
      "toLocationId": "9547ad29-dfdf-493b-a362-56e43835f9b3",
      "toLocationName": "Puesto 102 - Mercadillo Bolognesi",
      "createdById": "59673086-e125-4a1c-b549-f243e19e42d4",
      "createdByName": "ADMIN",
      "notes": "Abastecimiento matutino para Puesto 102",
      "createdAt": "2026-11-21T10:00:00.000Z",
      "updatedAt": "2026-11-21T10:00:00.000Z",
      "itemsCount": 3
    }
  ]
  ```

---

### 3. Consultar Detalle de Guía de Distribución
Obtiene el detalle completo de una guía de distribución directa por su UUID o por su código legible (ej: `TR-4A9B1C`), incluyendo el listado de ítems serializados y cuantitativos.

- **Método y Ruta:** `GET /transfers/:id`
- **Roles Permitidos:** `ADMIN`, `ENCARGADO_ALMACEN`, `VENDEDOR`, `TECNICO`
- **Parámetros de Ruta:**
  - `id`: UUID de la transferencia o código correlativo legible (`TR-XXXXXX`).

- **Respuesta Exitosa:** `200 OK`
  ```json
  {
    "id": "670e8400-e29b-41d4-a716-446655440099",
    "code": "TR-4A9B1C",
    "type": "DIRECTO",
    "status": "COMPLETED",
    "fromLocationId": "ed85bb8e-25e9-42d5-af3d-4b3f5d42e0b7",
    "fromLocationName": "Almacén Central",
    "toLocationId": "9547ad29-dfdf-493b-a362-56e43835f9b3",
    "toLocationName": "Puesto 102 - Mercadillo Bolognesi",
    "createdById": "59673086-e125-4a1c-b549-f243e19e42d4",
    "createdByName": "ADMIN",
    "notes": "Abastecimiento matutino para Puesto 102",
    "createdAt": "2026-11-21T10:00:00.000Z",
    "updatedAt": "2026-11-21T10:00:00.000Z",
    "itemsCount": 3,
    "items": [
      {
        "id": "item-uuid-1",
        "catalogId": "33e45678-e89b-12d3-a456-426614174000",
        "hardwareItemId": "110e8400-e29b-41d4-a716-446655440001",
        "serialNumber": "MP-LP-ACER-000101",
        "companyId": "10bd5ae0-ad2f-449a-93e3-69bd3f012724",
        "quantity": 1,
        "sku": "ACER-A515-I5",
        "model": "A515-56",
        "brand": "Acer"
      },
      {
        "id": "item-uuid-2",
        "catalogId": "33e45678-e89b-12d3-a456-426614174000",
        "hardwareItemId": "110e8400-e29b-41d4-a716-446655440002",
        "serialNumber": "MP-LP-ACER-000102",
        "companyId": "10bd5ae0-ad2f-449a-93e3-69bd3f012724",
        "quantity": 1,
        "sku": "ACER-A515-I5",
        "model": "A515-56",
        "brand": "Acer"
      },
      {
        "id": "item-uuid-3",
        "catalogId": "55e45678-e89b-12d3-a456-426614174005",
        "hardwareItemId": null,
        "serialNumber": null,
        "companyId": "10bd5ae0-ad2f-449a-93e3-69bd3f012724",
        "quantity": 10,
        "sku": "LOG-M170-GR",
        "model": "M170",
        "brand": "Logitech"
      }
    ]
  }
  ```

- **Códigos de Error:**
  - `401 Unauthorized`: Token no válido o ausente.
  - `403 Forbidden`: Vendedor o Técnico intentando consultar una guía que no involucra su puesto asignado.
  - `404 Not Found`: Si la transferencia no existe con el ID o código proporcionado.

---

## 5. Endpoints por Módulo (Fase 3: Ventas, Garantías (POS) y Pases de Terceros — M2)

> **Reglas Clave de Ventas y Garantías (POS):**
> 1. **Centralización Operativa:** Solo `ADMIN` y `ENCARGADO_ALMACEN` pueden emitir ventas (`POST /sales`), liquidar pases (`PATCH /sales/third-party-passes/:saleItemId/pay`), procesar garantías (`POST /sales/warranties`) y resolver productos en garantía (`PATCH /sales/warranties/pending-items/:warrantyReturnItemId/resolve` y `PATCH /sales/warranties/direct-items/:hardwareItemId/resolve`).
> 2. **Descuento por Línea (`sourceLocationId`):** Cada línea propia indica su ubicación física de descuento (`ALMACEN_CENTRAL` o `PUESTO`), permitiendo combinar en un comprobante equipos de Almacén Central y accesorios/regalos de un Puesto.
> 3. **Bandera Multi-Empresa (`SALES_STRICT_SINGLE_COMPANY`, default `false`):**
>    - Cuando `strictSingleCompany === false` (modo actual): permite incluir en un mismo comprobante productos de distintas empresas, exigiendo seleccionar `companyId` (empresa emisora del comprobante). Cada línea descuenta y reingresa stock siempre en la **empresa propietaria real** del producto (`hardwareItem.companyId` / `quantityStock.companyId`). Asimismo, `CAMBIO_MISMO_MODELO` permite entregar un reemplazo del mismo `catalogId` perteneciente a cualquier empresa.
>    - Cuando `strictSingleCompany === true` (modo estricto SUNAT): bloquea mezclar empresas distintas en una misma venta (`400 Bad Request`) y exige que el reemplazo en `CAMBIO_MISMO_MODELO` pertenezca a `originalSale.companyId`.
> 4. **Correlativos por Empresa:** `receiptNumber` (`B001-00000001`, `F001-00000001`, `NV01-00000001`) es único por `(companyId, receiptNumber)` — dos empresas distintas pueden tener su propio `B001-00000001`.

### 0. Consultar Configuración de Reglas de Ventas (`GET /sales/config`)
- **Roles Permitidos:** `ADMIN`, `ENCARGADO_ALMACEN`, `VENDEDOR`, `TECNICO`
- **Respuesta Exitosa (`200 OK`):** `{ "strictSingleCompany": false }`

### 1. Registrar Venta Presencial (`POST /sales`)
- **Roles Permitidos:** `ADMIN`, `ENCARGADO_ALMACEN`
- **Body de Entrada (`application/json`):**
  - `receiptType`: `'BOLETA' | 'FACTURA' | 'NOTA_VENTA'`
  - `companyId?`: UUIDv4 (obligatorio si todos los ítems son `isThirdPartyPass: true`)
  - `locationId`: UUIDv4 (ubicación activa donde se cerró la venta)
  - `sellerUserId`: UUIDv4 (colaborador activo con rol `VENDEDOR`, `ENCARGADO_ALMACEN` o `ADMIN`)
  - `customerDocType`: `'SIN_DOC' | 'DNI' | 'RUC'` (`FACTURA` exige `'RUC'` de 11 dígitos; `'DNI'` exige 8 dígitos)
  - `customerDocNumber?`: `string`
  - `customerName`: `string`
  - `customerAddress?`: `string`
  - `paymentMethod`: `'EFECTIVO' | 'TARJETA' | 'TRANSFERENCIA' | 'YAPE' | 'PLIN' | 'MIXTO'`
  - `paymentBreakdown?`: `Array<{ method, amount }>` (obligatorio para `MIXTO`, cuya suma debe igualar `totalAmount`)
  - `observation?`: `string`
  - `items`: `Array` (mínimo 1 línea) con variantes:
    - **Propio serializado:** `{ sourceLocationId, hardwareItemId, quantity?: 1, unitPrice, isGift? }`
    - **Propio cuantitativo:** `{ sourceLocationId, catalogId, companyId?, quantity, unitPrice, isGift? }`
    - **Pase de tercero:** `{ isThirdPartyPass: true, passOriginStore, passBrand, passModel, serialNumber?, quantity?, unitPrice, isGift?, passAgreedCost? }`
- **Respuesta Exitosa (`201 Created`):** Objeto `SaleDetailResponseDto` con `receiptNumber`, `taxableAmount`, `igvAmount`, `totalAmount`, `sunatStatus`, `sunatHash` y `items[]`.

### 2. Listar Ventas (`GET /sales`)
- **Roles Permitidos:** `ADMIN`, `ENCARGADO_ALMACEN`, `VENDEDOR`, `TECNICO` (`VENDEDOR` y `TECNICO` acotados a su `locationId`)
- **Query Params:** `search` (comprobante, serie, documento/nombre cliente), `companyId`, `locationId`, `sellerUserId`, `receiptType`, `status` (`EMITIDA` | `ANULADA`), `startDate`, `endDate`, `page` (default `1`), `limit` (default `20`).
- **Respuesta Exitosa (`200 OK`):** `{ items, total, page, limit }`.

### 3. Consultar Detalle de Venta (`GET /sales/:id`)
- **Roles Permitidos:** `ADMIN`, `ENCARGADO_ALMACEN`, `VENDEDOR`, `TECNICO`
- **Parámetros:** `:id` (UUIDv4 o `receiptNumber` legible ej. `B001-00000001`). Query param opcional `companyId` para desambiguar si se consulta por `receiptNumber` entre múltiples empresas.
- **Respuesta Exitosa (`200 OK`):** `SaleDetailResponseDto`.

### 4. Obtener Comprobante SUNAT-Ready para Impresión (`GET /sales/:id/receipt`)
- **Roles Permitidos:** `ADMIN`, `ENCARGADO_ALMACEN`, `VENDEDOR`, `TECNICO`
- **Query Params:** `companyId` (opcional, desambiguación si `:id` es `receiptNumber`).
- **Respuesta Exitosa (`200 OK`):**
  ```json
  {
    "saleId": "uuid",
    "company": {
      "id": "uuid",
      "name": "Mundo Portátil S.A.C.",
      "ruc": "20601234567",
      "address": "Av. Bolognesi 123, Tacna",
      "phone": "952123456",
      "receiptTerms": "Garantía de 12 meses por fallas de fábrica."
    },
    "receiptType": "BOLETA",
    "receiptTitle": "BOLETA DE VENTA ELECTRÓNICA",
    "receiptNumber": "B001-00000001",
    "status": "EMITIDA",
    "issuedAt": "2026-12-09T18:30:00.000Z",
    "customer": {
      "docType": "DNI",
      "docNumber": "71234567",
      "name": "Juan Pérez",
      "address": "Tacna"
    },
    "paymentCondition": "CONTADO",
    "sellerName": "Carlos Mendoza",
    "observation": null,
    "items": [
      {
        "description": "Acer Nitro V15 (i5-13420H / 16GB / 512GB / RTX 4050 / 15.6\")",
        "serialNumber": "SN-NITRO-001",
        "quantity": 1,
        "unitMeasure": "UND",
        "unitPrice": 2800,
        "subtotal": 2800,
        "isGift": false
      }
    ],
    "taxableAmount": 2372.88,
    "igvAmount": 427.12,
    "totalAmount": 2800,
    "paymentBreakdown": [{ "method": "EFECTIVO", "amount": 2800 }],
    "amountInWords": "Dos mil ochocientos con 00/100 Soles",
    "qrPayload": "20601234567|03|B001|00000001|427.12|2800.00|2026-12-09|1|71234567|SIM-...",
    "consultationUrl": "https://consulta-cpe.mundoportatil.pe/v1/verify?ruc=20601234567&cpe=B001-00000001",
    "termsAndConditions": "Garantía de 12 meses por fallas de fábrica."
  }
  ```
  *(Los productos por pase se imprimen de forma transparente sin ninguna etiqueta que indique pase de terceros).*

### 5. Bandeja de Pases de Terceros por Pagar (`GET /sales/third-party-passes`)
- **Roles Permitidos:** `ADMIN`, `ENCARGADO_ALMACEN`
- **Query Params:** `paid` (`boolean`), `passOriginStore` (`string`), `companyId` (`UUID`), `startDate`, `endDate`, `page`, `limit`.
- **Respuesta Exitosa (`200 OK`):** `{ items, total, page, limit }`.

### 6. Marcar Pase de Tercero como Pagado (`PATCH /sales/third-party-passes/:saleItemId/pay`)
- **Roles Permitidos:** `ADMIN`, `ENCARGADO_ALMACEN`
- **Body (`application/json`):** `{ "passAgreedCost"?: number, "passPaidNotes"?: string }`
- **Respuesta Exitosa (`200 OK`):** `ThirdPartyPassResponseDto` con `passPaid: true` y `passPaidAt`.

### 7. Procesar Garantía Atómica SUNAT-Ready (`POST /sales/warranties`) — *Fase 3.2*
- **Roles Permitidos:** `ADMIN`, `ENCARGADO_ALMACEN`
- **Body (`application/json`):**
  - `type`: `'DEVOLUCION_DINERO' | 'CAMBIO_MISMO_MODELO' | 'CAMBIO_OTRO_MODELO'`
  - `originalSaleId`: UUIDv4 (comprobante en estado `EMITIDA` o `DEVUELTA_PARCIAL`)
  - `reason`: `string`
  - `locationId`: UUIDv4 (sede activa de recepción física)
  - `items`: `Array` (mínimo 1 producto seleccionado del comprobante):
    - `saleItemId`: UUIDv4
    - `quantity`: `number` (`1 <= quantity <= remainingQuantity`)
    - `disposition`: `'EN_GARANTIA' | 'REINGRESO_STOCK'`
    - `replacementHardwareItemId?`: UUIDv4 (obligatorio en `CAMBIO_MISMO_MODELO` serializado; si `strictSingleCompany === true`, debe coincidir con `originalSale.companyId`)
    - `replacementLocationId?`: UUIDv4 (sede de despacho en `CAMBIO_MISMO_MODELO`)
    - `replacementCompanyId?`: UUIDv4 (empresa del stock cuantitativo a descontar en `CAMBIO_MISMO_MODELO`; si `strictSingleCompany === true`, debe coincidir con `originalSale.companyId`)
  - `replacementSale?`: Objeto `POST /sales` incluyendo soporte completo de `paymentMethod: 'MIXTO'` + `paymentBreakdown` (obligatorio en `CAMBIO_OTRO_MODELO`)
- **Respuesta Exitosa (`201 Created`):** `WarrantyResponseDto` con `code: "GAR-XXXXXX"`, `items[]`, `refundAmount`, `extraChargedAmount`, `creditNote` (`BC01`/`FC01`, códigos SUNAT `06` o `07`) y/o `replacementSale`.

### 8. Listar Garantías (`GET /sales/warranties`)
- **Roles Permitidos:** `ADMIN`, `ENCARGADO_ALMACEN`, `VENDEDOR`, `TECNICO` (`VENDEDOR` y `TECNICO` acotados a su `locationId`)
- **Query Params:** `type` (`DEVOLUCION_DINERO` | `CAMBIO_MISMO_MODELO` | `CAMBIO_OTRO_MODELO`), `locationId`, `search`, `startDate`, `endDate`, `page`, `limit`.
- **Respuesta Exitosa (`200 OK`):** `{ items: WarrantyResponseDto[], total, page, limit }`.

### 9. Obtener Acta de Garantía / Canje Imprimible (`GET /sales/warranties/:id/act`) — *Fase 3.2*
- **Roles Permitidos:** `ADMIN`, `ENCARGADO_ALMACEN`, `VENDEDOR`, `TECNICO`
- **Respuesta Exitosa (`200 OK`):** `WarrantyActResponseDto` (`code`, `typeLabel`, `company`, `customer`, `originalSale`, `receivedItems[]`, `deliveredItems[]`, `financialSummary`, `linkedDocuments`).

### 10. Bandeja Unificada de Productos en Garantía (`GET /sales/warranties/pending-items`) — *Fase 3.2*
- **Roles Permitidos:** `ADMIN`, `ENCARGADO_ALMACEN`
- **Query Params:** `resolutionStatus` (`PENDIENTE` default | `REINGRESO_STOCK` | `DE_BAJA`), `locationId`, `companyId`, `search`, `page`, `limit`.
- **Comportamiento:** Cuando `resolutionStatus = 'PENDIENTE'`, unifica tanto los `WarrantyReturnItem` pendientes (`source: 'WARRANTY_RETURN'`) como los `HardwareItem` puestos manualmente en `status = 'EN_GARANTIA'` sin `WarrantyReturnItem` pendiente (`source: 'DIRECT_INVENTORY'`, `warrantyReturnItemId: null`, `warrantyCode: null`, `originalReceiptNumber: null`).
- **Respuesta Exitosa (`200 OK`):** `{ items: PendingWarrantyItemResponseDto[], total, page, limit }`.

### 11. Resolver Producto en Garantía por Venta (`PATCH /sales/warranties/pending-items/:warrantyReturnItemId/resolve`) — *Fase 3.2*
- **Roles Permitidos:** `ADMIN`, `ENCARGADO_ALMACEN`
- **Body (`application/json`):** `{ "resolution": "REINGRESO_STOCK" | "DE_BAJA", "locationId"?: "UUID (obligatorio en REINGRESO_STOCK)", "notes": "string" }`
- **Respuesta Exitosa (`200 OK`):** `ResolvedWarrantyItemResponseDto` (`source: 'WARRANTY_RETURN'`, preservando `QuantityStock.lastInboundAt` y `purchasePrice`).

### 12. Resolver Equipo Directo en `EN_GARANTIA` sin Venta (`PATCH /sales/warranties/direct-items/:hardwareItemId/resolve`) — *Fase 3.2*
- **Roles Permitidos:** `ADMIN`, `ENCARGADO_ALMACEN`
- **Body (`application/json`):** `{ "resolution": "REINGRESO_STOCK" | "DE_BAJA", "locationId"?: "UUID (obligatorio en REINGRESO_STOCK)", "notes": "string" }`
- **Respuesta Exitosa (`200 OK`):** `ResolvedWarrantyItemResponseDto` (`source: 'DIRECT_INVENTORY'`, `+1` en `QuantityStock` si reingresa a stock preservando `lastInboundAt` y `purchasePrice`, registrando `WARRANTY_ITEM_RESOLVED` en bitácora).

### 13. Listar Notas de Crédito Electrónicas (`GET /sales/credit-notes`) — *Fase 3.2*
- **Roles Permitidos:** `ADMIN`, `ENCARGADO_ALMACEN`, `VENDEDOR`, `TECNICO`
- **Query Params:** `companyId`, `originalSaleId`, `reasonCode` (`DEVOLUCION_TOTAL` | `DEVOLUCION_POR_ITEM`), `search`, `startDate`, `endDate`, `page`, `limit`.
- **Respuesta Exitosa (`200 OK`):** `{ items: CreditNoteSummaryResponseDto[], total, page, limit }`.

### 14. Obtener Nota de Crédito Imprimible Formato Ticket (`GET /sales/credit-notes/:id/receipt`) — *Fase 3.2*
- **Roles Permitidos:** `ADMIN`, `ENCARGADO_ALMACEN`, `VENDEDOR`, `TECNICO`
- **Respuesta Exitosa (`200 OK`):** `CreditNoteReceiptResponseDto` con `series` (`BC01`/`FC01`), `sunatReasonCode` (`06`/`07`), comprobante modificado, únicamente los ítems pagados devueltos (`!isGift`, cuya suma coincide exactamente con `totalAmount`), `taxableAmount`, `igvAmount`, `totalAmount`, `amountInWords` y `qrPayload`.

### 15. Listar Vendedores Elegibles para POS (`GET /sales/sellers`)
- **Roles Permitidos:** `ADMIN`, `ENCARGADO_ALMACEN`
- **Query Params:** `locationId` *(opcional, UUIDv4)* para filtrar vendedores asignados a una sede específica.
- **Respuesta Exitosa (`200 OK`):** Lista ordenada alfabéticamente de usuarios activos con rol `VENDEDOR`, `ENCARGADO_ALMACEN` o `ADMIN` (`{ id, name, role, locationId, locationName }`).

---

## 5.1. Endpoints por Módulo (Fase 3.1: Kits de Regalo — `Gift Kits`)

Permite crear plantillas reutilizables de regalos compuestos por productos del catálogo maestro (`ProductCatalog`) para expandirlos en un clic dentro del POS con `isGift: true` y `unitPrice: 0`.

### 1. Crear Kit de Regalo (`POST /gift-kits`)
- **Roles Permitidos:** `ADMIN`, `ENCARGADO_ALMACEN`
- **Body (`application/json`):**
  - `name`: `string` (obligatorio, único case-insensitive)
  - `description?`: `string | null`
  - `active?`: `boolean` (default `true`)
  - `items`: `Array<{ catalogId: UUIDv4, quantity: number }>` (mínimo 1 ítem, `quantity >= 1`, sin `catalogId` duplicados; todos los productos deben existir y estar `active: true`)
- **Respuesta Exitosa (`201 Created`):**
  ```json
  {
    "id": "uuid",
    "name": "Kit Laptop Básico",
    "description": "Funda 15.6\" + Mouse inalámbrico",
    "active": true,
    "createdAt": "2026-12-12T15:00:00.000Z",
    "updatedAt": "2026-12-12T15:00:00.000Z",
    "items": [
      {
        "id": "uuid",
        "catalogId": "uuid",
        "sku": "LOG-M170-GR",
        "brand": "Logitech",
        "model": "M170",
        "categoryName": "MOUSE",
        "isSerialized": false,
        "catalogActive": true,
        "quantity": 1
      }
    ]
  }
  ```
- **Códigos de Error:** `400 Bad Request`, `404 Not Found`, `409 Conflict` (nombre duplicado).

### 2. Listar Kits de Regalo (`GET /gift-kits`)
- **Roles Permitidos:** `ADMIN`, `ENCARGADO_ALMACEN`, `VENDEDOR`, `TECNICO`
- **Query Params:** `active` *(opcional, boolean)*, `search` *(opcional, string)*.
- **Ordenamiento:** Si se omite `active`, ordena activos arriba e inactivos abajo (`active: desc`, `name: asc`).
- **Respuesta Exitosa (`200 OK`):** `GiftKitResponseDto[]`.

### 3. Consultar Detalle de Kit de Regalo (`GET /gift-kits/:id`)
- **Roles Permitidos:** `ADMIN`, `ENCARGADO_ALMACEN`, `VENDEDOR`, `TECNICO`
- **Parámetros de Ruta:** `:id` (UUIDv4)
- **Respuesta Exitosa (`200 OK`):** `GiftKitResponseDto`.

### 4. Actualizar Kit de Regalo (`PATCH /gift-kits/:id`)
- **Roles Permitidos:** `ADMIN`, `ENCARGADO_ALMACEN`
- **Parámetros de Ruta:** `:id` (UUIDv4)
- **Body (`application/json`):** `{ "name"?: string, "description"?: string | null, "active"?: boolean, "items"?: Array<{ catalogId: UUIDv4, quantity: number }> }` (si se envía `items`, reemplaza atómicamente los ítems dentro de una transacción).
- **Respuesta Exitosa (`200 OK`):** `GiftKitResponseDto`.

---

## 6. Resumen Rápido de Rutas para Frontend

| Método | Endpoint | Roles Permitidos | Título / Acción en Frontend |
| :---: | :--- | :--- | :--- |
| **Auth & Core** | | | |
| `POST` | `/auth/login` | `Público` | Formulario de Login (retorna JWT y datos de ubicación) |
| `GET` | `/auth/me` | `ADMIN`, `ENCARGADO_ALMACEN`, `VENDEDOR`, `TECNICO` | **Mi Perfil Oficial**: Datos del usuario logueado con puesto asignado |
| `GET` | `/auth/profile` | `ADMIN`, `ENCARGADO_ALMACEN`, `VENDEDOR`, `TECNICO` | Alias compatible de `GET /auth/me` |
| `POST` | `/users` | `ADMIN` | Modal / Formulario de Nuevo Personal con asignación de puesto |
| `GET` | `/users` | `ADMIN`, `ENCARGADO_ALMACEN` | Tabla de Personal / Selector de vendedores con puestos asignados |
| `PATCH`| `/users/me` | `ADMIN`, `ENCARGADO_ALMACEN`, `VENDEDOR`, `TECNICO` | Actualizar datos propios (nombre, correo, clave) |
| `PATCH`| `/users/:id` | `ADMIN` | Editar Rol / Reasignar Puesto / Desactivar Usuario |
| `POST` | `/locations` | `ADMIN` | Crear Puesto o Almacén |
| `GET` | `/locations` | `ADMIN`, `ENCARGADO_ALMACEN`, `VENDEDOR`, `TECNICO` | Selectores de Ubicación / Stock |
| `PATCH`| `/locations/:id` | `ADMIN` | Renombrar o Desactivar Ubicación |
| `GET` | `/audit-logs` | `ADMIN` | Pantalla de Bitácora y Auditoría Global |
| **Fase 1.5: Empresas Remitentes / Facturadoras** | | | |
| `POST` | `/companies` | `ADMIN`, `ENCARGADO_ALMACEN` | Modal / Formulario de Nueva Empresa |
| `GET` | `/companies` | `ADMIN`, `ENCARGADO_ALMACEN`, `VENDEDOR`, `TECNICO` | Selectores y Lista de Empresas Remitentes |
| `PATCH`| `/companies/:id` | `ADMIN`, `ENCARGADO_ALMACEN` | Modificar Datos o Desactivar Empresa |
| **Fase 1: Categorías** | | | |
| `POST` | `/categories` | `ADMIN`, `ENCARGADO_ALMACEN` | Modal Crear Nueva Categoría |
| `GET` | `/categories` | `ADMIN`, `ENCARGADO_ALMACEN`, `VENDEDOR`, `TECNICO` | Selectores de Categoría y Lista de Filtros |
| `PATCH`| `/categories/:id` | `ADMIN`, `ENCARGADO_ALMACEN` | Editar o Desactivar Categoría |
| **Fase 1: Catálogo** | | | |
| `POST` | `/catalog` | `ADMIN`, `ENCARGADO_ALMACEN` | Formulario Alta de Producto Maestro |
| `GET` | `/catalog` | `ADMIN`, `ENCARGADO_ALMACEN`, `VENDEDOR`, `TECNICO` | Vista Catálogo Maestro con Stock agregado (`totalStock`, `centralStock`, `puestosStock`, `categoryName`) |
| `GET` | `/catalog/:id` | `ADMIN`, `ENCARGADO_ALMACEN`, `VENDEDOR`, `TECNICO` | Ficha Técnica con Stock consolidado y desglose por empresa |
| `PATCH`| `/catalog/:id` | `ADMIN`, `ENCARGADO_ALMACEN` | Edición completa de Ficha Técnica (`sku`, `isSerialized` con validación) y Soft Delete |
| **Fase 1.5: Inventario Unificado** | | | |
| `POST` | `/inventory/inbound` | `ADMIN`, `ENCARGADO_ALMACEN` | **Ingreso Unificado a Almacén Central** (con empresa y color) |
| `POST` | `/inventory/barcode-labels/by-model` | `ADMIN`, `ENCARGADO_ALMACEN`, `VENDEDOR`, `TECNICO` | Imprimir N etiquetas por Modelo (con `entryDate` desde `lastInboundAt` y `companyId` opcional) |
| **Fase 1: Hardware Items** | | | |
| `POST` | `/hardware-items/validate-serials` | `ADMIN`, `ENCARGADO_ALMACEN` | Validación en vivo al pistolear series en lote |
| `POST` | `/hardware-items/barcode-labels/batch` | `ADMIN`, `ENCARGADO_ALMACEN`, `VENDEDOR`, `TECNICO` | Cola de Impresión Térmica de Etiquetas 1D (con `entryDate`, `color`, empresa) |
| `POST` | `/hardware-items` | `ADMIN`, `ENCARGADO_ALMACEN` | Alta individual de equipo serializado con empresa y color |
| `GET` | `/hardware-items/scan/:code` | `ADMIN`, `ENCARGADO_ALMACEN`, `VENDEDOR`, `TECNICO` | **Scanner-First**: Detección rápida de N/S, color y empresa |
| `GET` | `/hardware-items/available-serials` | `ADMIN`, `ENCARGADO_ALMACEN`, `VENDEDOR`, `TECNICO` | Consultar series en stock para venta o despacho (filtro de empresa) |
| `GET` | `/hardware-items` | `ADMIN`, `ENCARGADO_ALMACEN`, `VENDEDOR`, `TECNICO` | Tabla de Inventario Físico Serializado (filtro de empresa) |
| `GET` | `/hardware-items/:id` | `ADMIN`, `ENCARGADO_ALMACEN`, `VENDEDOR`, `TECNICO` | Detalle del Hardware, color, empresa y ubicación |
| `GET` | `/hardware-items/:id/lifecycle` | `ADMIN`, `ENCARGADO_ALMACEN`, `VENDEDOR`, `TECNICO` | **Hoja de Vida (M6)**: Timeline de auditoría y movimientos |
| `GET` | `/hardware-items/:id/barcode-label` | `ADMIN`, `ENCARGADO_ALMACEN`, `VENDEDOR`, `TECNICO` | Impresión térmica de etiqueta 1D Code 128 (con `entryDate`, `color`, empresa) |
| `PATCH`| `/hardware-items/:id` | `ADMIN`, `ENCARGADO_ALMACEN` | Editar serie, color, empresa, precios, ubicación o estado (con sync atómica) |
| `PATCH`| `/hardware-items/:id/decommission` | `ADMIN`, `ENCARGADO_ALMACEN` | Dar de baja lógica |
| **Fase 1: Stock Cuantitativo** | | | |
| `POST` | `/quantity-stock/inbound` | `ADMIN`, `ENCARGADO_ALMACEN` | Entrada directa de existencias cuantitativas por empresa |
| `PATCH`| `/quantity-stock/adjust` | `ADMIN`, `ENCARGADO_ALMACEN` | Ajuste manual por inventario físico por empresa |
| `PATCH`| `/quantity-stock/:id` | `ADMIN`, `ENCARGADO_ALMACEN` | Editar precios o reasignar/fusionar empresa en stock por cantidad |
| `GET` | `/quantity-stock` | `ADMIN`, `ENCARGADO_ALMACEN`, `VENDEDOR`, `TECNICO` | Tabla de existencias no serializadas por empresa (con `lastInboundAt`) |
| **Fase 2: Logística Interna y Distribución de Almacén (M3)** | | | |
| `POST` | `/transfers/direct` | `ADMIN`, `ENCARGADO_ALMACEN` | **Traslado Directo Inmediato** (Almacén Central <-> Puesto) con empresa |
| `GET` | `/transfers` | `ADMIN`, `ENCARGADO_ALMACEN`, `VENDEDOR`, `TECNICO` | Tabla de Guías de Distribución con Filtros y Ámbito de Puesto |
| `GET` | `/transfers/:id` | `ADMIN`, `ENCARGADO_ALMACEN`, `VENDEDOR`, `TECNICO` | Detalle de Guía de Distribución por UUID o Código `TR-XXXXXX` |
| **Fase 3: Ventas, Garantías (POS) y Pases de Terceros (M2)** | | | |
| `GET` | `/sales/sellers` | `ADMIN`, `ENCARGADO_ALMACEN` | Selector de vendedores activos elegibles para el POS (`?locationId=` opcional) |
| `POST` | `/sales` | `ADMIN`, `ENCARGADO_ALMACEN` | Emitir venta presencial multi-ubicación (propios, regalos, upgrades y pases) |
| `GET` | `/sales` | `ADMIN`, `ENCARGADO_ALMACEN`, `VENDEDOR`, `TECNICO` | Listar ventas con búsqueda por comprobante, serie o cliente |
| `GET` | `/sales/third-party-passes` | `ADMIN`, `ENCARGADO_ALMACEN` | Bandeja de cuentas por pagar de pases de terceros |
| `PATCH` | `/sales/third-party-passes/:saleItemId/pay` | `ADMIN`, `ENCARGADO_ALMACEN` | Liquidar / marcar pase de tercero como pagado |
| `POST` | `/sales/warranties` | `ADMIN`, `ENCARGADO_ALMACEN` | Procesar garantía atómica en cualquiera de las 4 modalidades SUNAT-ready |
| `GET` | `/sales/warranties` | `ADMIN`, `ENCARGADO_ALMACEN`, `VENDEDOR`, `TECNICO` | Listar garantías registradas (`GAR-XXXXXX`) con ítems y documentos vinculados |
| `GET` | `/sales/warranties/:id/act` | `ADMIN`, `ENCARGADO_ALMACEN`, `VENDEDOR`, `TECNICO` | Acta de Garantía / Canje estructurada para impresión |
| `GET` | `/sales/warranties/pending-items` | `ADMIN`, `ENCARGADO_ALMACEN` | Bandeja unificada de productos en garantía (por venta e ingresos directos sin venta) |
| `PATCH` | `/sales/warranties/pending-items/:warrantyReturnItemId/resolve` | `ADMIN`, `ENCARGADO_ALMACEN` | Resolver producto en garantía proveniente de venta (`REINGRESO_STOCK` o `DE_BAJA`) |
| `PATCH` | `/sales/warranties/direct-items/:hardwareItemId/resolve` | `ADMIN`, `ENCARGADO_ALMACEN` | Resolver equipo serializado puesto manualmente en `EN_GARANTIA` sin venta |
| `GET` | `/sales/credit-notes` | `ADMIN`, `ENCARGADO_ALMACEN`, `VENDEDOR`, `TECNICO` | Listar Notas de Crédito Electrónicas (`BC01` / `FC01`) |
| `GET` | `/sales/credit-notes/:id/receipt` | `ADMIN`, `ENCARGADO_ALMACEN`, `VENDEDOR`, `TECNICO` | Nota de Crédito estructurada para impresión térmica SUNAT-ready |
| `GET` | `/sales/:id` | `ADMIN`, `ENCARGADO_ALMACEN`, `VENDEDOR`, `TECNICO` | Detalle completo de venta con `returnedQuantity` y `remainingQuantity` por ítem |
| `GET` | `/sales/:id/receipt` | `ADMIN`, `ENCARGADO_ALMACEN`, `VENDEDOR`, `TECNICO` | Comprobante SUNAT-ready para impresión térmica (incluye Transferencia Gratuita) |
| **Fase 3.1: Kits de Regalo (`Gift Kits`)** | | | |
| `POST` | `/gift-kits` | `ADMIN`, `ENCARGADO_ALMACEN` | Crear kit de regalo reutilizable con ítems del catálogo |
| `GET` | `/gift-kits` | `ADMIN`, `ENCARGADO_ALMACEN`, `VENDEDOR`, `TECNICO` | Listar kits de regalo con ítems expandidos (`?active=`, `?search=`) |
| `GET` | `/gift-kits/:id` | `ADMIN`, `ENCARGADO_ALMACEN`, `VENDEDOR`, `TECNICO` | Detalle de un kit de regalo por UUIDv4 |
| `PATCH` | `/gift-kits/:id` | `ADMIN`, `ENCARGADO_ALMACEN` | Editar nombre, descripción, estado o ítems del kit |

---

> [!NOTE]
> **Actualizado hasta: Fase 3.2 (Refactorización Integral de Garantías SUNAT-Ready, Notas de Crédito y Transferencias Gratuitas)**
> Este documento cubre exhaustivamente todos los contratos del Core (Fase 0), Inventario Multi-Empresa (Fase 1, 1.5 y 1.6), Logística Interna / Distribución de Almacén (Fase 2) y Ventas/Garantías POS (Fase 3). Los contratos de Servicio Técnico/Taller y Cierre de Caja serán incorporados en las fases subsecuentes.
