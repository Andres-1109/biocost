# Biocost

**Control de costos de producción para granjas acuícolas.** Biocost registra
cuánto cuesta y cuánto deja realmente cada ciclo productivo (un estanque,
desde la siembra hasta la cosecha). Cubre el dinero gastado en alevinos, mano
de obra y mantenimiento; el alimento y los químicos tomados de un inventario
compartido a su costo real FIFO; el conteo de peces vivos; las ventas; y la
utilidad y el margen al cerrar el ciclo. Es una aplicación web instalable que
sigue funcionando sin conexión en el estanque y sincroniza cuando vuelve la
señal.

> 🇬🇧 English version: [README.md](README.md)

---

## Por qué existe

Las granjas piscícolas pequeñas y medianas suelen llevar sus números en papel
o en una hoja de cálculo. El alimento se compra al por mayor para varios
estanques a la vez y a precios que cambian, así que "¿cuánto me costó este
estanque?" termina siendo una estimación. Biocost lo responde con exactitud:

- **Costo real por ciclo.** El alimento y los químicos entran al inventario
  de la empresa al comprarse. A cada estanque solo se le carga lo que
  consume, al precio de los lotes de los que realmente salió (FIFO / PEPS),
  no a un promedio.
- **Historial de precios.** Muestra cuánto se pagó por kg de alimento, por
  alevino o por unidad de trabajo, por proveedor y por fecha, para saber
  quién vende más barato.
- **Pensado para el campo.** El operario registra ventas y gastos desde el
  celular en el estanque, incluso sin conexión. El administrador ve los
  números, la auditoría y cualquier registro offline que el servidor haya
  tenido que rechazar.
- **Multiempresa desde el primer día.** Una cuenta puede trabajar para
  varias granjas con un rol distinto en cada una, y los datos de cada
  empresa están aislados.

El primer usuario en producción es **"La Bendición"** (Tasajera, Magdalena,
Colombia). El proyecto nació como proyecto productivo del SENA, pero está
diseñado y construido como un producto que se puede vender a otros
productores acuícolas.

## Funcionalidades

| Área | Qué hace |
|---|---|
| Cuentas y empresas | Registro de la empresa y su administrador. Invitación de operarios. Un usuario puede pertenecer a varias empresas, con un rol definido en cada una. Se puede cambiar de empresa en plena sesión, cambiar o restablecer la contraseña, y el administrador puede revocar sesiones. |
| Fincas y ciclos | Fincas y sus ciclos productivos. Al cerrar un ciclo (ACTIVO → CERRADO, sin vuelta atrás) se congela un resumen financiero: ingresos, egresos, utilidad neta y margen. Los ciclos se pueden comparar lado a lado. |
| Transacciones | Un solo formulario que se adapta a la categoría: compras de insumos, alevinos, mano de obra, mantenimiento, servicios, transporte, venta de pescado y más. Cada categoría tiene sus campos obligatorios y sus efectos. Se pueden adjuntar facturas. Solo el administrador puede editar o eliminar. |
| Inventario | Lotes de compra, consumo FIFO por ciclo, ajustes manuales con motivo obligatorio y alertas de stock bajo. |
| Existencia de peces | Conteo en vivo por ciclo y especie. Sube con los alevinos y baja con las ventas y las pérdidas, y nunca puede quedar negativo. |
| Catálogos | Proveedores, insumos, especies y tipos de servicio, con búsqueda tolerante a errores de escritura, sin duplicados y con opción de "crear nuevo" en el mismo formulario. |
| Dashboard y reportes | KPI (utilidad neta, margen, costo por ciclo, costo por kg), gráficas de ingresos y egresos, y exportación por ciclo a PDF (con membrete de la empresa) y Excel. |
| PWA offline | Aplicación instalable. Guarda en caché las últimas consultas. Las transacciones creadas sin conexión quedan en cola y se sincronizan sin duplicarse. Los registros rechazados porque su ciclo se cerró se conservan y se muestran al operario y al administrador. |
| Auditoría | Toda creación, edición, eliminación y ajuste, con valores antes y después. El administrador puede filtrarla por usuario, entidad, acción y fecha. |

---

## Arquitectura

### Monorepo

