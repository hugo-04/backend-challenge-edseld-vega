# Backend de cupos limitados

Backend en **Node.js + TypeScript (NestJS)** para promociones con N cupos. Cada cupo se confirma con un
proveedor externo lento (2 a 8 s) y poco confiable. El sistema responde al usuario en milisegundos,
**nunca asigna más cupos que el total** (incluso tras un reinicio) y sigue funcionando aunque el proveedor
esté lento o caído.

- **Contract-first:** la API se define primero en [`contracts/cupos-api.yaml`](contracts/cupos-api.yaml) (OpenAPI 3.0).
  El código se genera y valida a partir de ese archivo.
- **Arquitectura hexagonal** (puertos y adaptadores) con capas separadas por carpeta y dependencias que apuntan
  hacia el dominio.
- **Resiliencia con una librería probada** ([cockatiel](https://github.com/connor4312/cockatiel)): circuit breaker,
  bulkhead y timeout.

## Cómo levantarlo

Requisitos: Docker 24 o superior.

```bash
# 1. Una sola vez: cargar la imagen del proveedor (ver PROVIDER_README.md del sandbox)
docker load -i provider-image.tar

# 2. Levantar todo (proveedor, Postgres y backend)
docker compose up --build
```

| Qué | Dónde |
|---|---|
| API | <http://localhost:3000> |
| Swagger / OpenAPI (servido desde el contrato, con ejemplos) | http://localhost:3000/docs (JSON en `/docs/openapi.json`) |
| Frontend mínimo | http://localhost:3000/ |
| Salud (API) | http://localhost:3000/health |
| Proveedor | <http://localhost:9000> |

### Prueba rápida

```bash
# Crear una promoción de 2 cupos vigente por 1 hora
PROMO=$(curl -s -X POST localhost:3000/promotions -H 'Content-Type: application/json' \
  -d "{\"name\":\"Demo\",\"totalSlots\":2,\"endsAt\":\"$(date -u -d '+1 hour' +%FT%TZ)\"}" | jq -r .id)

# Reclamar (responde al instante: PENDING si obtuvo cupo, WAITING si quedó en espera)
curl -s -X POST localhost:3000/promotions/$PROMO/claims -H 'Content-Type: application/json' -d '{"userId":"u-1"}'

# Consultar el reclamo y el reporte
curl -s localhost:3000/claims/<id>
curl -s localhost:3000/promotions/$PROMO/report
```

En macOS, `date -v+1H -u +%FT%TZ` en lugar de `date -u -d '+1 hour' ...`.

Para ver la cuarentena y la reasignación sin esperar 10 minutos: `QUARANTINE_SECONDS=20 docker compose up --build`.

## API

El contrato completo, con esquemas y ejemplos, está en [`contracts/cupos-api.yaml`](contracts/cupos-api.yaml).

| Método | Ruta | operationId | Para qué |
|---|---|---|---|
| POST | `/promotions` | `createPromotion` | Crear promoción con `totalSlots`, `endsAt` y opcional `startsAt` |
| GET | `/promotions/{promotionId}` | `getPromotion` | Ver la promoción y si está vigente |
| GET | `/promotions/{promotionId}/report` | `getPromotionReport` | Confirmados, pendientes (y cuántos reasignados), en espera, fallidos y cupos en cuarentena |
| POST | `/promotions/{promotionId}/claims` | `createClaim` | Reclamar con `{ "userId": "..." }`. 201 si es nuevo, 200 si la persona ya tenía un reclamo (idempotente), 409 si la promoción no está vigente |
| GET | `/claims/{claimId}` | `getClaim` | Estado: `PENDING`, `CONFIRMED`, `WAITING` (con su posición) o `FAILED` (con el motivo) |
| GET | `/claims/{claimId}/events` | `streamClaimEvents` | El mismo estado en vivo por Server-Sent Events (lo usa el frontend) |
| GET | `/health` | `getHealth` | Base de datos y estado del circuit breaker |

Todos los errores tienen la misma forma (esquema `Error` del contrato):

```json
{ "error": "VALIDATION_ERROR", "message": "La petición no cumple el contrato",
  "details": [{ "path": "/body/totalSlots", "message": "must be >= 1" }] }
```

| Código | `error` |
|---|---|
| 400 | `VALIDATION_ERROR` (no cumple el contrato), `INVALID_JSON`, `INVALID_PROMOTION_WINDOW` |
| 404 | `PROMOTION_NOT_FOUND`, `CLAIM_NOT_FOUND`, `NOT_FOUND` (ruta inexistente) |
| 409 | `PROMOTION_NOT_STARTED`, `PROMOTION_ENDED` |
| 503 | `DATABASE_UNAVAILABLE` (en `/health`) |

## Contract-first

El contrato se escribe **antes** que el código y es la única fuente de verdad de la API:

```
contracts/cupos-api.yaml ──┬─▶ npm run contract:generate ─▶ src/presentation/http/contract/cupos-api.generated.ts
                           │                                (tipos de cuerpos y respuestas que usan los controladores)
                           ├─▶ express-openapi-validator  ─▶ valida CADA petición antes de llegar a un controlador
                           │                                (y en pruebas, también cada respuesta)
                           └─▶ /docs                      ─▶ Swagger UI se sirve desde este mismo archivo
```

- **No hay decoradores de Swagger ni `class-validator` en el código.** La validación sale del contrato
  (tipos, formatos `uuid` y `date-time`, rangos, `additionalProperties: false`). Así el contrato y el código no
  pueden desalinearse.
- **Los tipos se generan, no se escriben.** Si el contrato cambia y los controladores no, `tsc` falla.
  `npm run contract:check` (pensado para CI) falla si los tipos generados no corresponden al contrato actual.
- **Las pruebas de integración validan las respuestas** (`OPENAPI_VALIDATE_RESPONSES=true`). Una respuesta que se
  salga del contrato da 500 `RESPONSE_CONTRACT_VIOLATION` y la prueba falla.
- Un test compara en ambos sentidos los `operationId` del contrato con las rutas de los controladores
  (`test/unit/presentation/contract-routes.spec.ts`).
- **El contrato del proveedor también se consume contract-first.** `contracts/provider-api.yaml` es una copia sin
  cambios de su `api_provider.yaml`, y de ahí se generan los tipos que usa el cliente HTTP
  (`src/infrastructure/provider/contract/provider-api.generated.ts`).

Para cambiar la API: editar `contracts/cupos-api.yaml` → `npm run contract:generate` → ajustar el código hasta que
`tsc` y las pruebas pasen.

## Arquitectura

La idea central es **separar reservar de confirmar**:

- **Reservar** es local, rápido y atómico. Lo decide Postgres en una transacción de milisegundos.
  Aquí se garantiza que nunca haya más de N cupos ocupados.
- **Confirmar** es lento y externo. Lo hace una tarea en segundo plano. El usuario nunca espera al proveedor.

```
                 ┌────────────────────────────┐        ┌────────────────────────────┐
 usuario ───────▶│ backend (NestJS)           │───────▶│          Postgres          │
         ◀───────│  · API: reclamar (ms)      │        │ promotions · slots · claims│
                 │  · Tareas en segundo plano │◀───────│                            │
                 └──────────────┬─────────────┘        └────────────────────────────┘
                                │ ConfirmationDispatcherJob (cockatiel: bulkhead + breaker + timeout)
                                ▼
                          proveedor :9000 (2 a 8 s, falla)
```

En `docker compose` corre **un solo proceso** (`APP_ROLE=all`): atiende la API y ejecuta las dos tareas,
`ConfirmationDispatcherJob` (confirma los `PENDING`) y `SlotMaintenanceJob` (vigencia, fin de cuarentena y FIFO).
La respuesta al usuario no espera al proveedor, porque las llamadas son asíncronas y ocurren fuera de la petición.

Con la carga del enunciado basta un proceso y es menos que operar. Lo que se cede es aislamiento: si el proceso cae,
se detienen a la vez la API y las confirmaciones (al volver se retoman desde Postgres). Si hiciera falta separarlos,
la misma imagen se puede levantar dos veces con `APP_ROLE=api` y `APP_ROLE=worker`, sin cambiar código.

### Capas (hexagonal)

```
              presentation  ──▶  application  ──▶  domain
  (HTTP, jobs: adaptadores      (casos de uso     (entidades, reglas,
       de entrada)               + puertos)        errores)
                                     ▲
              infrastructure ────────┘
  (Postgres, proveedor HTTP, cockatiel: adaptadores de salida que implementan los puertos)

              bootstrap: composition root, el único lugar que conoce todas las capas
```

| Carpeta | Responsabilidad | Puede depender de |
|---|---|---|
| `src/domain/` | Entidades (`Promotion`, `Claim`), value objects (`PromotionWindow`), reglas ("¿acepta reclamos ahora?") y errores de negocio. Sin frameworks. | nada |
| `src/application/ports/` | Puertos: lo que los casos de uso necesitan del exterior (`ClaimRepository`, `ConfirmationQueue`, `ConfirmationProvider`, `Clock`, ...). Son clases abstractas para que sirvan también como token de inyección. | domain |
| `src/application/use-cases/` | Un caso de uso por clase (`ClaimSlotUseCase`, `ConfirmClaimUseCase`, `RunSlotMaintenanceUseCase`, ...). Clases simples, sin decoradores de Nest. | domain, ports |
| `src/application/policies/` | Políticas intercambiables (`RetryPolicy`). | ports |
| `src/infrastructure/persistence/` | Adaptadores Postgres de los puertos: modelos ORM, repositorios (TypeORM + SQL nativo solo en lo concurrente), mapper ORM ↔ dominio y migraciones. | application, domain |
| `src/infrastructure/provider/` | Cliente HTTP del proveedor (tipos generados de su contrato) y el decorador de resiliencia con cockatiel. | application |
| `src/infrastructure/resilience/` | Backoff exponencial con jitter (generador de cockatiel). | application |
| `src/infrastructure/config/` | Variables de entorno tipadas y validadas al arrancar. | — |
| `src/presentation/http/` | Adaptador de entrada HTTP: tipos generados del contrato, validación OpenAPI, controladores delgados, mappers dominio → contrato y filtro de errores → HTTP. | application, domain |
| `src/presentation/jobs/` | Adaptadores de entrada disparados por tiempo: dispatcher de confirmaciones y mantenimiento de cupos. | application |
| `src/bootstrap/` | Composition root: arma los casos de uso con `useFactory` e inyecta los adaptadores detrás de sus puertos. | todas |

`domain/` y `application/` no importan Nest, TypeORM, Express ni cockatiel: se pueden probar sin base de datos ni
servidor, y cambiar Postgres o el proveedor no toca ningún caso de uso.

### SOLID

Cada principio con el archivo donde se puede comprobar.

**S — Responsabilidad única.** Cada clase tiene un solo motivo para cambiar.
- Un caso de uso por clase: [`ClaimSlotUseCase`](src/application/use-cases/claims/claim-slot.use-case.ts) reserva, [`ConfirmClaimUseCase`](src/application/use-cases/confirmation/confirm-claim.use-case.ts) confirma.
- [`HttpConfirmationProvider`](src/infrastructure/provider/http-confirmation-provider.ts) solo traduce HTTP; los reintentos y el breaker están en [`ResilientConfirmationProvider`](src/infrastructure/provider/resilient-confirmation-provider.ts).

**O — Abierto/cerrado.** Se extiende agregando código, sin reescribir la lógica que ya existe.
- [`ConfirmClaimUseCase`](src/application/use-cases/confirmation/confirm-claim.use-case.ts) no tiene `if` por cada resultado: busca el handler en un mapa. Los handlers están en [`outcome-handlers.ts`](src/application/use-cases/confirmation/outcome-handlers.ts) y se registran en [`use-cases.module.ts`](src/bootstrap/use-cases.module.ts).
- [`domain-error-status.registry.ts`](src/presentation/http/filters/domain-error-status.registry.ts) asigna el código HTTP por clase base: un error nuevo que extienda `EntityNotFoundError` responde 404 sin tocar el filtro.

**L — Sustitución de Liskov.** Quien usa un puerto no distingue qué implementación recibe.
- Las pruebas reemplazan los adaptadores de Postgres y del proveedor por los de [`fakes.ts`](test/unit/application/fakes.ts), sin cambiar los casos de uso.
- El contrato de [`ConfirmationProvider`](src/application/ports/confirmation-provider.ts) incluye el comportamiento: `confirm` nunca lanza, toda falla es un `ProviderOutcome`.

**I — Segregación de interfaces.** Puertos pequeños, separados según quién los usa.
- [`ClaimRepository`](src/application/ports/claim.repository.ts) (la persona), [`ConfirmationQueue`](src/application/ports/confirmation-queue.ts) (el worker) y [`SlotLifecycleRepository`](src/application/ports/slot-lifecycle.repository.ts) (el mantenimiento).
- [`promotion.repository.ts`](src/application/ports/promotion.repository.ts) separa `PromotionRepository` (promociones) de `PromotionReportReader` (reporte).

**D — Inversión de dependencias.** El núcleo define lo que necesita y la infraestructura lo implementa.
- `src/domain` y `src/application` no importan NestJS, TypeORM ni cockatiel.
- Los casos de uso reciben puertos abstractos; [`use-cases.module.ts`](src/bootstrap/use-cases.module.ts) y los módulos de infraestructura deciden la implementación.

### Patrones de diseño

| Patrón | Dónde verlo | Qué resuelve |
|---|---|---|
| Puertos y adaptadores | [`ports/`](src/application/ports) y [`infrastructure/`](src/infrastructure) | El núcleo no depende de la base de datos, HTTP ni el framework |
| Repository | [`repositories/`](src/infrastructure/persistence/repositories) | La persistencia queda detrás de un puerto |
| Data Mapper | [`persistence.mapper.ts`](src/infrastructure/persistence/mapping/persistence.mapper.ts), [`http.mapper.ts`](src/presentation/http/mappers/http.mapper.ts) | Separa modelo ORM, dominio y DTO del contrato |
| Adapter | [`http-confirmation-provider.ts`](src/infrastructure/provider/http-confirmation-provider.ts) | Convierte las respuestas HTTP del proveedor en un `ProviderOutcome` |
| Decorator (por composición) | [`resilient-confirmation-provider.ts`](src/infrastructure/provider/resilient-confirmation-provider.ts) | Envuelve al cliente HTTP y le agrega bulkhead, circuit breaker y timeout. No es un Decorator estricto: solo el envoltorio implementa el puerto completo |
| Strategy | [`outcome-handlers.ts`](src/application/use-cases/confirmation/outcome-handlers.ts), [`retry-policy.ts`](src/application/policies/retry-policy.ts) | Un comportamiento por resultado; el backoff se puede cambiar |
| Factory Method | [`promotion.ts`](src/domain/promotion/promotion.ts) (`create`, `restore`) | `create` valida las reglas; `restore` reconstruye lo ya guardado |
| Value Object | [`promotion-window.ts`](src/domain/promotion/promotion-window.ts) | La vigencia es inmutable y no puede crearse inválida |
| Composition Root | [`bootstrap/`](src/bootstrap) | Arma los casos de uso con `useFactory` |
| Tabla como cola con arriendo | [`postgres-confirmation.queue.ts`](src/infrastructure/persistence/repositories/postgres-confirmation.queue.ts) | Cola durable: si un proceso muere, otro retoma el trabajo |

### Persistencia: ORM + SQL nativo

Regla del proyecto: **TypeORM por defecto; SQL nativo solo cuando la garantía de concurrencia depende de una
sentencia atómica que el ORM no puede expresar.** Cada SQL nativo está en una constante con nombre y un comentario
que explica por qué.

| Con TypeORM (Repository / QueryBuilder) | Con SQL nativo, y por qué |
|---|---|
| Crear y leer promociones, leer reclamos y su posición en la espera, reporte (`groupBy`), confirmar, rechazar (con `pessimistic_write`), reprogramar reintentos, vencer la espera, liberar cuarentena y asignar FIFO (con `setLock` + `setOnLocked('skip_locked')`), insertar el reclamo (`orIgnore`) | **Reservar el cupo:** `UPDATE slots … WHERE id = (SELECT … FOR UPDATE SKIP LOCKED LIMIT 1)` en una sola sentencia, sin ventana entre leer y escribir. **Arrendar la cola:** `UPDATE claims … WHERE id IN (SELECT … SKIP LOCKED) RETURNING`, para que dos workers nunca tomen el mismo reclamo. **Crear N cupos:** `INSERT … SELECT generate_series` (una sentencia para hasta 100 000 filas). **`pg_try_advisory_xact_lock`** para un solo mantenimiento a la vez. Sondas triviales (`SELECT now()`, `SELECT 1`). |

Los modelos ORM (`infrastructure/persistence/entities`) son distintos de las entidades de dominio
(`domain/`). El mapper de persistencia convierte entre ambos, así el dominio no tiene decoradores de TypeORM.

### Mapeo de datos (estilo MapStruct)

| Mapper | Dónde | Convierte |
|---|---|---|
| `PersistenceMapper` | `infrastructure/persistence/mapping` | Modelo ORM ↔ entidad de dominio |
| `HttpMapper` | `presentation/http/mappers` | Entidad de dominio → DTO del contrato (tipos generados) |

Cada uno crea su instancia de `@automapper/core` con estrategia `pojos` y carga perfiles declarativos
(`createMap` + `forMember`/`mapFrom`), como las interfaces `@Mapper` de MapStruct. Un mapper por capa mantiene las
capas desacopladas.

### Modelo de datos

- `promotions`: N cupos y ventana de vigencia.
- `slots`: **una fila por cupo** (N filas). Estados `FREE`, `HELD` (reservado por un pendiente), `CONFIRMED`, `QUARANTINE`.
- `claims`: un reclamo por persona y promoción (`UNIQUE (promotion_id, user_id)`). Estados `PENDING`, `CONFIRMED`,
  `WAITING`, `FAILED`. `seq` (bigserial) da el orden de llegada para la lista de espera.

### Por qué nunca se asignan cupos de más

1. **Por construcción:** una promoción de N cupos tiene exactamente N filas en `slots`. Reservar es tomar una
   fila `FREE` con `FOR UPDATE SKIP LOCKED`; no existe una fila N+1 que tomar.
2. **Restricciones en la base:** un cupo solo puede tener un reclamo y un reclamo solo un cupo (índices únicos
   parciales), y hay `CHECK` que amarran estado y cupo (`PENDING`/`CONFIRMED` ⇔ tiene cupo). Aunque hubiera un bug
   en el código, Postgres rechaza el estado inválido.
3. **Tras un reinicio no hay nada que reconstruir:** el estado vive en Postgres, no en memoria ni en un contador.
4. **Lo prueba** `test/integration/concurrency.spec.ts`: 1000 personas (más 200 reclamos duplicados) reclaman a
   la vez 50 cupos; luego dos workers en paralelo procesan con 30 % de rechazos y cuarentena, y en cada vuelta se
   verifica que nunca haya más de 50 ocupados.

### Ciclo de un reclamo

```
POST /claims ──▶ ¿hay cupo FREE? ── sí ──▶ PENDING ──(proveedor)──▶ CONFIRMED
                      │                       │
                      no                      └─ rechazo ─▶ FAILED (definitivo) + cupo en QUARANTINE
                      ▼                                                │ QUARANTINE_SECONDS
                   WAITING ◀── el primero de la lista recibe el cupo ◀─┘ (si nadie espera: FREE)
                      │        y pasa a PENDING (reassigned = true)
                      └─ fin de vigencia ─▶ FAILED (PROMOTION_EXPIRED)
```

### Cómo se manejan la lentitud y las fallas del proveedor

- **La tabla `claims` es la cola.** El worker toma reclamos `PENDING` con `FOR UPDATE SKIP LOCKED` y los
  "arrienda" (`locked_until`). Si el proceso muere a mitad de la llamada, el arriendo vence y otra instancia lo retoma.
- **Bulkhead** (`PROVIDER_MAX_CONCURRENCY`): nunca más de K llamadas simultáneas. El dispatcher solo toma de la
  cola tantos reclamos como capacidad libre haya (`availableCapacity()`), así que no arrienda trabajo que no puede
  enviar. Solo llaman al proveedor los reclamos con cupo (como máximo N), no los miles en espera.
- **Timeout** (`PROVIDER_TIMEOUT_MS`, 15 s), mayor que los 8 s del peor caso documentado. Corta con `AbortSignal`.
- **Circuit breaker:** tras `CB_FAILURE_THRESHOLD` fallas seguidas (503, 5xx, red o timeout) deja de llamar durante
  `CB_HALF_OPEN_AFTER_MS` y luego prueba con una sola llamada. Mientras está abierto la capacidad es 0: los reclamos
  siguen `PENDING` en la base, sin gastar intentos. Su estado se ve en `/health`.
- **Reintentos persistentes con backoff exponencial y jitter** (`RETRY_BASE_MS`, `RETRY_MAX_MS`), siempre con el
  **mismo `claim_ref`** (el id del reclamo). El proveedor responde 409 con el estado guardado si ya lo tenía, así que
  reintentar nunca confirma dos veces. El próximo intento se guarda en la base (`next_attempt_at`), no en memoria,
  y sobrevive a un reinicio.
- Un **rechazo (422)** no es una falla técnica: el proveedor respondió bien. No abre el breaker.

### Lo que se observó en el proveedor real (y no está en su contrato)

Antes de diseñar la integración se midió el proveedor del sandbox con unas 1 000 llamadas. Hay comportamientos
que su documentación no menciona:

| Observado | Cómo se maneja |
|---|---|
| **429 `too many requests`** por encima de ~20 llamadas simultáneas (en total, no por cliente). En una ráfaga de 40, 20 recibieron 429. | Se reintenta con backoff (`THROTTLED`) y no abre el breaker. `PROVIDER_MAX_CONCURRENCY=20` por defecto; con varios procesos que confirmen hay que repartirlo (20/N). |
| **503 en el 5–7 % de las llamadas.** Se verificó con `GET` que no quedan registradas. | Reintento seguro con el mismo `claim_ref`. Cuenta como falla para el breaker. |
| **1–2 % de las llamadas no responden en más de 40 s**, pero el proveedor sí registra el resultado (un `GET` posterior lo muestra). | El timeout corta a los 15 s y el reintento recibe 409 con el estado guardado. |
| **`200` con `status: REJECTED`** (el contrato dice que 200 es siempre CONFIRMED). | Manda el estado del cuerpo: se trata como rechazo. Hay un test que lo fija. |
| Rechazos (422) en ~18 % de las llamadas. | Cuarentena y reasignación, según el enunciado. |

### Cuarentena, lista de espera y vigencia

El `SlotMaintenanceJob` ejecuta `RunSlotMaintenanceUseCase` cada `SCHEDULER_INTERVAL_MS`:

- Pasa a `FAILED` (`PROMOTION_EXPIRED`) los reclamos en espera de promociones vencidas.
- Libera los cupos cuya cuarentena terminó: si la promoción sigue vigente, el cupo va al primero en espera por
  orden de llegada (sin que vuelva a reclamar); si no hay nadie, queda `FREE`. Tras la vigencia ya no se reasigna.
- Red de seguridad: si por una carrera queda un cupo libre mientras alguien espera, se lo asigna.
- Usa `pg_try_advisory_xact_lock` para que, con varios procesos, solo uno mueva cupos a la vez.

Los pendientes se siguen confirmando después de la vigencia, como pide el enunciado.

### Latencia y verificación con el proveedor real

Reclamar no llama al proveedor: son unas pocas consultas indexadas y una transacción corta. Mediciones de
referencia en una máquina de desarrollo, con `docker compose` y el proveedor real (no es una prueba de rendimiento
formal):

| Prueba | Resultado |
|---|---|
| Pico del enunciado: `scripts/load-test.mjs` a **300 req/s durante 2 min** (36 000 reclamos, 500 cupos), desde un contenedor de la misma red | 36 000 respuestas 201, ningún error. **p50 = 5 ms, p95 = 7 ms, p99 = 8 ms, máximo = 19 ms** |
| Cupos al terminar la carga | 122 retenidos + 286 confirmados + 92 en cuarentena = **500 exactos**; 35 500 en espera |
| Corte de red con el proveedor durante unos 35 s, con confirmaciones en curso (100 cupos, 400 personas) | La API siguió respondiendo; al volver se confirmó lo pendiente. 100 cupos ocupados, 0 personas duplicadas |
| Caída brusca (`kill`) de Postgres y backend mientras entran 400 reclamos (100 cupos) | Al reintentar, quien ya tenía reclamo recibe el mismo. 100 cupos ocupados, 0 personas duplicadas |
| Conciliación con el proveedor (`GET /v1/confirmations/{claim_ref}`) tras las dos fallas | Coinciden los 200 reclamos resueltos (`CONFIRMED` ↔ `CONFIRMED`, `FAILED` ↔ `REJECTED`) |
| Cuarentena con `QUARANTINE_SECONDS=20` (15 cupos, 30 personas) | 4 rechazos → cuarentena → los cupos pasaron a las personas 16 a 19 (las primeras en espera) → 15 confirmados = N |

## Decisiones y qué descarté

| Opción | Decisión | Por qué |
|---|---|---|
| **Solo Postgres** (cupos como filas + tabla como cola) | **Elegida** | Una sola fuente de verdad: conteo y cola en la misma transacción, imposible que se desincronicen. Sobrevive reinicios sin reconciliar nada. Es simple de operar para un equipo de 4 y suficiente para 300 req/s. |
| **Contract-first** (YAML → tipos + validación) | **Elegida** | El contrato es lo que se acuerda con frontend y consumidores; generar desde él evita que la documentación mienta. |
| Code-first con decoradores de `@nestjs/swagger` | Descartada | El contrato sale del código y puede desalinearse; se duplica la validación (`class-validator`) y la documentación. |
| **cockatiel** para circuit breaker, bulkhead y timeout | **Elegida** | Librería probada, escrita en TypeScript y sin dependencias; compone políticas (`wrap`) y pasa un `AbortSignal` para cortar la llamada. Se fijó la versión 3, que publica CommonJS (la 4 es solo ESM y Jest con CommonJS no la carga). |
| opossum | Descartada | Muy usada, pero cubre solo el breaker: el bulkhead y el timeout con cancelación habría que armarlos aparte. |
| Circuit breaker escrito a mano | Descartada | Menos código propio que mantener; la librería ya cubre los casos borde (half-open, aislamiento manual). |
| Retry de cockatiel | Descartada | Reintenta en memoria: un reinicio perdería los reintentos. Se guardan en la base y se usa solo su generador de backoff. |
| Arquitectura hexagonal con capas por carpeta | **Elegida** | Separa la regla de negocio de la tecnología; con 4 personas, cada uno sabe dónde va cada cosa y qué puede importar. |
| **Un solo proceso** para la API y las tareas en segundo plano | **Elegida** | El trabajo en segundo plano es casi todo espera de red, así que no frena a la API (ver las mediciones). Menos memoria y un servicio menos que operar. |
| API y worker en procesos separados | Descartada por ahora | Aísla fallas y permite escalar la API sin sumar llamadas al proveedor, pero no hace falta con esta carga. Se activa con `APP_ROLE`. |
| Postgres + Redis/BullMQ | Descartada | Trae reintentos y jobs con retraso, pero agrega escritura doble (guardar en Postgres y encolar en Redis): si el proceso cae entre ambas, el reclamo queda sin job y hace falta reconciliar. |
| Postgres + Kafka (outbox) | Descartada | Necesita outbox para no tener escritura doble, no tiene mensajes con retraso para la cuarentena y es sobreingeniería para un pico de 2 minutos. |
| Contador en Redis (`DECR`) | Descartada | Rápido, pero si Redis se reinicia sin persistencia se pierde el contador y se puede asignar de más. |
| Llamar al proveedor dentro del POST | Descartada | Es lo que hacía la versión anterior: 2 a 8 s por petición y conexiones retenidas en el pico. |
| WebSockets para avisar al usuario | Descartada | El cliente no necesita enviar nada; SSE es unidireccional y más simple. El GET sigue disponible para polling. |
| **TypeORM + SQL nativo (híbrido)** | **Elegida** | El ORM (entidades, Repository, QueryBuilder con `setLock`/`setOnLocked`) para todo lo que resuelve bien: CRUD, lecturas, reporte y transiciones de estado. SQL nativo solo donde la garantía depende de una sentencia atómica exacta (ver [Persistencia](#persistencia-orm--sql-nativo)). |
| Todo con el ORM (`findOne` + `save`) | Descartada | Leer y luego escribir deja una ventana entre ambos: con 300 peticiones a la vez, dos pueden tomar el mismo cupo. Es la sobreasignación que se quiere evitar. |
| Todo SQL a mano | Descartada | Más código repetitivo y sin tipado en lo simple; el ORM aporta legibilidad donde no hay riesgo de concurrencia. |
| **Mapper declarativo** (`@automapper/core` + `@automapper/pojos` 8.8.1, estilo MapStruct) | **Elegida** | Un mapper por capa con perfiles declarativos: ORM ↔ dominio y dominio → DTO del contrato. La estrategia `pojos` no necesita decoradores, así el dominio no depende de la librería. Se fijó la 8.8.1: la 9 y la 10 son solo ESM y exigen TypeScript 6. |
| Mapeo a mano en cada repositorio o controlador | Descartada | Disperso y fácil de desalinear cuando cambia un campo; los perfiles lo centralizan y se prueban aparte. |

## Supuestos

- `user_id` es un string libre (no hay autenticación, como dice el enunciado).
- Reclamar dos veces devuelve el mismo reclamo (200) en vez de un error, para que un reintento del cliente sea seguro.
  Esto incluye a quien quedó en `FAILED`: ve su reclamo fallido y no obtiene uno nuevo.
- Fuera de la vigencia, reclamar responde 409 (`PROMOTION_NOT_STARTED` o `PROMOTION_ENDED`); si la persona ya tenía
  un reclamo, se le devuelve.
- `startsAt` es opcional; si no se envía, la promoción empieza al crearla. Máximo 100 000 cupos por promoción.
- La hora la da Postgres (`Clock` → `SELECT now()`): un solo reloj para todas las instancias.
- Un 400 u otro 4xx inesperado del proveedor se trata como error nuestro: se registra y se reintenta con backoff,
  sin abrir el breaker ni mandar el cupo a cuarentena.
- El `claim_ref` enviado al proveedor es el id del reclamo. Un cupo reasignado se confirma con el `claim_ref` del
  nuevo reclamo.
- Al terminar la cuarentena de un cupo de una promoción vencida, el cupo queda `FREE` (no se reasigna).

## Variables de entorno

Todas son opcionales. [`.env.example`](.env.example) las lista con sus valores por defecto. `docker compose up`
funciona sin ningún `.env`; si copias `.env.example` a `.env`, compose toma de ahí `QUARANTINE_SECONDS` y
`PROVIDER_MAX_CONCURRENCY`. No se sube ningún `.env` al repositorio.

| Variable | Defecto | Descripción |
|---|---|---|
| `QUARANTINE_SECONDS` | `600` | **Duración de la cuarentena** (10 min). Para cambiarla: `QUARANTINE_SECONDS=60 docker compose up` o edita el valor en el servicio `api` de `docker-compose.yml`. |
| `APP_ROLE` | `all` | `all` (API y tareas en un proceso, como en compose), `api` (solo HTTP) o `worker` (tareas + `/health`) |
| `PORT` | `3000` | Puerto HTTP |
| `DATABASE_URL` | `postgres://cupos:cupos@localhost:5432/cupos` | Conexión a Postgres |
| `DB_POOL_SIZE` | `20` | Conexiones máximas del pool |
| `RUN_MIGRATIONS` | `true` | Ejecutar migraciones al arrancar (activado en compose) |
| `OPENAPI_VALIDATE_RESPONSES` | `false` | Validar también las respuestas contra el contrato (activado en las pruebas de integración) |
| `PROVIDER_URL` | `http://localhost:9000` | URL del proveedor |
| `PROVIDER_TIMEOUT_MS` | `15000` | Timeout por llamada al proveedor |
| `PROVIDER_MAX_CONCURRENCY` | `20` | Bulkhead: llamadas simultáneas máximas por proceso que confirma. El proveedor limita ~20 en total |
| `CB_FAILURE_THRESHOLD` | `5` | Fallas seguidas que abren el circuit breaker |
| `CB_HALF_OPEN_AFTER_MS` | `30000` | Tiempo con el breaker abierto antes de la llamada de prueba |
| `RETRY_BASE_MS` / `RETRY_MAX_MS` | `1000` / `60000` | Backoff exponencial de reintentos |
| `WORKER_POLL_MS` | `500` | Cada cuánto busca trabajo el worker cuando no hay |
| `SCHEDULER_INTERVAL_MS` | `1000` | Cada cuánto revisa vigencia y cuarentena |
| `LEASE_MARGIN_MS` | `5000` | Margen sobre el timeout antes de que otra instancia retome un reclamo |
| `LOG_JSON` | `false` | Logs en JSON |

## Pruebas

```bash
npm ci
npm run test:unit            # dominio, casos de uso, adaptadores, resiliencia y capa HTTP (sin dependencias)
npm run contract:check       # los tipos generados corresponden al contrato actual

# Integración y concurrencia: necesitan un Postgres vacío
docker run -d --name pg-test -e POSTGRES_USER=cupos -e POSTGRES_HOST_AUTH_METHOD=trust -p 5433:5432 postgres:16-alpine
DATABASE_URL=postgres://cupos@localhost:5433/cupos npm run test:integration

# Carga de referencia con el sistema levantado (pico del enunciado: 300 req/s por 2 min)
node scripts/load-test.mjs http://localhost:3000 300 120 500
```

| Carpeta | Qué prueba |
|---|---|
| `test/unit/domain` | Reglas de `Promotion`, `PromotionWindow` y `Claim` |
| `test/unit/application` | Cada caso de uso con fakes en memoria de los puertos |
| `test/unit/infrastructure` | Mapeo de respuestas del proveedor (servidor HTTP falso, incluidos 429 y `200 REJECTED`), circuit breaker, bulkhead y timeout con cockatiel, backoff y configuración |
| `test/unit/presentation` | Validación contra el contrato (400, 415, JSON inválido, respuestas fuera de contrato), filtro de errores, mappers y que contrato y rutas coincidan |
| `test/integration` | Flujo completo con Postgres real y proveedor falso, validando cada respuesta contra el contrato; concurrencia |

Las pruebas de integración mueven el worker y el mantenimiento a mano para ser deterministas. Cubren: respuesta
inmediata, un reclamo por persona, lista de espera con posición, rechazo → cuarentena → reasignación FIFO (y segundo
rechazo), cupo que vuelve a quedar libre, `FAILED` definitivo, reintentos con el mismo `claim_ref`, breaker abierto
(no se llama al proveedor y no se gastan intentos), recuperación tras caída del worker (arriendo vencido), fin de
vigencia y errores del contrato.

## Estructura

```
contracts/
  cupos-api.yaml        contrato de nuestra API (fuente de verdad)
  provider-api.yaml     contrato del proveedor (copia sin cambios)
src/
  main.ts               punto de entrada
  bootstrap/            composition root (módulo raíz y armado de casos de uso)
  domain/               entidades, value objects, reglas y errores de negocio
  application/          puertos, casos de uso y políticas
  infrastructure/       Postgres (TypeORM + SQL nativo, mapper), cliente del proveedor + cockatiel, configuración
  presentation/
    http/               contrato generado, validación OpenAPI, controladores, mappers, filtros
    jobs/               tareas en segundo plano: confirmaciones y mantenimiento de cupos
  shared/               utilidades sin dominio (sleep)
public/                 frontend mínimo (SSE)
scripts/                generación y chequeo del contrato, prueba de carga
test/                   unit (por capa) e integration
```

## Pendiente o mejoras posibles

- Métricas (Prometheus) de latencia, tamaño de la cola y estado del breaker. Hoy hay logs y `/health`.
- Pipeline de CI con `npm run contract:check`, pruebas y `docker compose up` + pruebas e2e contra el proveedor real.
- Coordinar la concurrencia hacia el proveedor entre varios procesos (hoy el límite es por proceso).
- Limpieza o archivado de promociones antiguas.
- Si se necesitara más de un pico de miles de req/s por promoción, repartir la reserva por particiones de cupos.

## Uso de IA

Usé un asistente de IA (Claude) para que me ayudara a mejorar mi idea al planificar la arquitectura, a crear las
pruebas y a realizar las pruebas de extremo a extremo (e2e).