```
biocost/
├── apps/
│   ├── backend/      # NestJS + Express + TypeORM (API REST)
│   └── frontend/     # Next.js PWA
├── docker-compose.yml  # PostgreSQL local
├── README.md / README.es.md
├── INSTRUCTIONS.md / STAGES.md / GIT_GUIDE.md
```

### Backend: arquitectura modular estándar de NestJS

Biocost usa la **arquitectura modular estándar de NestJS**:
**Controlador → Servicio → Repositorio (TypeORM)**, con un módulo por área
de negocio (`auth`, `companies`, `farms`, `cycles`, `transactions`,
`inventory`, `fish-stock`, `catalogs`, `dashboard`, `audit-log`,
`file-storage`, `email`, …). Las piezas transversales viven en `common/`:
- guards: `JwtAuthGuard`, `MembershipGuard` y `RolesGuard`;
- decoradores;
- un interceptor de respuesta y un filtro de excepciones que dan a todos los
  endpoints un formato de respuesta uniforme;
- utilidades compartidas.

A propósito **no** es Clean Architecture. El dueño del proyecto lo eligió
explícitamente.

**Ventajas**
- Rápida de construir e iterar. Esto importa para un solo desarrollador que
  entrega 33 historias de usuario en seis sprints.
- Poca ceremonia. La inyección de dependencias de Nest, sus decoradores y los
  repositorios de TypeORM cubren casi todo sin capas de abstracción extra.
- Fácil incorporación. Cualquier desarrollador NestJS reconoce la estructura
  de inmediato, lo que importa si el producto crece y llega un equipo.
- Los repositorios de TypeORM ya separan la lógica de negocio (servicios) de
  la persistencia lo suficiente para este dominio.

**Desventajas**
- Los servicios usan directamente las API de TypeORM. Cambiar de ORM
  obligaría a tocar todos los servicios, no solo una capa de persistencia.
- Nada en la estructura impide que reglas de negocio y detalles de
  persistencia se mezclen dentro de un servicio. Mantenerlos separados exige
  disciplina.
- Es menos adecuada para dominios muy grandes con muchas reglas en tensión.

**Por qué es la elección correcta.** Las capas extra de Clean Architecture
(puertos y adaptadores, un dominio independiente del framework) compensan en
dos casos: cuando cambiar la infraestructura es algo probable a corto plazo,
o cuando el dominio es tan grande que necesita aislamiento estricto. Aquí no
se da ninguno. El stack (NestJS + TypeORM + PostgreSQL) está definido para
el futuro previsible, hay un solo desarrollador con plazos reales, y el
dominio es real pero de complejidad moderada. La arquitectura modular
estándar da la misma mantenibilidad práctica con mucha menos sobrecarga. Es
una elección deliberada para estas condiciones, no un atajo.

### Decisiones de diseño clave

- **Multiempresa por membresía.** El token de acceso de un usuario está
  ligado a una membresía `{ userId, membershipId, companyId, role }`. Toda
  consulta se filtra por ese `companyId`, y nunca se confía en un
  `companyId` enviado por el cliente.
- **Compra ≠ consumo.**
  - Comprar alimento o químicos es una compra a nivel de empresa, sin ciclo.
    Abre un lote y sube el stock.
  - Consumirlos es una acción aparte, no financiera y ligada a un ciclo. Su
    costo se calcula con FIFO entre los lotes.
  - Los egresos del ciclo incluyen ese costo FIFO, nunca los montos brutos
    de compra.
- **Dinero exacto.** Todos los montos se calculan con aritmética entera
  sobre decimales escalados, así que no hay errores de punto flotante.
- **Concurrencia.** Los bloqueos de fila y las actualizaciones condicionales
  impiden que dos consumos saquen del mismo lote, que una venta se cruce con
  el cierre de un ciclo y que la existencia de peces quede negativa. Una
  restricción `CHECK` en la base de datos respalda la regla del stock.

---

## Stack tecnológico

| Capa | Tecnología |
|---|---|
| Backend | NestJS 12 (Express), TypeORM, PostgreSQL 16, class-validator, Joi (validación del entorno) |
| Autenticación | Token de acceso JWT (15 min) + token de refresco (7 días, cookie httpOnly, guardado con hash para poder revocarlo); bcrypt |
| Seguridad | Límite de intentos respaldado en PostgreSQL, AES-256-GCM para campos sensibles (NIT de la empresa) |
| Archivos | Backblaze B2 (API compatible con S3), bucket privado, URL firmadas para subir y descargar |
| Correo | Resend |
| Reportes | @react-pdf/renderer (PDF), exceljs (Excel) |
| Frontend | Next.js 16, React 19, Tailwind CSS 4, shadcn/ui, Framer Motion, TanStack Query, Axios, Zod, Recharts |
| Offline | Service worker (Workbox), Dexie.js (IndexedDB) |
| Pruebas | Vitest (unitarias + e2e), Supertest |
| Base de datos local | Docker Compose |

## Prerrequisitos

- **Node.js 20.9+** (desarrollado con Node 24) y **npm 10+**
- **Docker** con Docker Compose (PostgreSQL local)
- Opcional: un bucket de Backblaze B2 y una API key de Resend. Sin ellos la
  aplicación igual corre en local: las subidas de archivos responden con un
  error claro de "almacenamiento no configurado", y los correos (recuperación
  de contraseña) se escriben en el log del backend.

## Instalación local

```bash
# 1. Instalar dependencias (workspaces de npm: ambas apps a la vez)
git clone https://github.com/Andres-1109/biocost.git
cd biocost
npm install

# 2. Archivos de entorno
cp apps/backend/.env.example apps/backend/.env
cp apps/frontend/.env.example apps/frontend/.env.local
# Define ENCRYPTION_KEY en apps/backend/.env:
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"

# 3. Levantar PostgreSQL
docker compose up -d
# Si el puerto 5432 ya está ocupado, crea un .env en la raíz con DB_PORT=5433
# y pon también DB_PORT=5433 en apps/backend/.env.

# 4. Cargar los datos de demostración (también aplica las migraciones)
npm run seed

# 5. Correr ambas apps (dos terminales)
npm run dev:backend    # http://localhost:3001  (GET /health → ok)
npm run dev:frontend   # http://localhost:3000
```

Las migraciones de la base de datos se aplican solas al arrancar el backend.

## Variables de entorno

**Backend**: `apps/backend/.env` (plantilla: `apps/backend/.env.example`).

| Variable | Uso |
|---|---|
| `NODE_ENV` | `development` / `production` / `test`. En producción, las claves de almacenamiento y correo pasan a ser obligatorias. |
| `PORT` | Puerto de la API (por defecto `3001`) |
| `DB_HOST`, `DB_PORT`, `DB_USERNAME`, `DB_PASSWORD`, `DB_NAME` | Conexión a PostgreSQL |
| `DB_SSL` | `true` para Neon |
| `JWT_ACCESS_SECRET`, `JWT_ACCESS_EXPIRES_IN` | Token de acceso (por defecto `15m`) |
| `JWT_REFRESH_SECRET`, `JWT_REFRESH_EXPIRES_IN` | Token de refresco (por defecto `7d`) |
| `ENCRYPTION_KEY` | 32 bytes aleatorios (base64 o hex) para AES-256-GCM |
| `STORAGE_ENDPOINT`, `STORAGE_REGION`, `STORAGE_BUCKET_NAME` | Bucket compatible con S3 (Backblaze B2) |
| `STORAGE_ACCESS_KEY_ID`, `STORAGE_SECRET_ACCESS_KEY` | Credenciales del bucket |
| `RESEND_API_KEY`, `EMAIL_FROM` | Correo transaccional |
| `FRONTEND_URL` | Origen permitido por CORS; también se usa para armar el enlace de recuperación de contraseña |

**Frontend**: `apps/frontend/.env.local` (plantilla: `apps/frontend/.env.example`).

| Variable | Uso |
|---|---|
| `NEXT_PUBLIC_API_URL` | URL base del backend, p. ej. `http://localhost:3001` |

## Datos de demostración (seed)

```bash
npm run seed      # desde la raíz del repositorio (o desde apps/backend)
```

El seed construye **"Piscícola La Bendición (Demo)"** a través de los propios
servicios de la aplicación, así que cada efecto es el real. Es
**idempotente**: ejecutarlo otra vez no crea nada. Incluye:
- una finca y dos ciclos (uno cerrado con su historia completa y uno
  activo);
- transacciones de las 11 categorías;
- consumo FIFO que abarca varios lotes;
- existencia y pérdidas de peces;
- un ajuste manual;
- insumos en alerta de stock bajo;
- entradas de auditoría.

### Credenciales de prueba

| Rol | Correo | Contraseña |
|---|---|---|
| Administrador | `admin@demo.com` | `Demo1234` |
| Operario | `operador@demo.com` | `Demo1234` |

## Cómo correr las pruebas

```bash
cd apps/backend
npm test            # unitarias: persistencia simulada, no necesitan base de datos
npm run test:e2e    # e2e: HTTP real + PostgreSQL (Docker debe estar corriendo)
npm run test:cov    # unitarias con cobertura
```

- Las pruebas **e2e** crean desde cero una base de datos aparte,
  `biocost_test`, y aplican todas las migraciones, así que nunca tocan los
  datos de desarrollo.
- Las pruebas **unitarias** cubren las reglas que más fácilmente se rompen
  sin que nadie lo note:
  - transiciones de estado del ciclo (CERRADO no tiene vuelta atrás);
  - la fórmula de cierre (entra el costo FIFO, no las compras brutas);
  - compra vs. consumo vs. ajuste;
  - el orden FIFO de los lotes y el costeo entre varios lotes;
  - que la existencia de peces nunca quede negativa;
  - el aislamiento entre empresas;
  - la idempotencia de la sincronización offline;
  - el límite de intentos de inicio de sesión (5 fallos bloquean el sexto
    intento).

El lint y el build de ambas apps se corren desde la raíz con `npm run lint`
y `npm run build`.

---

## Despliegue

| Pieza | Servicio | Notas |
|---|---|---|
| Frontend | **Vercel** | Directorio raíz `apps/frontend`; define `NEXT_PUBLIC_API_URL` con la URL de Render. HTTPS por defecto. |
| Backend | **Render** (web service) | Build: `npm ci && npm run build -w backend`. Inicio: `npm run start:prod -w backend`. Define `NODE_ENV=production`, `FRONTEND_URL` = la URL de Vercel, y todas las variables anteriores. Las migraciones corren al arrancar. |
| Base de datos | **Neon** (PostgreSQL 16 serverless) | Usa el host y las credenciales de Neon en `DB_*` y pon `DB_SSL=true`. Corre el seed una sola vez, y solo si quieres datos de demostración. |
| Archivos | **Backblaze B2** | Bucket **privado**. En la base de datos solo se guardan las claves de los objetos. Las lecturas usan URL firmadas que vencen en minutos. Agrega una regla CORS que permita `PUT` desde el dominio de Vercel, porque el navegador sube los archivos directamente. |
| Correo | **Resend** | Verifica un dominio de envío y usa `EMAIL_FROM` sobre él. `onboarding@resend.dev` solo entrega al dueño de la cuenta. |

En producción la cookie de refresco es `Secure; SameSite=None`, así que la
API debe servirse por HTTPS (Render lo hace por defecto).

### Arranque en frío en el plan gratuito de Render

El plan gratuito de Render **duerme el backend tras unos 15 minutos sin
tráfico**, y la primera petición después tarda **entre 30 y 60 segundos**.
Es el comportamiento esperado, no un error. La aplicación lo absorbe así:

- **En toda llamada a la API:** 60 segundos de espera con un reintento
  automático. Después de unos 2,5 segundos aparece un indicador de carga (el
  pez saltando), para que un arranque en frío nunca parezca una pantalla
  congelada.
- **En la sincronización offline:**
  1. Antes de vaciar la cola offline, la app envía un `GET /health` de
     calentamiento con 90 segundos de espera.
  2. Solo después envía las transacciones en cola.
  3. Un registro que falla se reintenta con espera exponencial (5 s, 15 s,
     30 s, … hasta 5 minutos) sin bloquear el resto de la cola.

Si evalúas la aplicación desplegada, el primer clic después de una pausa
puede tardar. Los siguientes son rápidos.

---

## Resumen de la API

Todos los endpoints, salvo los marcados como *público*, requieren
`Authorization: Bearer <token de acceso>`, y todos quedan limitados a la
empresa del token. Las respuestas exitosas tienen la forma
`{ success, data, timestamp }`. Los errores tienen la forma
`{ success: false, message, statusCode, path, timestamp }`. En la columna
Rol, *Admin* significa solo administrador, y *cualquiera* significa
administrador u operario.

| Método | Ruta | Rol | Para qué |
|---|---|---|---|
| GET | `/health` | público | Verificación de vida / ping de calentamiento |
| POST | `/auth/register` | público | Crea usuario + empresa + membresía de administrador |
| POST | `/auth/login` | público | Inicio de sesión, con límite de intentos. Devuelve una sesión, o la lista de membresías para elegir |
| POST | `/auth/select-membership` | token de selección / cualquiera | Elegir o cambiar la empresa activa |
| POST | `/auth/refresh` | público (cookie) | Rota el token de refresco, conservando la misma empresa |
| POST | `/auth/logout` | público (cookie) | Revoca la sesión |
| GET | `/auth/me` | cualquiera | Usuario y membresía actuales |
| POST | `/auth/forgot-password`, `/auth/reset-password` | público | Enlace de un solo uso (30 min, máx. 3 cada 15 min) |
| PATCH | `/auth/change-password` | cualquiera | Cambia la contraseña; revoca las demás sesiones del usuario |
| GET, POST | `/memberships` | Admin | Listar / invitar operarios |
| PATCH | `/memberships/:id/deactivate`, `/memberships/:id/dashboard-access` | Admin | Desactivar un miembro; activar o quitar el acceso al dashboard |
| POST | `/memberships/:id/revoke-sessions` | Admin | Cerrar la sesión de un miembro en todos sus dispositivos |
| GET / PATCH | `/companies/me` | cualquiera / Admin | Perfil de la empresa (NIT cifrado, logo) |
| POST | `/files/presign` | cualquiera | URL firmada de subida (logo, factura) |
| GET, POST, PATCH | `/farms`, `/farms/:id`, `/farms/:id/deactivate` | lectura: cualquiera; escritura: Admin | Fincas. No se pueden desactivar mientras tengan un ciclo activo |
| GET, POST | `/cycles`, `/cycles/:id` | cualquiera | Listar (ordenable, filtrable) / crear ciclos |
| PATCH | `/cycles/:id/close` | Admin | Cierra un ciclo y guarda su resumen financiero |
| GET, POST | `/cycles/:cycleId/consumo-insumo` | cualquiera | Consumo FIFO de insumos de un ciclo |
| GET | `/cycles/:cycleId/peces`, `/cycles/:cycleId/perdidas-peces` | cualquiera | Existencia y pérdidas de peces |
| POST | `/cycles/:cycleId/perdida-pez` | cualquiera | Registra mortalidad o pérdida |
| GET, POST | `/transactions`, `/transactions/:id` | cualquiera | Listar (filtros) / crear. También es el endpoint de sincronización offline (`offlineUuid`) |
| PATCH, DELETE | `/transactions/:id` | Admin | Editar / eliminar, revirtiendo sus efectos con exactitud |
| GET | `/offline-rejections` | Admin | Registros offline que el servidor rechazó |
| GET, POST, PATCH | `/insumos`, `/insumos/search`, `/insumos/:id`, `/insumos/:id/(de)activate` | lectura/creación: cualquiera; edición: Admin | Catálogo de insumos |
| GET | `/inventario`, `/insumos/:id/movimientos` | cualquiera | Niveles de stock con alerta de stock bajo; historial de movimientos |
| POST | `/insumos/:id/adjust` | Admin | Ajuste manual de stock (motivo obligatorio) |
| GET | `/insumos/:id/price-history` | Admin | Precio por lote a lo largo del tiempo |
| GET, POST, PATCH | `/proveedores`, `/especies`, `/tipos-servicio` (`/search`, `/:id`, `/:id/(de)activate`) | lectura/creación: cualquiera; edición: Admin | Catálogos |
| GET | `/especies/:id/price-history`, `/tipos-servicio/:id/price-history` | Admin | Precio por alevino y por unidad de trabajo |
| GET | `/dashboard/kpis` | Admin, u operario con acceso al dashboard | KPI y series de las gráficas |
| GET | `/cycles/:id/export/pdf`, `/cycles/:id/export/excel` | Admin, u operario con acceso al dashboard | Reporte del ciclo |
| GET | `/audit-log` | Admin | Auditoría, filtrable y paginada |

---

## Documentos del proyecto

- [`INSTRUCTIONS.md`](INSTRUCTIONS.md): reglas de negocio, modelo de
  seguridad y convenciones.
- [`STAGES.md`](STAGES.md): el plan de construcción, etapa por etapa.
- [`GIT_GUIDE.md`](GIT_GUIDE.md): historial de ramas, commits y merges de
  cada etapa.
