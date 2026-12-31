# Manual técnico del sistema Del Sol

Arquitectura por capas, tecnologías y procedimientos de mantenimiento

Edición 1.14 · Correcciones y anulaciones minoristas · 30 de diciembre de 2026

Este manual permite comprender, mantener y continuar el sistema de gestión de Distribuidora Del Sol. Explica arquitectura por capas, tecnologías, decisiones, modelo académico de 2026 y procedimientos mediante fragmentos de código comentados. Distingue funciones existentes y tareas futuras; no certifica una aplicación comercial terminada.

La edición 1.14 incorpora correcciones y anulaciones de ventas minoristas en el capítulo 32: tabla técnica aprobada, ventanas, versiones, precios históricos, stock, cobros, caja, auditoría e impresión. Conserva impresión de caja del capítulo 31, contraseña del 30, asistente del 29, backups del 28 y los ejemplos anteriores. HTML, PDF e índice se regeneran desde esta fuente; la evidencia de software procede de GitHub Actions.

Están implementados autenticación, usuarios y empleados, auditoría, productos y stock, clientes y cuentas corrientes FIFO, ventas y remitos con correcciones y anulaciones minoristas, devoluciones, caja con comprobantes imprimibles, proveedores, compras y recepción, presupuestos, reportes, backups, asistente y cambio de contraseña. El despliegue productivo sigue pendiente. El estado detallado, los permisos y límites se describen en los capítulos correspondientes.

Lectores previstos: integrantes del proyecto, docentes, desarrolladores y responsables de mantenimiento.

## 1 Alcance y estado del sistema

### 1.1 Problema que se busca resolver

Distribuidora Del Sol necesita integrar la información de tres locales: productos, ventas minoristas y mayoristas, clientes, proveedores, stock y cuentas corrientes. El relevamiento describe registros distribuidos entre el sistema SIFAP, planillas y tareas manuales. Esa separación obliga a trasladar información y dificulta disponer de saldos y existencias coherentes.

El objetivo del software es relacionar esas operaciones en una única solución de gestión. Una venta confirmada genera su comprobante y actualiza mercadería, cobro o deuda dentro de una transacción. Esta integración ya está implementada para ventas minoristas y mayoristas.

### 1.2 Fuente funcional y autoridad del modelo

La referencia del proyecto es la carpeta TALLER 2026. Los antecedentes de 2019 no sustituyen las especificaciones de 2026. El informe aprobado, el diagrama de base de datos, el DER y los casos de uso deben consultarse antes de incorporar nuevas tablas o reglas de negocio.

La aprobación del informe académico no acredita una aplicación terminada ni desplegada. Las decisiones de implementación deben mantener trazabilidad con ese material. Cuando el diagrama no precise un tipo o exista una necesidad técnica distinta, la diferencia debe explicarse y validarse antes de migrar datos.

### 1.3 Matriz de avance

| Área | Situación documentada | Límite actual |
| --- | --- | --- |
| Frontend | React, login, menú y formularios de identidad | Clientes, proveedores, ventas, caja, compras, presupuestos, reportes, backups y asistente disponibles |
| Backend | NestJS, salud, autenticación, usuarios, empleados y roles | Órdenes, recepción, transacciones comerciales y permisos disponibles |
| Datos | Identidad original, catálogo/stock, sesiones y auditoría técnica | 44 tablas vigentes hasta la migración 014 de presupuestos; reportes, backups y asistente sin tablas nuevas |
| Seguridad | Hash, cookie, CSRF, expiración y rol administrador | Roles comerciales y restricciones por caja propia implementados |
| Documentación | Swagger, SQL y archivos Markdown | Este manual amplía la explicación por capas |
| Operación | Desarrollo local previsto | Sin despliegue productivo documentado |

### 1.4 Recuperación del entorno y estado de esta edición

La inspección inicial encontró los manifiestos de raíz ausentes y .git vacío. Después se recuperó el historial desde el repositorio existente MatiasYacob/del-sol y se restauraron los cuatro archivos raíz desde HEAD, conservando el código de trabajo. El commit 5938ab8 se publicó en main. Los comandos de raíz volvieron a estar disponibles. Las referencias históricas a esa incidencia describen el estado anterior a la recuperación.

La edición 1.4 incorporó catálogo, marcas y stock por local. La edición 1.5 añade clientes, FIFO, correcciones, ventas, remitos digitales, devoluciones y caja; los capítulos 15 a 17 describen su implementación. La migración 006 agrega cuatro tablas: conserva la grafía Produto y los campos del diagrama; los cambios aprobados son DECIMAL(22,2) para precios y estado técnico separado. El capítulo 14 documenta transacciones, permisos, reintentos y alcance. La aplicación no crea tablas al iniciar.

## 2 Arquitectura general por capas

### 2.1 Forma de la solución

La implementación consta de una aplicación React para navegador, una API NestJS ejecutada en Node.js y una base MySQL. El backend es un monolito modular: los módulos conviven en un proceso, con dependencias explícitas y una base compartida. No se implementaron microservicios ni un bus de eventos.

El frontend y el backend están separados en apps/frontend y apps/backend. Esa separación permite evolucionar interfaz y API conservando un contrato HTTP. A cambio, se deben coordinar puertos, origen permitido, cookies y formatos de respuesta. Compartir TypeScript no sincroniza automáticamente los contratos.

### 2.2 Mapa de responsabilidades

| Capa | Responsabilidad | Ejemplos presentes |
| --- | --- | --- |
| Presentación | Mostrar formularios, navegación y estados | AuthApp, HomePage, styles.css |
| Transporte HTTP | Recibir solicitudes y devolver respuestas | AuthController, UsersController, EmployeesController y HealthController |
| Aplicación | Coordinar reglas de autenticación e identidad | AuthService, UsersService, EmployeesService |
| Acceso a datos | Administrar conexiones, consultas y transacciones | DatabaseService y AdministrationRepository |
| Persistencia | Integridad, relaciones y almacenamiento | Usuario, Empleado, Rol, sesiones |
| Transversal | Configuración, límites y descripción API | ConfigModule, ThrottlerGuard, Swagger |

### 2.3 Recorrido de una solicitud

```text
Navegador y componentes React
             |
             | fetch /api/...
             v
Vite 5173 y proxy de desarrollo
             |
             v
API NestJS 3000
  límites -> guard -> controlador -> servicio
                                      |
                                      v
                                pool mysql2
                                      |
                                      v
                             MySQL del_sol_dev
```

Este recorrido describe desarrollo local. Vite es un servidor de herramientas de desarrollo, no el servidor productivo elegido. En producción aún se debe definir quién sirve los archivos estáticos, cómo se termina HTTPS y cómo se publica la API bajo el mismo sitio.

### 2.4 Separación existente y evolución prevista

AuthService conserva SQL además de la coordinación de autenticación. Administración separa controladores, servicios y AdministrationRepository; auditoría agrega su propio AuditRepository de lectura y un escritor transaccional compartido. La arquitectura combina esas dos etapas de evolución; no debe describirse como una arquitectura hexagonal completa ni como una separación por repositorios de todo el backend.

Al ampliar los módulos comerciales se seguirá la separación ya aplicada a identidad: controladores HTTP, servicios de reglas y repositorios de datos. Las reglas de ventas, stock y cuentas deberán conservar el modelo aprobado y evitar que un componente React decida por sí solo un saldo contable.

## 3 Tecnologías y decisiones de selección

### 3.1 Inventario verificable

Las versiones siguientes provienen de los package.json de las aplicaciones. Son versiones declaradas en el proyecto, no recomendaciones de versiones actuales. El archivo de bloqueo de la raíz fue recuperado desde el historial Git antes de esta edición; las versiones declaradas siguen distinguiéndose de una certificación completa de dependencias transitivas.

| Tecnología | Versión declarada | Uso concreto |
| --- | --- | --- |
| TypeScript | 5.9.3 | Tipado y compilación de ambas aplicaciones |
| React y React DOM | 19.3.1 | Presentación y estado del navegador |
| Vite | 8.3.7 | Desarrollo y construcción del frontend |
| Plugin React de Vite | 6.1.2 | Integración de React con Vite |
| NestJS common, core y Express | 12.1.3 | Estructura de API y servidor HTTP |
| Config de NestJS | 12.1.2 | Variables de entorno |
| Swagger de NestJS | 12.2.0 | Especificación OpenAPI e interfaz |
| Throttler de NestJS | 6.7.1 | Límites de solicitudes |
| mysql2 | 3.27.0 | Conexiones y consultas a MySQL |
| argon2 | 0.45.1 | Hash y verificación de contraseñas |
| cookie | 0.7.2 | Lectura de la cookie recibida |
| ExcelJS | 4.4.0 | Archivos .xlsx generados en el backend; detalle en 27.8 |
| SVG nativo | API del navegador | Barras, líneas y donas sin librería adicional; detalle en 27.6 |
| Playwright | 1.66.1 | Recorridos de Chromium y evidencia de pantalla en CI |
| mysql y mysqldump | Clientes compatibles con MySQL 8 | Respaldo y restauración por procesos nativos; detalle en 28.5 |
| fs, crypto, zlib y child_process | Módulos de Node.js | Catálogo privado, integridad, compresión y proceso de trabajo |

### 3.2 Por qué TypeScript y NestJS

Se eligió TypeScript considerando la experiencia del desarrollador con Java, JavaScript, Python y TypeScript. Usar el mismo lenguaje en interfaz y backend reduce el cambio de contexto y facilita expresar los formatos de datos. Sigue siendo necesario validar entradas durante la ejecución: los tipos de TypeScript no validan por sí solos un JSON enviado por un cliente.

NestJS organiza controladores, servicios, módulos e inyección de dependencias. Esa estructura permite sustituir una dependencia en una prueba y mantener el arranque separado de la configuración de Swagger. El costo es aprender decoradores, el contenedor de dependencias y la secuencia de ejecución de guards.

### 3.3 Por qué React y Vite

React mantiene el estado de login, la selección del menú y los mensajes de error. Vite sirve los módulos durante desarrollo y produce HTML, CSS y JavaScript compilados. No administra contraseñas ni decide si una sesión es válida; esas responsabilidades pertenecen al backend.

La vista utiliza CSS convencional con variables de color y media queries. Tailwind fue considerado, pero no está instalado ni importado en el frontend inspeccionado. Tampoco se encontraron un router de navegación o una biblioteca de estado global; la selección del módulo permanece en memoria del componente.

### 3.4 MySQL y acceso directo

MySQL es un requisito del proyecto. La base de desarrollo se denomina del_sol_dev. Las verificaciones anteriores identificaron MySQL Community Server 8.0.45; esa versión corresponde al servidor probado en octubre, no a una comprobación realizada para esta edición.

El acceso actual usa mysql2 directamente. No están implementados Prisma ni TypeORM. Esto permite ver las consultas y conservar los nombres del modelo, pero obliga a mantener manualmente el mapeo de resultados, las transacciones y las migraciones. No se ha adoptado un ORM; su evaluación futura sigue abierta y no justifica alterar automáticamente el modelo aprobado.

### 3.5 Cómo leer los ejemplos

Esta guía recorre las tecnologías desde el navegador hasta la base. Los fragmentos pertenecen al proyecto inspeccionado y no contienen credenciales. Los ejemplos de este capítulo son de lectura: no hace falta copiarlos para iniciar el sistema.

Origen: `apps/backend/src/main.ts`. Fragmento real; se omiten partes del archivo que no intervienen en la explicación. No reemplaza el archivo completo.

```typescript
const app = await NestFactory.create(AppModule);
const config = app.get(ConfigService);
```

`const` declara una referencia que no se reasigna. `await` espera el resultado de una operación asíncrona dentro de una función `async`. `app` es la instancia de la aplicación NestJS: permite registrar configuración, rutas y escucha HTTP. `ConfigService` se obtiene del contenedor de dependencias. Las palabras entre comillas son valores de texto; los nombres fuera de comillas son referencias del programa. Los comentarios con #==========# solo ordenan la lectura y no cambian la ejecución.

### 3.6 TypeScript: contratos y tipos

TypeScript agrega comprobaciones durante el desarrollo sobre JavaScript. En el frontend describe los datos que llegan de la API para que componentes y formularios usen nombres consistentes.

Origen: `apps/frontend/src/administration/api.ts`. Fragmento real; se omiten partes del archivo que no intervienen en la explicación. No reemplaza el archivo completo.

```typescript
export interface Employee {
  id: number;
  name: string;
  surname: string;
  document: number | null;
  phone: string | null;
}
```

`interface Employee` define la forma esperada de un empleado. `id` es numérico; `name` y `surname` son texto. La unión `number | null` admite un documento numérico o la ausencia del dato. `export` permite importar el contrato desde otros archivos. Si un componente intenta usar un campo inexistente, el compilador puede detectarlo. Los tipos se eliminan al producir JavaScript: un JSON recibido por HTTP sigue necesitando validación en ejecución. Esta interfaz tampoco crea una tabla SQL.

### 3.7 React y JSX: construir la pantalla

React organiza la interfaz en componentes. JSX permite expresar elementos de la pantalla dentro de TypeScript en archivos .tsx. EmployeeFields reutiliza los campos del empleado en distintos formularios.

Origen: `apps/frontend/src/administration/EmployeeFields.tsx`. Fragmento real; se omiten partes del archivo que no intervienen en la explicación. No reemplaza el archivo completo.

```tsx
<label htmlFor={`${prefix}-name`}>
  Nombre
  <input
    id={`${prefix}-name`}
    name="name"
    required
    maxLength={50}
    defaultValue={employee?.name}
    autoComplete="given-name"
  />
</label>
```

`label` nombra el campo y `htmlFor` apunta al mismo identificador del `input`, facilitando su uso con teclado y lectores de pantalla. `${prefix}` permite construir identificadores diferentes al reutilizar el componente. Las llaves insertan valores de JavaScript en JSX. `employee?.name` lee el nombre solo cuando existe un empleado; `defaultValue` inicializa el input. `required` y `maxLength` ayudan al usuario, pero no sustituyen las validaciones del backend. React DOM monta los componentes en el documento del navegador.

### 3.8 CSS: paleta y estilos compartidos

El proyecto utiliza CSS convencional para mantener una paleta arena y ámbar. Las variables evitan repetir colores por toda la interfaz.

Origen: `apps/frontend/src/styles.css`. Fragmento real; se omiten partes del archivo que no intervienen en la explicación. No reemplaza el archivo completo.

```css
:root {
  --background: #F7F5F0;
  --surface: #FFFCF7;
  --text: #292723;
  --muted: #696257;
  --border: #DED8CD;
  --accent: #F2B544;
  --hover: #F3EDE2;
  --focus: #946018;
}
```

El fragmento muestra las variables iniciales de la regla :root; el archivo continúa con tipografía y otras propiedades. Un color como #F7F5F0 es un valor hexadecimal. `--background` representa el fondo, `--surface` las superficies y `--accent` el acento. Una regla puede reutilizarlas con `background: var(--surface)`. Cambiar una variable actualiza todos los elementos que la consumen. Los estilos del proyecto también definen tamaños mínimos de botones, foco visible y adaptación a pantallas pequeñas. Tailwind no está instalado en el frontend inspeccionado.

### 3.9 Vite: desarrollo y proxy de la API

Vite sirve el frontend durante el desarrollo y genera sus archivos de distribución al compilar. El plugin de React integra sus herramientas de transformación y actualización.

Origen: `apps/frontend/vite.config.ts`. Fragmento real; se omiten partes del archivo que no intervienen en la explicación. No reemplaza el archivo completo.

```typescript
export default defineConfig({
  // Habilita la integración de React durante desarrollo y compilación.
  plugins: [react()],

  // Conserva el puerto previsto para evitar cambiar la URL sin advertencia.
  server: {
    port: 5173,
    strictPort: true,
    proxy: { '/api': 'http://127.0.0.1:3000' },
  },
});
```

`plugins: [react()]` activa la integración de React. `port: 5173` fija el puerto previsto y `strictPort` hace que falle si está ocupado en lugar de elegir otro silenciosamente. El proxy reenvía las solicitudes que empiezan con /api al backend del puerto 3000. Por ejemplo, una petición del frontend a /api/usuarios llega a NestJS sin escribir la dirección del backend en cada componente. Es una configuración de desarrollo; el despliegue deberá definir cómo servir el frontend y enrutar la API.

### 3.10 Node.js y npm: ejecutar y compilar

Node.js ejecuta el JavaScript del backend fuera del navegador. npm organiza dependencias y comandos definidos en package.json. TypeScript debe compilarse antes de ejecutar dist/main.js.

Origen: `apps/backend/package.json`. Fragmento real; se omiten partes del archivo que no intervienen en la explicación. No reemplaza el archivo completo.

```json
"build": "tsc -p tsconfig.json",
"start": "node dist/main.js",
"typecheck": "tsc --noEmit",
"test": "npm run build && node --test test/*.test.mjs"
```

Estas entradas son un extracto del objeto scripts, no un archivo JSON completo. `build` usa la configuración del compilador; `start` ejecuta el resultado; `typecheck` revisa tipos sin emitir archivos. `test` compila y solo después ejecuta las pruebas: && evita el segundo paso si falla el primero. Desde apps/backend se invocan con npm run build, npm run start y npm test. En frontend, build revisa tipos y luego llama a vite build. La versión de Node instalada no se fija en estos fragmentos; no debe confundirse con la versión de una dependencia.

### 3.11 NestJS: módulos e inyección de dependencias

NestJS organiza el backend mediante módulos, controladores y servicios. Un servicio recibe sus dependencias por el constructor para poder usarlas sin crearlas manualmente en cada operación.

Origen: `apps/backend/src/users/users.service.ts`. Fragmento real; se omiten partes del archivo que no intervienen en la explicación. No reemplaza el archivo completo.

```typescript
@Injectable()
export class UsersService {
  constructor(private readonly repository: AdministrationRepository) {}

  list(query: Record<string, unknown>) {
    return this.repository.users(listQuery(query));
  }
}
```

El fragmento muestra el inicio de UsersService; se cierra la clase para facilitar la lectura. `@Injectable()` permite que NestJS gestione su creación. El constructor recibe AdministrationRepository; `private readonly` crea una propiedad interna que no se reasigna. `listQuery` valida y normaliza la consulta antes de entregarla al repositorio. El servicio coordina reglas, mientras el repositorio escribe SQL. UsersModule registra estos componentes y AppModule importa el módulo. reflect-metadata aporta metadatos usados por NestJS para resolver las dependencias.

### 3.12 HTTP y Swagger: una ruta y su documentación

Un controlador convierte una solicitud HTTP en una llamada al servicio. Los decoradores de Swagger agregan descripción a OpenAPI, a partir de la cual se presenta la vista interactiva.

Origen: `apps/backend/src/users/users.controller.ts`. Fragmento real; se omiten partes del archivo que no intervienen en la explicación. No reemplaza el archivo completo.

```typescript
@Get(":id")
@ApiOperation({ summary: "Consultar usuario y empleado vinculado" })
get(@Param("id") id: string) {
  return this.users.get(id);
}
```

Este método está dentro de un controlador con `@Controller("usuarios")`; el prefijo global api se configura en main.ts. La combinación produce GET /api/usuarios/:id. `@Param("id")` obtiene el identificador de la URL y el servicio se ocupa de validarlo. `@ApiOperation` describe la operación, pero no valida el identificador ni concede acceso. Los decoradores de clase exigen el rol administrador y documentan autenticación por cookie. La configuración separada en config/swagger.config.ts publica /api/docs y /api/docs-json. Swagger ayuda a comprender y probar el contrato; los guards aplican la seguridad.

### 3.13 ConfigService y CORS: configuración del entorno

La configuración cambia entre equipos sin modificar reglas de negocio. ConfigModule carga el entorno y ConfigService lo expone a los componentes. El middleware CORS declara qué origen puede usar respuestas desde el navegador.

Origen: `apps/backend/src/middlewares/cors.middleware.ts`. Fragmento real; se omiten partes del archivo que no intervienen en la explicación. No reemplaza el archivo completo.

```typescript
app.enableCors({
  origin: config.get<string>('FRONTEND_ORIGIN', 'http://localhost:5173'),
  credentials: true,
});
```

FRONTEND_ORIGIN debe coincidir con la dirección utilizada para abrir la interfaz. El segundo argumento de get es el valor predeterminado cuando la variable no está definida. `credentials: true` habilita el uso de credenciales en las respuestas CORS pertinentes. localhost y 127.0.0.1 son orígenes distintos. El guard también comprueba el origen de las escrituras y su token CSRF: CORS por sí solo no autentica. La conexión SQL lee DB_HOST, DB_PORT, DB_NAME, DB_USER y DB_PASSWORD; los valores privados pertenecen al .env y no a este manual.

### 3.14 MySQL y SQL: relaciones del modelo original

MySQL persiste la información y verifica relaciones mediante claves foráneas. El instalador limpio define las tablas del modelo de 2026. Este fragmento muestra dos restricciones dentro de CREATE TABLE Usuario.

Origen: `database/setup-fresh-development.sql`. Fragmento real; se omiten partes del archivo que no intervienen en la explicación. No reemplaza el archivo completo.

```sql
CONSTRAINT fk_usuario_empleado FOREIGN KEY (Id_empleado) REFERENCES Empleado (Id),
CONSTRAINT fk_usuario_rol FOREIGN KEY (Id_Rol) REFERENCES Rol (Id)
```

Una clave foránea relaciona Id_empleado con una fila de Empleado e Id_Rol con una fila de Rol. Para valores no nulos, la base rechaza referencias inexistentes. Cada usuario tiene una columna de rol; no se implementa una tabla de múltiples roles por cuenta. InnoDB soporta las transacciones y relaciones usadas por el módulo. El script completo incluye controles para una base vacía; estas dos líneas aisladas no son una instrucción SQL ejecutable. Consultar los capítulos de modelo y migraciones antes de cambiar el esquema.

### 3.15 mysql2 y promesas: parámetros separados del SQL

mysql2/promise permite enviar consultas y esperar sus resultados con await. El backend usa un pool compartido definido en DatabaseService y SQL explícito, sin un ORM.

Origen: `apps/backend/src/auth/auth.service.ts`. Fragmento real; se omiten partes del archivo que no intervienen en la explicación. No reemplaza el archivo completo.

```typescript
const [users] = await this.db.pool.execute<RowDataPacket[]>(
  "SELECT CAST(u.Id AS CHAR) AS id, u.Contraseña AS password_hash, s.activo FROM Usuario u JOIN usuario_seguridad s ON s.usuario_id=u.Id WHERE u.Nombre = ? LIMIT 1",
  [username],
);
```

`?` es un marcador de parámetro: username viaja en el arreglo separado del texto SQL. Escribir una comilla en el usuario no debe convertirla en una instrucción. `execute` devuelve resultados y metadatos; la desestructuración `[users]` toma las filas. RowDataPacket[] ayuda al tipado, sin validar datos por sí mismo. El JOIN obtiene el estado activo junto con el hash para autenticar. Ese hash se usa internamente y nunca forma parte del listado administrativo. `await` permite esperar la operación sin bloquear deliberadamente el proceso con una espera síncrona. El pool abre conexiones según necesidad; no crea tablas.

### 3.16 Transacciones: guardar o revertir una operación

Una operación de alta puede escribir empleado, usuario y estado de seguridad. Todas sus escrituras deben quedar confirmadas juntas o revertirse si falla una parte.

Origen: `apps/backend/src/administration/administration.repository.ts`. Fragmento real; se omiten partes del archivo que no intervienen en la explicación. No reemplaza el archivo completo.

```typescript
const result = await action(connection);
  await connection.commit();
  return result;
} catch (error) {
  await connection.rollback();
```

Este extracto pertenece a un try/catch iniciado después de beginTransaction. action recibe la misma conexión transaccional para todas las escrituras. commit confirma el resultado; si se produce una excepción, el catch ejecuta rollback y el código posterior traduce errores conocidos o propaga el fallo. Un finally libera la conexión. Antes de action, el método bloquea las filas del rol administrador con FOR UPDATE y vuelve a comprobar al actor. Es parte de la protección contra cambios concurrentes del último administrador. Copiar solo estas líneas no implementa una transacción completa.

### 3.17 Argon2id y crypto: contraseña frente a sesión

El sistema conserva hashes de contraseña en lugar del texto ingresado. Argon2id es el algoritmo seleccionado en el alta, el restablecimiento y el cambio propio; la librería genera e incluye el salt en el formato almacenado.

Origen: `apps/backend/src/users/users.service.ts`. Fragmento real; se omiten partes del archivo que no intervienen en la explicación. No reemplaza el archivo completo.

```typescript
const input = createUserInput(body);
const hash = await argon2.hash(input.password, { type: argon2.argon2id });
```

Primero se valida la entrada; después se calcula el hash. En el login, AuthService usa argon2.verify para comparar la contraseña ingresada con la representación almacenada. No se descifra el hash ni se devuelve al navegador. Por separado, node:crypto genera identificadores de sesión aleatorios con randomBytes(32) y calcula su digest SHA-256 antes de guardarlos. Son propósitos distintos: Argon2id para contraseñas y SHA-256 para identificadores aleatorios. El costo del hash se calcula antes de tomar los bloqueos de la transacción administrativa.

### 3.18 Cookie, guards y límites de sesión

La sesión se guarda en MySQL; el navegador recibe un identificador opaco en una cookie HttpOnly. La librería cookie interpreta la cabecera recibida y AuthGuard consulta su validez antes de permitir una ruta protegida.

Origen: `apps/backend/src/auth/session-policy.ts`. Fragmento real; se omiten partes del archivo que no intervienen en la explicación. No reemplaza el archivo completo.

```typescript
export const IDLE_MS = 5 * 60 * 60 * 1000;
export const ABSOLUTE_MS = 6 * 60 * 60 * 1000;
export const COOKIE_NAME = 'del_sol_session';

export function sessionExpired(created: number, activity: number, now: number): boolean {
  return now - created >= ABSOLUTE_MS || now - activity >= IDLE_MS;
}
```

Los tiempos están expresados en milisegundos. El operador || vence la sesión cuando se cumple cualquiera de los dos límites. Con login a las 08:00 y sin actividad posterior vence a las 13:00; con actividad continua vence como máximo a las 14:00. El nombre de la cookie es constante. AuthGuard también comprueba los roles y exige Origin y X-CSRF-Token en escrituras. HttpOnly impide leer la cookie desde JavaScript; no convierte por sí sola todas las solicitudes en seguras. No se utiliza JWT en esta implementación.

### 3.19 Throttler: limitar solicitudes

El módulo de autenticación registra un límite global de solicitudes. NestJS ejecuta ThrottlerGuard antes del guard de autenticación mediante los proveedores APP_GUARD.

Origen: `apps/backend/src/auth/auth.module.ts`. Fragmento real; se omiten partes del archivo que no intervienen en la explicación. No reemplaza el archivo completo.

```typescript
imports: [DatabaseModule, ThrottlerModule.forRoot([{ ttl: 60000, limit: 120 }])],
```

ttl representa 60.000 milisegundos y limit permite 120 solicitudes en esa ventana según el seguimiento del guard. El endpoint de login tiene además su límite específico de cinco por minuto. Al superar el límite se responde HTTP 429. El almacenamiento actual es local al proceso: reiniciarlo borra ese conteo y varias instancias no comparten automáticamente los límites. No sustituye la validación de credenciales ni la autorización por rol.

### 3.20 Pruebas con node:test y assert

El proyecto utiliza el ejecutor de pruebas incluido en Node.js y aserciones estrictas. Las pruebas de reglas comprueban límites del modelo y las de integración verifican API y persistencia con registros temporales.

Origen: `apps/backend/test/administration.rules.test.mjs`. Fragmento real; se omiten partes del archivo que no intervienen en la explicación. No reemplaza el archivo completo.

```javascript
assert.equal(employeeInput(employee).document, 12345678);
assert.throws(
  () => employeeInput({ ...employee, document: 2147483648 }),
  /INT/,
);
```

employee es el objeto de prueba definido antes del fragmento. assert.equal exige que el documento válido conserve su valor. assert.throws comprueba que el validador rechace 2147483648, por encima del INT firmado del modelo, con un error que contenga INT. El operador ... copia el resto del objeto y modifica solo document. La prueba explica una regla concreta del sistema, no solo que una función existe. Las pruebas que usan la base no deben ejecutarse contra producción. Los comandos y límites de cobertura se detallan en el capítulo de calidad.

El asistente del capítulo 29 reutiliza React, Modal, NestJS, mysql2 y node:crypto para UUID. No incorpora un modelo de IA o una dependencia adicional. Sus reglas deterministas, su buscador y la reutilización del cálculo FIFO se explican con ejemplos de código en ese capítulo.

## 4 Organización del código y arranque

### 4.1 Estructura funcional

```text
del-sol/
  apps/backend/
    src/main.ts
    src/app.module.ts
    src/auth/
    src/database/
    src/health/
    src/users/
    src/employees/
    src/administration/
    src/audit/
    src/middlewares/
    src/config/swagger.config.ts
    scripts/create-admin.mjs
    test/
  apps/frontend/
    src/main.tsx
    src/auth/AuthApp.tsx
    src/pages/
    src/administration/
    src/styles.css
    vite.config.ts
  database/migrations/
  docs/
```

Los directorios dist y node_modules son resultados de compilación y dependencias instaladas. No deben utilizarse como fuente de cambios funcionales. Las modificaciones se hacen en src y luego se compilan; editar un archivo de dist puede aparentar una corrección que desaparecerá en la siguiente compilación.

### 4.2 Arranque del backend

main.ts importa reflect-metadata, crea AppModule, obtiene ConfigService y habilita los hooks de cierre. Registra setupMiddlewares desde la carpeta middlewares, fija el prefijo api, invoca setupSwagger y escucha en 127.0.0.1. CORS está separado en cors.middleware.ts y conserva el origen autorizado con credenciales. El puerto procede de PORT y usa 3000 como valor predeterminado.

AppModule importa ConfigModule global, DatabaseModule, HealthModule, AuthModule, UsersModule, EmployeesModule AuditModule y ProductsModule. ConfigModule lee el .env desde el directorio de trabajo, por lo que los comandos del backend se ejecutan en apps/backend. Arrancar directamente el JavaScript compilado desde otra carpeta puede dejar la configuración sin cargar.

### 4.3 Configuración de módulos

DatabaseModule exporta DatabaseService. AuthModule lo utiliza y registra los guards globales. UsersModule y EmployeesModule importan AdministrationModule, que exporta el repositorio y el interceptor no-store. HealthModule utiliza la conexión para comprobar MySQL. Las dependencias se proveen mediante el contenedor de NestJS, no mediante un singleton manual.

Los imports relativos del backend terminan en .js porque la salida se ejecuta como módulos ESM. tsconfig usa NodeNext, decoradores y metadatos. El frontend usa resolución bundler y JSX react-jsx; no se deben intercambiar esas configuraciones sin verificar ambos compiladores.

## 5 Capa de presentación

### 5.1 Entrada y estado de autenticación

main.tsx monta AuthApp en el elemento root de index.html. AuthApp controla cuatro estados principales: consulta inicial, usuario no autenticado, envío del formulario y usuario autenticado. Al montar solicita GET /api/auth/me con credenciales para intentar recuperar una sesión existente.

Una respuesta 401 lleva al formulario, no es un error de infraestructura. Un fallo de red presenta un mensaje de conexión. Durante el envío se deshabilitan los campos para evitar solicitudes duplicadas desde el formulario. Estos controles mejoran la experiencia, pero el servidor mantiene la validación real.

### 5.2 Formulario de acceso

El usuario admite hasta 50 caracteres y la contraseña hasta 256. El formulario de login no exige una longitud mínima de 12: esa regla se aplica al crear un administrador, no al intentar autenticar una cuenta existente. Los atributos autocomplete distinguen nombre de usuario y contraseña actual.

Se envía un JSON con username y password. El token de sesión no se almacena en localStorage. La cookie la administra el navegador; el token CSRF y los datos de la sesión se conservan en estado React. El JSON de respuesta no debe registrarse indiscriminadamente porque contiene un secreto CSRF.

### 5.3 Menú y área de trabajo

HomePage contiene un Sidebar con Inicio y los grupos Operaciones y Administración. Solo se despliega un grupo a la vez. home-options.ts define las opciones; Usuarios y permisos abre el módulo funcional de identidad y solo se muestra a administradores. Productos y stock, clientes, proveedores, compras, ventas, caja, presupuestos, reportes y backups abren sus módulos implementados; las opciones todavía pendientes conservan sus vistas de preparación. La selección permanece en memoria y no utiliza un router de URLs.

Los botones conservan buen tamaño y la selección activa utiliza ámbar. La paleta centraliza fondo crema, superficies marfil, texto carbón, bordes arena y acento ámbar en variables CSS. En pantallas estrechas el menú deja su posición lateral y se presenta sobre el contenido.

### 5.4 Actividad y sincronización entre pestañas

La aplicación escucha pointerdown, keydown y scroll. Solo eventos confiables y con documento visible pueden disparar una actualización; se limita el envío a una vez por minuto y se evita una segunda actualización simultánea. GET /me se consulta cada 30 segundos y al recuperar foco, sin renovar la actividad del servidor.

La interfaz usa marcas de tiempo para anticipar el vencimiento, pero la decisión autoritativa pertenece al backend con los datos MySQL. Un reloj incorrecto puede afectar la presentación, no eludir los límites del servidor. GET /me también actualiza los datos del usuario en memoria si cambian; los límites siguen duplicados en frontend y backend y deben revisarse juntos al modificarlos.

### 5.5 Ventanas compartidas para operar y consultar

Los formularios breves y los detalles se presentan en ventanas sobre el listado. El componente común es `apps/frontend/src/components/Modal.tsx`, con estilos en `modal.css`. La cuenta corriente puede permanecer abierta mientras se consulta o registra un movimiento en una segunda ventana. El capítulo 24 detalla cobertura, teclado, impresión, errores y ejemplos de código.

## 6 Capa HTTP y contrato de la API

### 6.1 Endpoints existentes

| Método y ruta | Acceso | Resultado principal |
| --- | --- | --- |
| GET /api/health | Público | 200 con estado de la API |
| GET /api/health/database | Público | 200 si SELECT 1 funciona; 503 ante fallo |
| POST /api/auth/login | Público con origen validado | 200, cookie y sesión; 400, 401, 403 o 429 |
| GET /api/auth/me | Sesión requerida | Usuario y datos de sesión; 401 si no es válida |
| POST /api/auth/activity | Sesión, origen y CSRF | 204 al registrar actividad |
| POST /api/auth/password | Sesión, origen y CSRF | Cambiar la propia contraseña, auditar y revocar sesiones; detalle en 30.5 |
| POST /api/auth/logout | Sesión, origen y CSRF | 204 al eliminar la sesión |
| /api/usuarios y sus acciones | Solo administrador; CSRF para escrituras | Alta, consulta, edición, estado y contraseña |
| /api/empleados y sus acciones | Solo administrador; CSRF para escrituras | Alta, consulta y edición del personal |
| GET /api/roles | Solo administrador | Catálogo de los tres roles originales |
| /api/compras y /api/compras/recepciones | Administrador y Administrativo general | Órdenes, cantidades pendientes, recepciones y vínculo de factura; detalle en 25.10 |
| /api/presupuestos | Tres roles; CSRF para escrituras | Cotizar, consultar, editar y anular; detalle en 26.7 |
| /api/reportes/:kind y /excel | Tres roles; compras y proveedores restringidos | Consultar y exportar sin escrituras; detalle en 27.10 |
| GET /api/ventas-minoristas/:id/correcciones | Tres roles operativos | Historial de versiones y efectos; detalle en 32.5 |
| POST /api/ventas-minoristas/:id/correcciones/preview y /correcciones | Administrador y Administrativo general; sesión y CSRF | Revisar y confirmar corrección o anulación; detalle en 32.5 |
| GET /api/caja/:id/comprobante | Tres roles; consulta propia o administrativa | Arqueo o cierre completo para imprimir; detalle en 31.5 |
| /api/asistente/conversaciones y sus acciones | Tres roles; sesión y CSRF para POST/DELETE | Menú, sugerencias y consulta de solo lectura; detalle en 29.8 |
| /api/backups y sus acciones | Solo Administrador; CSRF en escrituras | Copias, progreso, programación, importación y recuperación; detalle en 28.13 |

Las rutas de salud son públicas porque HealthController está marcado con Public. La comprobación de base no verifica todas las tablas ni certifica migraciones; una base vacía que acepte SELECT 1 puede responder correctamente.

### 6.2 Solicitud y respuesta de login

```json
{
  "username": "usuario_de_ejemplo",
  "password": "valor_ingresado_en_el_formulario"
}
```

La respuesta contiene user, csrfToken, createdAt y lastActivityAt. user incluye id como cadena, name, username, roles y locales. roles se conserva como arreglo de cero o un elemento por compatibilidad, aunque la base tiene una única referencia de rol. locales es actualmente un arreglo vacío; no implica permisos por sucursal implementados.

### 6.3 Validación y estados de error

AuthController comprueba forma, tipos, campos vacíos y longitudes mediante validación manual. Los módulos de identidad centralizan sus validaciones en administration/validation.ts y describen cuerpos para Swagger en api-models.ts. No existe una canalización global de ValidationPipe; los modelos de documentación no reemplazan la validación de ejecución.

Un 401 indica credenciales incorrectas o sesión inválida. Un 403 también puede señalar que el rol no permite administrar identidad, además de origen o CSRF rechazados. El módulo devuelve 404 para registros inexistentes y 409 ante usuario duplicado, conflicto de bloqueo o intento de dejar sin administradores. Throttler responde 429. Solo HealthController traduce explícitamente un fallo de conexión a 503; no se promete esa clasificación para todos los errores SQL.

### 6.4 Swagger

setupSwagger está en config/swagger.config.ts y se ejecuta después de establecer el prefijo global. Publica /api/docs y /api/docs-json. Describe los endpoints y declara cookie de autenticación; activity y logout documentan el encabezado X-CSRF-Token.

Swagger no reemplaza el control del servidor. Para probar login desde el navegador se debe respetar FRONTEND_ORIGIN. Acceder a http://127.0.0.1:5173/api/docs mediante el proxy permite compartir el origen del frontend. La UI directa del backend puede leer documentación, pero su origen 3000 será rechazado por el login si no coincide con la configuración.

## 7 Capa de aplicación y autenticación

### 7.1 Responsabilidades del servicio

AuthService consulta Usuario y usuario_seguridad para obtener el hash y el estado, verifica la contraseña y crea una sesión aleatoria. Es la pieza que coordina el flujo; el controlador no conoce la implementación del hash ni construye las consultas de persistencia de sesiones.

Al iniciar el módulo se genera un hash ficticio. Si el usuario no existe se ejecuta una verificación contra ese hash. Esto reduce una diferencia de trabajo evidente entre cuentas presentes y ausentes; no constituye una garantía de tiempo constante para el flujo completo, que también depende de consultas y estado del servidor.

### 7.2 Secuencia de inicio de sesión

1. El controlador valida origen y estructura de la solicitud.
2. El servicio busca el usuario con parámetros SQL separados de la consulta.
3. Argon2 verifica el hash real o el ficticio.
4. Credenciales inválidas o cuenta inactiva producen un mensaje genérico.
5. Se purgan sesiones vencidas y se generan identificador y token CSRF.
6. Se inserta la sesión, guardando el hash SHA-256 del identificador.
7. Se vuelve a consultar la sesión y se devuelve la cookie y el contrato del usuario.

La creación de sesión utiliza sentencias separadas, no una transacción que incluya todo el login. No hay un límite de sesiones simultáneas por usuario ni revocación automática de sesiones anteriores al volver a entrar. Cada login válido genera un identificador nuevo.

### 7.3 Recuperación de sesión

findSession acepta únicamente un identificador hexadecimal de 64 caracteres. Calcula su digest y consulta sesiones, Usuario y usuario_seguridad, con referencias a Empleado y Rol. Rechaza cuentas inactivas y sesiones vencidas, y elimina la sesión inválida si la encontró.

La descripción del rol se transforma mediante un mapa en los códigos administrador_sistema, administrativo_general o administrativo_ventas. Renombrar libremente una descripción en Rol puede dejar roles vacío en la API. Esa dependencia debe tenerse en cuenta hasta separar formalmente código técnico y descripción sin contradecir el modelo.

### 7.4 Autenticación y autorización

AuthGuard es global y exige sesión salvo que exista el metadato Public. Para métodos que cambian estado exige además el origen permitido y el token CSRF. Adjunta la sesión a request.auth para los controladores protegidos.

AuthGuard autentica, controla CSRF y aplica los metadatos Roles a los controladores administrativos. Solo Administrador del sistema accede a usuarios, empleados y roles; las escrituras revalidan al actor dentro de la transacción. Productos y stock habilita los tres roles originales, interpretando la jerarquía de actores de los casos de uso; también revalida al actor en cada escritura. Ventas, clientes y caja admiten los tres roles; saldo inicial y correcciones requieren Administrador o Administrativo General. Proveedores y compras admiten Administrador y Administrativo general. Presupuestos admite los tres roles. Reportes conserva esas restricciones según el tipo de consulta. Ocultar opciones en el menú complementa, pero no sustituye, la comprobación del servidor.

## 8 Política de seguridad y sesiones

### 8.1 Contraseñas

El alta local exige entre 12 y 256 caracteres y confirmación idéntica. La biblioteca argon2 genera un hash Argon2id con salt y parámetros incluidos en la representación almacenada. El código selecciona el tipo Argon2id, pero no fija explícitamente costos de memoria, tiempo y paralelismo: se utilizan los valores de la biblioteca instalada.

La tabla conserva el nombre Contraseña del modelo original y almacena un hash. Se amplió a VARCHAR(255) ASCII binario para no truncarlo. Ya existe restablecimiento administrativo desde la interfaz y un asistente local npm run reset-password: ambos cambian el hash e invalidan sesiones. Desde la edición 1.12 el usuario también puede cambiar su propia contraseña verificando la actual, con revocación de todas sus sesiones y auditoría en la misma transacción. Ver capítulo 30. No hay recuperación de la contraseña original, correo de recuperación o segundo factor.

### 8.2 Cookies y protección de solicitudes

La cookie se llama del_sol_session, es HttpOnly, usa SameSite Strict y se limita a Path /api. Su duración máxima es de 21.600 segundos. Secure se activa cuando NODE_ENV es production; para que funcione en producción habrá que servir el sistema mediante HTTPS y revisar el despliegue del proxy.

HttpOnly evita la lectura directa de la cookie desde JavaScript, pero no resuelve todas las consecuencias de una inyección de scripts. El token CSRF vive en memoria del frontend y en la base; Origin y X-CSRF-Token se comparan para operaciones autenticadas no seguras. Login valida Origin aunque no exista sesión previa.

### 8.3 Expiración acordada

| Regla | Valor | Efecto |
| --- | --- | --- |
| Inactividad | 5 horas o 18.000 segundos | Vence si no se registra actividad en ese intervalo |
| Vida absoluta | 6 horas o 21.600 segundos | Vence desde el login aunque haya actividad |
| Consulta /me | No renueva | Una pestaña abierta no mantiene la sesión por sí sola |
| Logout | Inmediato en servidor | Elimina el registro y limpia la cookie |

La sesión vence cuando se cumple cualquiera de los dos límites, incluyendo la igualdad exacta. Un acceso a las 08:00 sin actividad vence a las 13:00. Si se trabaja durante la jornada, el mismo acceso no supera las 14:00. touch solo actualiza actividad_en_ms y no modifica creada_en_ms.

### 8.4 Límites y controles pendientes

Throttler aplica un límite general de 120 solicitudes por minuto y un límite particular de cinco solicitudes por minuto al login y otro al cambio de contraseña propia. En la implementación actual el contador es local al proceso y por IP; reiniciarlo reinicia el contador. Las solicitudes malformadas o de origen rechazado también pueden consumir el cupo de login.

No hay almacenamiento distribuido del contador, CAPTCHA ni auditoría persistente de accesos. La auditoría de operaciones administrativas está implementada y se explica en 13.11. Se implementó revocación de las sesiones de una cuenta al desactivarla, restablecer o cambiar su contraseña, o modificar nombre de acceso, rol o vínculo. Para producción siguen pendientes TLS, proxy confiable, cabeceras, secretos, monitoreo y evaluación de seguridad productiva.

## 9 Capa de acceso a datos

### 9.1 Pool y configuración

DatabaseService crea un pool mysql2 con cinco conexiones, espera de conexiones habilitada, cola máxima de veinte solicitudes y tiempo de conexión de cinco segundos. Usa utf8mb4 y deshabilita multipleStatements. Valida que DB_PORT sea un entero entre 1 y 65.535 y exige las variables principales de conexión.

El pool abre conexiones cuando se necesitan. Configurar el servicio no crea tablas, no aplica migraciones y no confirma disponibilidad de MySQL durante cada etapa del arranque. Al cerrar la aplicación, onApplicationShutdown llama a pool.end para liberar recursos.

### 9.2 Consultas y límites de responsabilidad

Los valores de usuario, identificadores y tokens se envían como parámetros de execute. No se incorporan contraseñas a texto SQL concatenado. Los nombres de tablas son constantes del código, no entradas libres del cliente.

El pool se expone como propiedad readonly: eso impide reasignar la referencia en TypeScript, no vuelve inmutable la base. AdministrationRepository concentra las consultas del módulo de identidad y administra sus transacciones; AuthService conserva todavía acceso directo al pool. Los servicios de usuarios y empleados ya no construyen SQL.

### 9.3 Transacciones

create-admin crea Empleado, Usuario y usuario_seguridad en una transacción. La API ofrece la misma atomicidad para el alta combinada mediante AdministrationRepository. Un nombre de usuario duplicado revierte también el empleado recién insertado. Las escrituras administrativas bloquean primero las filas del rol administrador para revalidar permisos y proteger la continuidad de acceso.

Las ventas deben definir una unidad transaccional coherente entre comprobante, stock, caja y deuda, con control de concurrencia. Las transacciones de datos no vuelven atómicas las migraciones DDL: CREATE, ALTER, RENAME y DROP tienen reglas distintas en MySQL y requieren procedimientos de mantenimiento.

### 9.4 Cuenta de aplicación

La cuenta de aplicación se preparó con SELECT, INSERT, UPDATE y DELETE sobre del_sol_dev. La creación de tablas se ejecutó desde Workbench con una cuenta administradora. El objetivo de esa separación es impedir que una aplicación que opera datos se convierta también en una herramienta automática de modificación estructural.

No se deben copiar las credenciales reales al manual, al repositorio o a las respuestas API. El .env contiene configuración local. Las copias que incluyan hashes y sesiones deben tratarse como información sensible aunque no contengan contraseñas en texto claro.

## 10 Modelo de identidad y diccionario de datos

### 10.1 Respeto del diagrama de 2026

El diseño inicial permitía varios roles y añadía asignaciones de locales. El usuario indicó que debía respetarse el modelo original, por lo que la migración 003 sustituyó ese diseño por Usuario, Empleado y Rol. Los nombres, las relaciones y los campos de esas entidades se alinearon con Diagrama BD.drawio.

Se registran tres precisiones técnicas: autoincremento para los identificadores, unicidad de Usuario.Nombre para autenticar sin ambigüedad y ampliación del hash. El diagrama no indicaba tipo para Descripción de Rol; el script adopta CHAR(50). No se deben presentar estas elecciones como texto literal de la fuente.

### 10.2 Usuario

| Campo | Tipo SQL | Significado |
| --- | --- | --- |
| Id | INT, PK, autoincremento | Identidad de la cuenta |
| Nombre | CHAR(50), único, obligatorio | Nombre usado para iniciar sesión |
| Contraseña | VARCHAR(255), ASCII binario | Hash Argon2id; ajuste técnico de capacidad |
| Id_empleado | INT, FK, admite nulo | Referencia a Empleado.Id |
| Id_Rol | INT, FK, admite nulo | Único rol de la cuenta |

El alta administrada crea las dos referencias, aunque el esquema admite nulos para conservar lo especificado en el modelo. El frontend no debe asumir que todas las cuentas existentes tienen un empleado o rol no nulo.

### 10.3 Empleado y Rol

| Entidad y campo | Tipo SQL | Uso |
| --- | --- | --- |
| Empleado.Id | INT, PK, autoincremento | Identidad de la persona |
| Empleado.Nombre | CHAR(50), obligatorio | Nombre de la persona |
| Empleado.Apellido | CHAR(50), obligatorio | Apellido; registros migrados pueden contener cadena vacía |
| Empleado.Num_Documento | INT, admite nulo | Documento sin cargar hasta disponer del dato real |
| Empleado.Teléfono | CHAR(50), admite nulo | Teléfono de contacto |
| Rol.Id | INT, PK, autoincremento | Identidad del rol |
| Rol.Descripción | CHAR(50), obligatorio | Descripción usada por el mapa técnico de roles |

La migración conservó el nombre disponible en Empleado.Nombre sin inventar un apellido. Completar esos registros es una tarea de datos pendiente. El manual no incluye nombres, documentos ni teléfonos reales de empleados.

### 10.4 Tablas técnicas

usuario_seguridad contiene usuario_id como PK y FK, activo como booleano y las fechas creado_en y actualizado_en. Permite mantener metadatos de acceso separados de las columnas del modelo de negocio. MySQL puede representar BOOLEAN como tinyint(1) sin que eso sea una diferencia funcional.

sesiones contiene token_hash como PK de 64 caracteres, usuario_id como FK INT, csrf_token de 64 caracteres y dos BIGINT sin signo para milisegundos: creada_en_ms y actividad_en_ms. Tiene índices por usuario, creación y actividad. El hash de token no debe confundirse con el hash de contraseña: cumplen funciones diferentes y utilizan algoritmos distintos.

## 11 Migraciones y conservación de datos

### 11.1 Historial estructural

| Archivo | Finalidad | Consideración |
| --- | --- | --- |
| setup-development.sql | Crear base utf8mb4 | No sustituye las migraciones |
| setup-fresh-development.sql | Instalación limpia con el modelo vigente | Solo para base vacía; sustituye la secuencia histórica |
| 001_identity.sql | Primer esquema de identidad | Diseño inicial luego corregido |
| 002_sessions.sql | Incorporar sesiones | Estado anterior a la corrección del modelo |
| 003_original_identity.sql | Ajustar al modelo original | Conserva datos y archiva tablas anteriores |
| 004_remove_legacy.sql | Borrar tablas archivadas | Destructiva; requiere comprobar respaldo y estado |
| 005_audit.sql | Agregar auditoria_eventos | Una vez con permiso CREATE en una base existente; no altera el modelo original |
| 006_products_stock.sql | Catálogo y stock por local | Cuatro tablas, DECIMAL y estado técnico aprobados; ejecutar una vez |
| 012_suppliers.sql | Proveedores, facturas, pagos, notas y aplicaciones | Siete tablas; no vuelve a ejecutar las migraciones anteriores |
| 013_purchases.sql | Órdenes originales y recepciones parciales | Cinco tablas; aplicar una vez con cuenta administradora |
| 014_quotes.sql | Presupuesto, detalle y estado técnico | Tres tablas aprobadas; aplicar solo si faltan en una base histórica |
| 015_retail_corrections.sql | Historial de correcciones y anulaciones minoristas | Una tabla técnica aprobada; ejecutar una vez en la base activa |

No se reescribieron 001 y 002 para ocultar el cambio de diseño. Una base histórica se evalúa mediante sus migraciones pendientes. Para una instalación nueva vacía se dispone de setup-fresh-development.sql, que crea directamente las 45 tablas vigentes, incluidos proveedores, compras, presupuestos e historial minorista, y los tres roles. No se ejecutan después 001 a 015 sobre esa instalación limpia. Aún no existe tabla de control ni ejecutor automático de migraciones.

La migración 011_optional_stock.sql añade configuracion_stock y operacion_stock, dos tablas técnicas descritas en 14.9 a 14.13. No cambia las entidades del modelo original. El estado inicial del control es activado.

La secuencia continúa con 007_clients.sql (Zona, SubZona, Cliente, Cuenta_Cte y Pago_Cte), 008_wholesale_sales.sql (Remito, Detalle_Remito y remito_operacion), 009_movement_corrections.sql (movimiento_correccion) y 010_complete_sales.sql (ocho tablas aprobadas de minoristas, devoluciones y caja). Estas migraciones ya se aplicaron al entorno de desarrollo; evaluar el estado real antes de ejecutarlas en otra base.

La migración 013 ya fue aplicada a la base de desarrollo. Error 1142 significa que la conexión no tiene permiso CREATE; usar una cuenta administradora para el cambio de esquema, sin ampliar los permisos normales de la aplicación. Error 1050 indica una tabla ya existente: inspeccionar las cinco tablas antes de repetir el script. No borrar tablas ni datos para resolver ese mensaje.

La migración 015 agrega únicamente venta_minorista_correccion con claves a Venta_Minorista y Usuario. Se verifica el destino activo antes de ejecutarla: una recuperación anterior puede haber activado otra base de la familia de restauración. La cuenta habitual no recibe CREATE. La nueva versión de backups es 015 con 45 tablas; ver 32.11.

### 11.2 Procedimiento de la migración 003

El procedimiento verifica que no existan destinos parciales, que identificadores y longitudes quepan y que cada usuario tenga exactamente un rol. Si hay múltiples roles, no elige uno arbitrariamente. Crea las entidades originales, copia identificadores, hashes, rol, estado y fechas, y conserva las sesiones.

Al final usa una sentencia RENAME TABLE para archivar seis tablas con prefijo legacy_ y sufijo _003. Las tablas auxiliares de sesiones se sustituyen por su versión con FK hacia Usuario. Las verificaciones históricas compararon el administrador anterior con el nuevo sin mostrar el hash y confirmaron su preservación.

### 11.3 Limpieza legacy

El archivo 004 elimina primero sesiones y asignaciones archivadas y luego usuarios, locales y roles anteriores. No desactiva FOREIGN_KEY_CHECKS. Si surge una dependencia, debe revisarse en lugar de forzar el borrado. La existencia del archivo no demuestra que se haya ejecutado en una base concreta.

Se preparó una copia local JSON de estructuras y filas antes de la limpieza, dentro de backups. Ese archivo no es por sí solo un procedimiento automatizado de recuperación. Debe probarse una restauración en otra base y comprobar dependencias, tipos e identificadores antes de considerarlo un respaldo operativo suficiente.

### 11.4 Estado actual y prevención de errores

La migración 003 fue verificada durante octubre y la estructura vigente volvió a comprobarse al implementar identidad. Las primeras pruebas de identidad usaron cinco tablas; el esquema actual tiene 45 y conserva las identidades originales. La ejecución histórica de 004 no quedó confirmada. Antes de aplicar scripts en otra instancia, identificar servidor, base y estructura: no inferir su estado solo por el nombre de la conexión de Workbench.

No repetir scripts porque aparezcan en una carpeta. La recuperación de una ejecución parcial requiere inspeccionar tablas y restricciones. El DDL puede confirmar cambios aunque el script falle después. Detener los procesos de desarrollo durante una modificación estructural evita mezclar dos versiones del esquema y del código.

## 12 Decisiones de arquitectura y sus consecuencias

### 12.1 Aplicación modular en un proceso

Decisión adoptada: mantener una API NestJS modular y un frontend React. Permite desarrollar con un equipo reducido sin operar una red de servicios. La principal consecuencia es que los módulos comparten disponibilidad y despliegue; un problema del proceso puede afectar al conjunto.

La separación por servicios se evaluará solo si aparecen necesidades medibles de aislamiento o carga. Hoy no hay colas de trabajo, balanceador o despliegue distribuido implementados. Organizar carpetas por módulo prepara responsabilidades, pero no convierte automáticamente cada carpeta en un servicio independiente.

### 12.2 Sesiones persistidas y cookie opaca

Decisión adoptada: la sesión se resuelve en el servidor y se almacena en MySQL. El navegador no contiene los permisos como un token autosuficiente. Esto facilita invalidar una sesión y comprobar el estado del usuario, a costa de consultas de base por solicitud autenticada.

No se usan JWT de acceso ni refresh tokens. No deben añadirse solo por asociarlos con escalabilidad. Si se cambia el mecanismo habrá que preservar expiración, revocación, protección CSRF y el comportamiento entre pestañas, y justificar el impacto sobre la operación.

### 12.3 Modelo original como restricción

Decisión confirmada por el usuario: respetar los modelos de 2026. Una mejora técnica no autoriza a cambiar cardinalidades del negocio. El antecedente de varios roles se corrigió con una migración y conservación de datos, no suponiendo que el nuevo modelo era equivalente al original.

Para un campo de capacidad insuficiente, como Contraseña CHAR(50), se documenta la excepción de seguridad y su razón. La ampliación no cambia la entidad ni la referencia a empleado o rol. Futuras excepciones deberán tener el mismo registro explícito.

### 12.4 Herramientas diferidas

Docker se dejó para más adelante. La configuración por entorno y los comandos reproducibles buscan facilitar su incorporación, pero no existen Dockerfile ni compose documentados en el código inspeccionado. El funcionamiento durante cortes de internet tampoco está diseñado.

Tailwind y un ORM siguen sin adoptarse. El CSS actual permite mantener la paleta sin nuevas dependencias. Elegir un ORM implica decidir cómo representar nombres con tildes, claves y migraciones existentes. Cualquier cambio de herramientas requiere un caso concreto y verificación, no una migración de infraestructura por defecto.

## 13 Gestión de usuarios empleados y roles


La gestión de identidad conserva el esquema original de 2026. La auditoría agrega únicamente una tabla técnica mediante la migración 005, como se explica en 13.11.

### 13.1 Propósito y alcance

Gestionar las cuentas y los datos del personal desde Administración → Usuarios y permisos. Incluye las pestañas Usuarios y Empleados, búsqueda, paginación, alta, consulta, edición, activación, desactivación y restablecimiento administrativo de contraseña. Los roles se consultan y seleccionan; no se crean ni modifican.

Las fuentes son Diagrama BD.drawio y Diagrama Administrador del sistema V3.pdf del material de 2026. Alta, modificación y baja por estado corresponden a Gestionar Usuario. La administración de empleados utiliza solo Nombre, Apellido, Num_Documento y Teléfono del modelo original. La protección del último administrador y el cierre de sesiones por cambios de acceso son reglas técnicas de continuidad y seguridad incluidas en la propuesta aprobada, no nuevos campos del negocio.

### 13.2 Organización por capas

| Capa | Archivo o directorio | Responsabilidad |
| --- | --- | --- |
| Interfaz | apps/frontend/src/administration | Listados, formularios, mensajes y navegación |
| HTTP | users/users.controller.ts y employees/employees.controller.ts | Rutas y documentación Swagger |
| Aplicación | users/users.service.ts y employees/employees.service.ts | Validación, hash y reglas de operación |
| Persistencia | administration/administration.repository.ts | SQL parametrizado y transacciones |
| Validación | administration/validation.ts | Campos admitidos, longitudes, tipos y exclusiones |
| Seguridad | auth/roles.ts y auth/auth.guard.ts | Rol obligatorio validado en servidor |
| Caché | administration/no-store.interceptor.ts | Respuestas administrativas con Cache-Control no-store |

UsersModule y EmployeesModule importan AdministrationModule, que exporta el repositorio compartido. AppModule reúne los módulos. Los servicios no contienen consultas SQL; los controladores delegan reglas y acceso a datos.

### 13.3 Modelo conservado

- Usuario.Id, Nombre, Contraseña, Id_empleado e Id_Rol.
- Empleado.Id, Nombre, Apellido, Num_Documento y Teléfono.
- Rol.Id y Descripción.
- usuario_seguridad mantiene el estado activo sin agregar columnas a Usuario.
- sesiones se utiliza para revocar accesos, no para almacenar contraseñas.

Cada cuenta tiene un único rol. La creación requiere un empleado nuevo o existente; ambas alternativas son excluyentes. La edición admite dejar Id_empleado nulo porque el modelo original permite esa relación opcional. No se agrega una unicidad de empleado por cuenta: si varias cuentas comparten empleado, editar sus datos afecta a todas esas vinculaciones.

No se realiza eliminación física de usuarios o empleados desde la API. La baja desactiva la cuenta y conserva referencias. No se agregan restricciones de documento único ni campos fuera del diagrama.

### 13.4 Reglas de acceso

Solo Administrador del sistema puede consultar o modificar usuarios, empleados y el catálogo de roles. Administrativo general y Administrativo de ventas reciben 403 incluso llamando directamente a la API. La opción Usuarios y permisos se oculta para esos roles, pero la protección efectiva es el guard del backend.

El guard global verifica sesión y metadatos Roles. Para escrituras, mantiene la comprobación exacta de Origin y X-CSRF-Token. Las consultas se responden con no-store y nunca proyectan Contraseña, password_hash ni otros hashes.

Dentro de cada transacción de escritura se vuelve a comprobar que el actor siga activo y sea administrador. Esto evita confiar únicamente en los datos de sesión leídos antes de comenzar una operación concurrente.

### 13.5 Protección del último administrador

Todas las escrituras administrativas bloquean primero las filas de Rol con descripción Administrador del sistema, siempre en el mismo orden. Ese bloqueo serializa los cambios del módulo sin alterar el esquema. Después se comprueba al actor y se consulta la cuenta objetivo.

Si una cuenta es el último administrador activo, el módulo rechaza con 409 su desactivación o el cambio a otro rol. Cuando hay más de uno, esas acciones se permiten. La comprobación usa lectura con FOR UPDATE dentro de la misma transacción que la escritura.

Las operaciones directas desde Workbench y otros scripts externos pueden eludir esta regla de aplicación. La protección no es un CHECK de la base ni reemplaza la administración responsable del servidor. Los scripts locales de creación de administradores siguen siendo el procedimiento de recuperación.

### 13.6 Altas y edición

El alta combinada recibe datos de cuenta, rol, empleado y contraseña confirmada. Genera el hash Argon2id antes de tomar bloqueos, luego crea Empleado, Usuario y usuario_seguridad en una transacción. Si el nombre de usuario ya existe, se devuelve 409 y se revierte también el empleado creado durante el intento.

El alta con empleado existente comprueba su existencia y no crea otro legajo. También puede registrarse un empleado sin cuenta desde la pestaña Empleados y vincularlo posteriormente.

La edición de usuario modifica solo nombre de acceso, rol y referencia al empleado. Los datos de la persona se editan en Empleados. Cambiar nombre de acceso, rol o vínculo revoca las sesiones de esa cuenta. Si se modifica la propia cuenta, la interfaz solicita volver a ingresar.

La desactivación revoca sesiones. La activación no recupera sesiones anteriores: la cuenta debe autenticarse de nuevo. Un restablecimiento de contraseña actualiza el hash y elimina las sesiones en una misma transacción; no reactiva por sí solo una cuenta inactiva.

### 13.7 Validación

| Dato | Regla |
| --- | --- |
| Usuario, nombre y apellido | Texto obligatorio de 1 a 50 caracteres, recortado en extremos |
| Documento | Opcional; entero positivo hasta 2147483647, según INT original |
| Teléfono | Opcional; texto de hasta 50 caracteres |
| Rol | Identificador entero de uno de los tres roles conocidos |
| Contraseña nueva | Entre 12 y 256 caracteres y confirmación idéntica |
| Página | Entero positivo, máximo 1000000 |
| Tamaño de página | De 1 a 50; la interfaz utiliza 10 |
| Búsqueda | Texto de hasta 100 caracteres |
| Estado | all, true o false para filtrar; booleano real para modificar |

Se rechazan campos desconocidos y tipos incorrectos. La búsqueda usa LOCATE con parámetros y no interpreta el texto como SQL o comodines libres. Los datos se validan en el servidor aunque el navegador también aplique restricciones.

### 13.8 API

| Método y ruta | Uso |
| --- | --- |
| GET /api/usuarios | Listado con search, page, pageSize y active |
| GET /api/usuarios/:id | Detalle de la cuenta y su empleado |
| POST /api/usuarios | Alta combinada o vinculación a empleado existente |
| PATCH /api/usuarios/:id | Actualizar username, roleId y employeeId |
| PATCH /api/usuarios/:id/status | Activar o desactivar con active booleano |
| POST /api/usuarios/:id/password | Nueva contraseña y revocación; devuelve 204 |
| GET /api/empleados | Listado con búsqueda y paginación |
| GET /api/empleados/:id | Consultar empleado |
| POST /api/empleados | Crear empleado sin cuenta |
| PATCH /api/empleados/:id | Actualizar datos personales |
| GET /api/roles | Catálogo de roles originales |

Los listados devuelven items, total, page y pageSize. Las escrituras devuelven el registro sin secretos, salvo el restablecimiento que devuelve 204. Swagger describe los cuerpos y el encabezado CSRF.

Ejemplo de alta con empleado nuevo; los valores son ilustrativos y no son una cuenta predeterminada:

```json
{
  "username": "operador_ejemplo",
  "roleId": 3,
  "employee": {
    "name": "Nombre",
    "surname": "Apellido",
    "document": null,
    "phone": null
  },
  "password": "elegir-una-clave-propia",
  "confirmation": "elegir-una-clave-propia"
}
```

El ID del rol debe obtenerse de GET /api/roles: no se asume que el valor 3 pertenezca al mismo rol en todos los servidores. Para empleado existente se envía employeeId en lugar de employee. No se envían ambos.

### 13.9 Interfaz

Se conserva la paleta arena y ámbar, el logo y el menú lateral. El módulo presenta dos pestañas y formularios separados para cuenta, empleado y restablecimiento. La selección de empleados existentes permite buscar y paginar, sin limitarse a los primeros registros del catálogo.

Las tablas tienen desplazamiento horizontal dentro de su contenedor en móvil y encabezados semánticos. Los botones mantienen una altura mínima de 44 px. Hay estados de carga, lista vacía, error, reintento y confirmación. La desactivación pide confirmación; la contraseña nueva permanece oculta y el formulario se desmonta al guardar o cancelar.

Una respuesta 401 devuelve al login. Un 403 se muestra como falta de permisos. No se guardan contraseñas ni datos de formularios en localStorage. La sincronización de /auth/me actualiza el usuario en memoria si cambian sus datos o rol.

### 13.10 Pruebas y límites

Compilar desde apps/backend con npm run build y ejecutar:

```sh
node --test test/administration.rules.test.mjs test/administration.integration.test.mjs
```

Las pruebas de reglas cubren validación, protección del último administrador y revalidación transaccional del actor. La integración usa MySQL de desarrollo y crea cuentas temporales para comprobar permisos, CSRF, altas, edición, estado, restablecimiento, ausencia de hashes, paginación, caché y rollback por duplicados, también con dos altas concurrentes del mismo usuario. Solo elimina sus propios registros de prueba.

También se ejecuta la regresión del login. La verificación del navegador utiliza API y base reales con cuentas temporales, prueba formularios y vinculación existente, y comprueba móvil sin desborde ni errores JavaScript. No se modifican cuentas existentes durante las pruebas.

Los permisos de clientes, ventas y caja están implementados; proveedores y compras se restringen a Administrador y Administrativo general. No hay una pantalla para inventar permisos o roles personalizados, ni borrado de empleados, ni control de versión de formularios para resolver ediciones simultáneas: las escrituras se serializan y la última edición válida se conserva. Las copias de seguridad del caso de uso tienen su módulo administrativo dedicado y se explican en el capítulo 28.

### 13.11 Auditoría de operaciones administrativas

#### Alcance y fuente

El informe original de 2026 (Grupo0_Informe.pdf, página 9, Registro y trazabilidad de las operaciones) requiere conservar qué se hizo, cuándo y quién lo hizo. La ubicación en MySQL y la pantalla administrativa son decisiones de implementación aprobadas durante el desarrollo.

El módulo registra operaciones confirmadas por la API: creación y edición de usuarios y empleados, activación/desactivación, cambios de rol o vinculación, restablecimiento y cambio de contraseña propia. Productos, marcas, ingresos/egresos y cambios de mínimo también se auditan con proyecciones explícitas; el capítulo 14 explica su alcance. El alta combinada genera un evento para el empleado y otro para el usuario dentro de la misma transacción. Una edición o cambio de estado sin cambios efectivos no agrega un evento. Los cambios de rol se registran como edición con el ID anterior y posterior.

No registra solicitudes de lectura, login/logout, rechazos, errores técnicos, SQL ejecutado en Workbench ni asistentes de consola de recuperación/alta inicial. Esas fuentes requieren instrumentación adicional; este módulo no pretende ser un registro de absolutamente todo lo ocurrido. No reconstruye actividad previa.

#### Instalación

En una base existente, ejecutar una sola vez `database/migrations/005_audit.sql` con una cuenta que tenga permiso CREATE, antes de usar la versión del backend que escribe auditoría. No ejecutar de nuevo el instalador limpio. Error 1142 con `CREATE command denied` significa que la conexión de Workbench no tiene ese permiso: usar una conexión administradora; no cambiar las credenciales del .env por root.

Para una base nueva vacía, `database/setup-fresh-development.sql` ya incluye la tabla: 44 tablas en total y tres roles. No ejecutar 005 después. No se modificaron columnas ni relaciones de Usuario, Empleado o Rol.

El backend no crea tablas al iniciar. Si la tabla falta o no se puede escribir, la operación administrativa falla y se revierte. Esto evita confirmar un cambio que no puede auditarse.

#### Capas y transacciones

| Capa | Archivo | Responsabilidad |
| --- | --- | --- |
| Interfaz | apps/frontend/src/audit/AuditPage.tsx | Filtros, paginación, detalle y estados |
| HTTP | apps/backend/src/audit/audit.controller.ts | GET y documentación Swagger; solo administrador |
| Aplicación | audit.service.ts y audit.query.ts | Validación de filtros, IDs y fechas |
| Persistencia | audit.repository.ts | SQL parametrizado de consulta |
| Escritura | audit.writer.ts | Proyección permitida y evento dentro de la transacción de negocio |

UsersService y EmployeesService llaman a writeAudit con la conexión recibida de AdministrationRepository.transaction. Si la escritura del evento falla, se ejecuta rollback de los datos y de los eventos previos de la misma operación. El actor proviene de la sesión y su acceso administrativo vuelve a comprobarse dentro de la transacción. El navegador no elige el actor ni puede insertar eventos.

#### Tabla técnica auditoria_eventos

| Columna | Contenido |
| --- | --- |
| id | INT autoincremental, identidad del evento |
| fecha_ms | BIGINT UNSIGNED, instante UTC en milisegundos |
| actor_id / actor_nombre | ID y copia del nombre de acceso en el momento del evento |
| modulo / accion | Catálogos controlados por el servidor |
| registro_id | ID del usuario o empleado afectado |
| detalle | JSON con before y after de campos explícitamente permitidos |

No hay claves foráneas hacia actor o registro: el historial no depende de que esas filas continúen existiendo. El nombre histórico se conserva aunque luego se renombre la cuenta. Los índices cubren fecha/ID, actor/fecha e identificación de módulo/acción/fecha. Las búsquedas parciales con LOCATE, especialmente dentro del JSON, pueden recorrer filas; acotar fechas mejora la consulta y habrá que medir antes de escalar volúmenes grandes.

Los datos de usuario conservados son username, roleId, employeeId y active. Los del empleado son name, surname, document y phone. No se serializa el body HTTP ni las sesiones. Restablecer una contraseña solo registra la acción y el ID, con before/after nulos: nunca contraseña, hash, cookie ni token CSRF.

#### Acceso desde la ventana principal

Ingresar como Administrador del Sistema y abrir Administración → Auditoría. La opción se oculta a los otros dos roles y ambos endpoints también rechazan esos accesos con 403. La tabla muestra fecha y hora, usuario actor, módulo, actividad, registro afectado y resultado Confirmado. Los detalles muestran valores anteriores y posteriores; no permiten editar ni eliminar eventos.

La búsqueda aplica al pulsar Buscar o Enter. Los filtros se combinan con AND: texto libre, nombre del actor, desde/hasta, módulo y tipo de actividad. El texto libre consulta nombres, códigos de módulo/acción, IDs de registro y datos permitidos del detalle. El filtro de usuario busca al que realizó la acción, no a la cuenta afectada. Hay accesos Hoy, Últimos 7 días y Este mes, y Limpiar filtros.

Se muestran diez eventos por página, más recientes primero con desempate por ID. No se carga todo el historial al navegador. Incluye carga, vacío, error, reintento y actualización manual; cancela consultas obsoletas. En móvil la tabla tiene desplazamiento horizontal dentro de su contenedor. Ver detalle mueve el foco al encabezado del panel; Cerrar detalle lo devuelve al botón de origen.

#### API y fechas

- `GET /api/auditoria`: items, total, page y pageSize. Sin JSON de detalle en el listado.
- `GET /api/auditoria/:id`: evento y detail.before/detail.after; 404 si no existe.
- Ambos requieren sesión de administrador y responden Cache-Control: no-store. No existen POST, PATCH ni DELETE públicos para auditoría.

Filtros: search (máximo 100 caracteres), user (nombre parcial, máximo 50), actorId (ID exacto opcional por API), module (usuarios/empleados/productos/marcas/stock), action (crear/editar/activar/desactivar/restablecer_password/ingreso/egreso), from/to (AAAA-MM-DD), page y pageSize (1 a 50, predeterminado 10). Page no supera 1.000.000. Se rechazan campos desconocidos, parámetros repetidos como arreglos, fechas imposibles y rangos invertidos.

Las fechas corresponden a Argentina UTC-03:00. El día final es inclusivo: from=2026-12-14 y to=2026-12-14 equivalen a fecha_ms >= 2026-12-14T03:00:00Z y < 2026-12-15T03:00:00Z. La respuesta usa ISO UTC; la pantalla la presenta con America/Argentina/Buenos_Aires. Los accesos rápidos usan esa misma zona, no la del equipo del visitante.

#### Pruebas y límites

Compilar backend y ejecutar `node --test test/audit.rules.test.mjs test/audit.integration.test.mjs` desde apps/backend; `npm test` ejecuta además la regresión completa. La integración requiere MySQL de desarrollo y migración 005 aplicada. Crea cuentas temporales con prefijo aleatorio y elimina únicamente sus eventos y registros; nunca ejecutarla en producción.

Se comprueban permisos en listado y detalle, caché, filtros combinados, SQL como texto literal, paginación, bordes exactos del día argentino, nombre histórico, ausencia de secretos, datos anteriores/posteriores y rollback ante fallo del evento. La integración administrativa verifica las cinco actividades y que altas revertidas no creen eventos fantasma.

La API es de solo lectura; esto no vuelve el historial inalterable frente a un administrador de MySQL o quien tenga acceso a las credenciales de escritura. No se implementaron firma individual de eventos, exportación o limpieza automática de ese historial. auditoria_eventos está incluida en el módulo completo de backups del capítulo 28; la firma de sus paquetes no convierte cada evento SQL en inalterable. Los logs técnicos del servidor siguen siendo un mecanismo separado.

### 13.12 Ventanas de administración y auditoría

Nuevo usuario, Editar usuario, Nuevo empleado, Editar empleado y Restablecer contraseña se presentan en ventanas. Cada formulario conserva su estado de envío, su validación y sus mensajes de error. El detalle de Auditoría también se abre en una ventana amplia, con las columnas Antes y Después y los filtros del listado conservados. Ver 24.2 y 24.6.

## 14 Productos marcas y stock por local


### 14.1 Alcance y correspondencia original

Fuentes: Diagrama BD.drawio y DER Del Sol.drawio de TALLER 2026, informe final y casos de uso Administrativo de Ventas V7. Se implementan catálogo, marcas, existencias por local, mínimos, ingresos/egresos manuales y consulta de movimientos. El capítulo describe el catálogo y los movimientos manuales. Las ventas y las recepciones tienen sus propios circuitos en los capítulos 16 y 25; las transferencias y la valorización de inventario siguen pendientes.

Se conserva el nombre Produto, tal como aparece en el diagrama físico. La API y la interfaz hablan de productos. No se agregan categorías, tipos, relación a proveedor, asignaciones de usuarios a locales ni una entidad Local ausentes en ese modelo físico. El informe menciona tipo y proveedor; esa diferencia queda pendiente de resolver al desarrollar las relaciones correspondientes, sin inventar columnas.

### 14.2 Tablas y ajustes aprobados

| Tabla | Columnas |
| --- | --- |
| Marca | Id INT, Descripción CHAR(50), admite NULL como en el original |
| Produto | Id INT, Código CHAR(20), Nombre CHAR(100), Id_Marca INT, Precio_Minorista, Precio_Mayorista y Precio_Compra |
| Stock_Producto | Id INT, Id_Producto INT, Stock INT, Stock_Minimo INT, Local INT(1) |
| producto_estado | producto_id INT como PK/FK y activo BOOLEAN; tabla técnica |

El usuario aprobó sustituir los tres FLOAT(22,2) del diagrama por DECIMAL(22,2) y separar el estado en producto_estado. Los precios mantienen la nulabilidad original. Se usan autoincrementos, código único, FK a marca y producto, y unicidad de producto/local como precisiones técnicas de integridad. CHECK impide precios, saldos y mínimos negativos. No hay borrado físico en la API.

La baja lógica responde al caso de uso Cambiar estado del producto aunque el diagrama físico no tenga Estado. Solo se permite cuando no hay existencias en ningún local, incluso uno retirado de la configuración. Se conserva el producto, su marca, el stock y su historial. La reactivación permite operar de nuevo. Una edición de catálogo no cambia las existencias.

### 14.3 Migración y configuración

La migración 006_products_stock.sql crea solo estas cuatro tablas en la base existente. Se ejecutó con acceso administrador, conservando las seis tablas anteriores, las identidades y los eventos demo. MySQL confirma DDL por sentencia; no repetir una migración parcial sin inspeccionar el estado. El backend no crea ni sincroniza tablas al iniciar.

El instalador setup-fresh-development.sql incorpora el esquema completo de 44 tablas y tres roles para una base nueva vacía. Fue comprobado en una base temporal independiente, luego eliminada. No ejecutar 001 a 014 sobre una instalación nueva hecha con ese archivo.

STOCK_LOCALS define los valores habilitados del campo Local original, por defecto 1,2,3. Se admiten entre uno y veinte IDs distintos, enteros positivos dentro de INT. INT(1) conserva el tipo original y su ancho de presentación histórico: no limita el valor a un solo dígito. No existe una asignación de usuarios a locales; los roles habilitados trabajan sobre los locales configurados.

Al crear un producto se crean filas de Stock_Producto con saldo y mínimo cero para cada local habilitado. Un local agregado después se inicializa en cero al registrar su primer movimiento desde el producto o desde otro registro de stock. Retirar un local de STOCK_LOCALS no borra sus existencias: se sigue viendo en Todos los locales y deberá volver a habilitarse para moverlas. El control de baja incluye todos los locales persistidos.

### 14.4 Precios exactos

El servidor recibe y devuelve los importes como cadenas decimales, por ejemplo "1234.56". No utiliza Number ni parseFloat para almacenar o formatear dinero. La validación acepta hasta veinte enteros y dos decimales, normaliza ceros y completa los centavos. Rechaza negativos, exponentes, miles, más decimales y números JSON que ya podrían haber perdido precisión. Vacío, ausencia o null significan precio no definido, no cero.

La pantalla admite coma o punto decimal y los envía normalizados con punto. Muestra moneda argentina mediante separación textual de miles y centavos, conservando incluso 99999999999999999999.99. Los campos vacíos se muestran como Sin precio. Todavía no se calculan impuestos, márgenes ni totales de venta.

### 14.5 Transacciones, concurrencia y reintentos

ProductsRepository abre una transacción READ COMMITTED solo para esa operación, revalida que el actor siga activo y pertenezca a uno de los roles habilitados, y toma bloqueos en el orden actor → producto → stock. No modifica el aislamiento por defecto del pool ni el de otros módulos.

READ COMMITTED evita conservar una instantánea anterior a la espera por el bloqueo de producto. Es necesario, por ejemplo, si una baja espera a un ingreso concurrente: al obtener el bloqueo debe ver las nuevas existencias. También evita que un movimiento lea el producto como activo después de que otra operación lo haya dado de baja. La prueba de integración verifica que baja e ingreso simultáneos no puedan confirmarse ambos.

Ingresos y egresos requieren producto, local, cantidad entera positiva y motivo de hasta 200 caracteres. El servidor comprueba producto activo, rango INT y saldo suficiente antes de escribir. No existe una operación pública que reemplace directamente el saldo. El cambio de mínimo se valida por separado y conserva las existencias. No se crean compras, remitos, facturas ni movimientos de caja con una entrada manual.

Saldo y evento de auditoría se escriben con la misma conexión y transacción. Si falla el evento, ambos se revierten. Dos egresos simultáneos no pueden consumir las mismas unidades. Duplicados, falta de saldo y conflictos de bloqueo se responden con 409; entradas inválidas con 400.

Cada movimiento incluye requestId UUID v4 generado en el formulario. Bajo el bloqueo del actor, el servidor busca ese identificador en los eventos de stock de ese mismo actor. Reintentar los mismos datos devuelve el resultado confirmado con replayed=true y no cambia otra vez el saldo ni crea otro evento. Reusar la clave con datos diferentes responde 409. La garantía se limita al mismo actor y a eventos conservados; no debe purgarse el historial sin definir antes la retención de estas claves.

Si hay un error de red o un 5xx, el formulario conserva el UUID y el payload, bloquea su edición y ofrece Reintentar mismo movimiento. Un error de validación o conflicto permite corregir los datos. Antes de abandonar un intento sin confirmación e iniciar otro, el usuario debe consultar el historial. No existe una cola de movimientos sin conexión.

### 14.6 Permisos y API

Gestionar Productos corresponde a Administrativo de Ventas. Se habilita también a Administrativo General y Administrador del Sistema según la jerarquía de actores del material de 2026. AuthGuard comprueba estos roles y las escrituras revalidan al actor dentro de la transacción. No se agregan roles ni se altera el permiso de administración de cuentas o de auditoría general.

| Método y ruta | Función |
| --- | --- |
| GET /api/productos/opciones | Locales habilitados |
| GET /api/productos | Catálogo paginado con búsqueda, marca y estado |
| GET /api/productos/:id | Detalle de producto y precios exactos |
| POST /api/productos | Alta, estado activo y filas de stock cero |
| PATCH /api/productos/:id | Datos originales y precios |
| PATCH /api/productos/:id/status | Baja lógica o reactivación |
| GET /api/marcas | Búsqueda paginada de marcas |
| POST /api/marcas | Alta de marca |
| PATCH /api/marcas/:id | Edición de descripción |
| GET /api/stock | Stock por producto y local |
| PATCH /api/stock/:id/minimo | Cambiar Stock_Minimo de esa fila |
| GET /api/stock/movimientos | Historial exclusivo de stock |
| POST /api/stock/movimientos | Ingreso o egreso manual idempotente |

Listados: page predeterminado 1, pageSize predeterminado 10 y máximo 50, page hasta 1.000.000. Las búsquedas son parametrizadas con LOCATE. Código y nombre admiten búsqueda parcial; marca se filtra por texto o brandId exacto en la API. Stock permite local, active y level=all/low/out. low significa Stock < Stock_Minimo; out significa Stock=0. Los filtros se combinan con AND.

Movimientos permite código/nombre, local, usuario actor, desde/hasta y actividad ingreso/egreso/editar (cambio de mínimo). Las fechas usan el mismo límite inclusivo UTC-03 de auditoría y se presentan en hora argentina. Rechaza module, actorId y cualquier parámetro ajeno a esa consulta: no expone auditoría de usuarios o empleados a los otros roles. Todas las rutas requieren sesión; escrituras además Origin y X-CSRF-Token. Las respuestas llevan Cache-Control: no-store. Swagger documenta cuerpos, tipos y filtros.

### 14.7 Interfaz, capas y auditoría

Desde Operaciones → Productos y stock se accede a Productos, Stock por local, Marcas y Movimientos. La selección de marca del formulario tiene búsqueda y paginación; no se limita a las primeras diez marcas. Incluye estados de carga, error y reintento, vacío, mensajes de confirmación y controles de foco. Cada listado mantiene su identidad al cambiar de pestaña para evitar interpretar marcas como productos durante una carga. Las tablas se desplazan dentro de su contenedor en móvil.

La capa HTTP está en products.controller.ts; contratos Swagger en products.api-models.ts; validaciones en products.validation.ts; configuración en products.config.ts; reglas en products.service.ts y SQL/transacciones en products.repository.ts. Frontend separa ProductsPage, ProductForms, BrandPicker y contratos/request/formato en api.ts. Conserva la paleta y los tamaños de controles existentes.

La auditoría general incorpora módulos productos, marcas y stock, y acciones ingreso/egreso. Registra quién creó o modificó el catálogo y el estado, con proyecciones permitidas; el detalle de stock incluye producto, código, nombre, local, mínimo, cantidad, motivo, saldo antes/después y requestId. El historial de movimientos se consulta desde esa misma tabla técnica, sin inventar una nueva entidad de negocio. No se almacenan contraseñas ni tokens. La auditoría general continúa exclusiva del administrador; el historial de stock se comparte solo con los roles del módulo.

### 14.8 Verificaciones y límites

La cobertura de productos forma parte de la suite general; el resultado vigente de 45 pruebas generales y una de stock opcional está documentado en 27.12. Las nuevas cubren precisión máxima DECIMAL, campos originales y límites, locales configurables, actor revocado, permisos de los tres roles, CSRF, código duplicado, stock inicial por local, mínimo y filtros, reintentos, egresos concurrentes, baja con existencias, carrera baja/ingreso, rollback de catálogo y stock ante fallo de auditoría, paginación y Swagger. Se ejecutan con registros temporales propios y se limpian al finalizar; nunca contra producción.

El recorrido real de navegador con MySQL verifica marca fuera de la primera página, precios con coma, creación/edición, ingreso y egreso, mínimo, filtros e historial, rechazo de baja con stock, baja/reactivación, acceso del rol de ventas y escritorio/móvil sin errores JavaScript. El instalador limpio fue probado aparte. No se certifica carga productiva ni una reinstalación de dependencias mediante npm ci.

La relación entre pedido, proveedor y productos se implementa en el capítulo 25. Permanecen pendientes los tipos mencionados en el informe, la relación directa de catálogo con proveedores, las transferencias entre locales, reportes de valorización, reservas de stock, edición optimista de catálogo y políticas de conservación del historial. Las ediciones simultáneas de catálogo se serializan y prevalece la última confirmada; no existe control de versión de formulario. Ventas y devoluciones ya utilizan la regla transaccional de stock en el servidor.

### 14.9 Control de stock opcional y operación

Administración → Control de stock permite activar o desactivar el control para todos los usuarios y locales. Solo el Administrador del sistema puede cambiarlo. El estado se conserva en MySQL al reiniciar y el modo inicial es activado. Los mensajes de configuración y el estado se muestran únicamente en esta sección de Administración: no hay un aviso general en Inicio, Ventas, Clientes ni los otros módulos.

Activado, las ventas verifican existencias y descuentan unidades. Desactivado, las ventas minoristas y mayoristas se pueden confirmar con stock cero o sin fila de producto/local, sin descontar unidades. Las devoluciones y correcciones tampoco modifican existencias. Productos activos, precios válidos, cantidades, permisos, cobros, caja y cuentas corrientes siguen siendo obligatorios.

Los ingresos/egresos y cambios de mínimo manuales se rechazan con un mensaje explícito mientras el control está desactivado. No se informa éxito de un movimiento que no ocurrió. La baja de un producto deja de depender de existencias congeladas, conservando el estado lógico del catálogo.

### 14.10 Persistencia técnica y correspondencia del modelo

La migración 011 agrega configuracion_stock, con una fila de identidad 1, indicador activo y versión, y operacion_stock, con referencia a un remito mayorista o una venta minorista e indicador de si afectó existencias. Las referencias son excluyentes, únicas y tienen claves foráneas con limpieza en cascada. No se agregaron columnas a las entidades originales.

Las ventas anteriores a la migración se consideran controladas porque descontaban stock. Las nuevas guardan su modo dentro de la misma transacción de venta. Devolver una venta realizada sin control no repone unidades al reactivar la opción. Una corrección de remito realizada sin control conserva las existencias y deja esa venta fuera de posteriores ajustes automáticos de stock; sus cantidades, importes y cuenta se actualizan según las reglas de corrección.

Al incorporar la migración 011, el instalador contaba con 29 tablas y tres roles. El instalador vigente, ampliado hasta 014, tiene 44 tablas. Una base ya creada hasta 010 requiere aplicar 011 una sola vez con cuenta administradora. La cuenta del .env mantiene permisos de datos, sin CREATE. No se crean tablas al arrancar ni se repite la migración sobre una instalación que ya las incluya.

### 14.11 API, permisos y transacciones del ajuste

GET /api/configuracion/stock devuelve enabled y version a los tres roles operativos. PATCH sobre la misma ruta requiere Administrador, cookie, origen permitido, CSRF y un cuerpo con enabled booleano y expectedVersion entero. Se revalida el actor dentro de la transacción. Una versión desactualizada produce 409 para evitar sobrescribir otro cambio; la pantalla confirma el estado después de recibir éxito.

Cada operación que puede afectar stock lee la configuración con bloqueo compartido antes de bloquear cuenta, caja y productos. El cambio administrativo toma un bloqueo exclusivo, espera las operaciones en curso y registra estado anterior/posterior en auditoría. Si falla la auditoría se revierte el cambio. La decisión no depende de una caché ni de lo que muestre el navegador.

```ts
// Extracto de settings/stock-policy.ts: leer y mantener estable el modo.
const [rows] = await connection.execute<RowDataPacket[]>(
  "SELECT activo,version FROM configuracion_stock WHERE id=1 FOR SHARE",
);
return Boolean(rows[0].activo);
```

FOR SHARE mantiene compatible la lectura entre operaciones comerciales y obliga al cambio administrativo a esperar su finalización. La lectura se hace en la misma conexión y transacción que la venta. Una repetición de venta ya confirmada recupera su resultado original, aunque el modo haya cambiado después, sin duplicar stock, cobros ni deuda.

### 14.12 Presentación y recorrido por capas

HomePage ofrece Control de stock dentro del acordeón Administración y restringe la opción al Administrador. StockSettingsPage consulta la API al entrar, muestra el estado, el alcance y el botón Activar control de stock o Desactivar control de stock. Los estados de carga, envío y error pertenecen a esa pantalla; no se realizan consultas globales desde HomePage para publicar avisos en otros módulos.

En backend, SettingsModule publica el contrato y StockSettingsService coordina versión, permisos y auditoría. stock-policy.ts concentra lectura del modo y persistencia del origen controlado de una venta. SalesService, CommerceService, ProductsRepository y MovementCorrectionsService aplican la política en sus transacciones. El módulo de auditoría permite consultar los cambios de configuración sin editar el historial.

### 14.13 Reactivación, pruebas y límites

Las existencias quedan congeladas durante la desactivación. Antes de volver a usar control hay que revisar el inventario físico y, con el modo activado, registrar los ajustes necesarios mediante movimientos autorizados. No hay reconstrucción retroactiva automática de las operaciones realizadas sin control.

Además de la suite general, stock-mode.integration.mjs verifica el cambio global en una base desechable independiente: permisos, CSRF, validación, versiones concurrentes, persistencia, ventas con stock cero y fila ausente, devoluciones sin reposición ficticia, ventas históricas, correcciones, reintentos tras cambiar modo y rollback si falla auditoría. Nunca ejecutar esa prueba en la base de trabajo del usuario.

El comando npm run test:stock-mode -w @del-sol/backend exige DB_NAME con el prefijo del_sol_stock_test_ y doce dígitos hexadecimales, y STOCK_MODE_TEST_DATABASE coincidente. La base debe tener el esquema instalado; después de la prueba se descarta exclusivamente esa base aislada. El recorrido de navegador verifica la opción administrativa, el estado limitado a esa sección y los botones finales Ver remito de ambas modalidades.

### 14.14 Ventanas del catálogo y del stock

Nuevo producto, Editar producto, Nueva marca, Editar marca, Registrar movimiento y Editar mínimo utilizan la misma ventana compartida. El local del movimiento y el mínimo actual siguen proviniendo del registro elegido. El cambio de presentación no altera existencias ni precios por sí solo. Ver 24.2 y 24.5.

## 15 Clientes zonas y cuentas corrientes

### 15.1 Modelo original y ajustes aprobados

Se conservan Zona, SubZona, Cliente, Cuenta_Cte y Pago_Cte. Cliente mantiene su clave id y su relación IdZona; no se inventó una columna de subzona en Cliente. SubZona pertenece a Zona y se administra como catálogo. El CUIT opcional se transporta como cadena para conservar el BIGINT original sin pérdida de precisión; no se implementa validación fiscal del CUIT.

El usuario aprobó DECIMAL(22,2) para Saldo y Monto, reemplazando la ambigüedad de Saldo y el FLOAT original de pagos. Cada cliente tiene una cuenta única. Las claves foráneas y restricciones complementan las validaciones del servicio. La baja es lógica y requiere saldo cero; se permite reactivar.

### 15.2 Recorrido por capas

La interfaz de apps/frontend/src/clients consulta la API y presenta nombre, zona, saldo, vencido y próximo vencimiento. Información ampliada muestra contactos y demás datos. Editar contiene la baja. Los buscadores de zona y subzona admiten búsqueda y paginación; una zona encontrada no implica una subzona seleccionada.

En apps/backend/src/clients los controladores reciben datos y los servicios aplican permisos, validación y transacciones SQL parametrizadas. clients.overdue.ts calcula la antigüedad. El servidor filtra clientes vencidos antes de contar y paginar; filtrar solamente la página visible produciría totales incorrectos.

### 15.3 Saldo inicial y pagos

Administrador del Sistema y Administrativo General pueden registrar una única carga inicial con motivo obligatorio y auditoría. Es una deuda anterior al sistema, no una venta ficticia ni un ajuste libre repetible. Los tres roles pueden consultar clientes y registrar pagos permitidos.

Los pagos positivos no pueden superar la deuda. La nueva operación debe vincularse con una caja abierta propia; si se omite la selección, solo puede resolverse automáticamente cuando hay exactamente una caja propia abierta. Los pagos históricos no se asignan retroactivamente a una caja. Medio, referencia y observación se conservan en la trazabilidad sin añadir columnas arbitrarias al Pago_Cte original.

### 15.4 FIFO y deuda vencida

Cada pago consume la deuda más antigua. Un pago parcial mantiene la fecha del cargo pendiente: no reinicia sus treinta días. Se considera vencido cuando transcurrieron estrictamente más de treinta días; al cumplir exactamente treinta, vence hoy. Las fechas de deuda inicial se obtienen de su auditoría y las de ventas de remito_operacion; no se inventa antigüedad para registros sin respaldo.

Ejemplo ilustrativo: deuda antigua de 1000 y deuda reciente de 600; un pago de 700 deja 300 antiguos y 600 recientes. El vencido será 300 si el primer cargo supera treinta días. La próxima fecha muestra únicamente el monto pendiente de ese vencimiento, no toda la deuda futura. Las devoluciones y correcciones se incorporan al cálculo efectivo.

```ts
// Extracto de clients.overdue.ts: cada pago consume primero lo más antiguo.
const applied = availablePayments < amount
  ? availablePayments : amount;
availablePayments -= applied;
const pending = amount - applied;
if (now - charge.timestamp > 30 * DAY_MS) expired += pending;
```

amount y availablePayments representan centavos BigInt. La resta conserva exactitud, incluso con importes que exceden la precisión segura de Number. La comparación utiliza la fecha original del cargo. La interfaz muestra el importe vencido en rojo y permite filtrar por clientes vencidos; también muestra días y monto del próximo saldo a vencer.

### 15.5 Corrección y anulación de movimientos

La migración 009 añade movimiento_correccion. Se conserva el movimiento original y su auditoría; la corrección registra autor, motivo, versión, cambios y UUID. No se borra ni edita el log global. La operación POST /clientes/:id/movimientos/:eventId/correcciones admite modificar o anular con expectedVersion: una edición concurrente incompatible produce 409.

Solo Administrador y Administrativo General pueden corregir. Se revalidan permisos y estado dentro de la transacción. En pagos se pueden corregir monto y medio; en saldo inicial, monto; en ventas, cantidades de los mismos productos y observación, conservando precios y descuentos históricos. Cambiar productos requiere anular y crear otra operación válida.

La corrección comprueba que no haya crédito negativo ni pagos anteriores a la deuda que deberían respaldarlos. Anular una venta repone stock cuando corresponde; productos inactivos requieren reactivación antes de la reposición. Si hay devoluciones posteriores relacionadas, se rechazan cambios retroactivos incompatibles. Si el cobro ya pertenece a una caja cerrada, el ajuste se registra en una nueva caja propia abierta del mismo local y conserva el cierre anterior.

### 15.6 API, datos de prueba y verificación

Las rutas /clientes, /zonas y /subzonas ofrecen listados y operaciones autorizadas; las acciones de cuenta corriente dependen del cliente seleccionado. Consultar Swagger para cuerpos y parámetros exactos de la versión instalada. Los conflictos de versión, saldo o estado se informan como errores de negocio; no se muestran consultas SQL ni credenciales al usuario.

Los scripts seed-clients-demo.mjs y seed-mixed-balance-demo.mjs son cargas de desarrollo identificadas como DEMO, con protección de base de pruebas e idempotencia. Permiten probar zonas, subzonas, clientes, deuda antigua y deuda nueva. No son migraciones ni deben ejecutarse en producción. No volver a cargar datos para resolver un error de conexión.

Las pruebas verifican FIFO, pago parcial, límite exacto de treinta días, agrupación del próximo vencimiento, filtro antes de paginar, correcciones, versiones, anulaciones, stock, permisos y rollback. Los saldos de los ejemplos son ilustrativos; los datos de prueba cambian cuando el usuario opera sobre ellos.

### 15.7 Ventanas de clientes y cuenta corriente

Nuevo cliente, Editar, Información ampliada y Cuenta corriente se abren sobre el listado. Nueva zona, Editar zona, Nueva subzona y Editar subzona también usan ventanas; la zona asociada a una subzona se conserva al editarla. Desde la cuenta corriente se abren Registrar pago, Cargar saldo inicial, Modificar movimiento y Anular movimiento. Cerrar el formulario devuelve a la cuenta corriente y mantiene sus filtros. Las reglas FIFO, el saldo inicial único, los permisos y la auditoría continúan en el backend. Ver 24.3.

## 16 Ventas remitos y devoluciones

### 16.1 Organización y contrato con la interfaz

El módulo backend apps/backend/src/sales separa validaciones, servicios, controladores y representación de documentos. El frontend apps/frontend/src/sales divide formularios, historial, devoluciones, caja y vista de documentos. SalesWorkspace presenta cinco botones grandes: Nueva venta minorista, Nueva venta mayorista, Devoluciones, Caja y cierres e Historial de remitos. Inicialmente no selecciona una operación; solo se renderiza la vista elegida. El historial no se mezcla con el formulario de alta.

El formulario de líneas toma como referencia visual la carga de comprobantes de AFIP: código, producto, cantidad, unidad, precio, bonificación, importe y subtotal. Esta referencia visual no implica integración fiscal. No se agregaron IVA, CAE ni otros tributos que el modelo no implementa. Los precios se muestran desde catálogo y no se editan libremente en la venta.

### 16.2 Tablas y relaciones aprobadas

| Grupo | Tablas | Relaciones y responsabilidad |
| --- | --- | --- |
| Mayorista original | Remito y Detalle_Remito | Cabecera de venta, cliente y líneas relacionadas con productos |
| Respaldo técnico | remito_operacion | Actor, local, fecha, reintento y fotografía histórica de la operación |
| Minorista aprobada | Venta_Minorista, Detalle_Venta_Minorista, Cobro_Minorista | Venta, líneas, cliente opcional y cobros divididos |
| Caja aprobada | Caja_Turno y Movimiento_Caja | Turno propio por local y movimientos trazables a cobros, pagos o reintegros |
| Devolución aprobada | Nota_Credito, Detalle_Nota_Credito, Reintegro_Cliente | Documento vinculado a una venta, cantidades devueltas y dinero reintegrado |

Las ocho tablas comerciales adicionales fueron aprobadas antes de implementarse en 010_complete_sales.sql. No se presentan como entidades del diagrama original ni como tablas exclusivamente técnicas. La tabla Factura del modelo corresponde a proveedores y no fue reutilizada para inventar facturación minorista. La migración 008 incorpora el remito mayorista y su respaldo; 009 conserva correcciones.

### 16.3 Confirmación mayorista

POST /ventas recibe cliente, local, líneas y UUID; admite cobro al confirmar con caja propia abierta. Dentro de una transacción se revalida al actor, se bloquean cuenta, productos y stock en orden consistente, se consultan precios mayoristas y se valida cliente activo, cantidades y existencias. Se crean Remito y Detalle_Remito, se resta stock, se aumenta la cuenta y se registra auditoría y resultado del reintento.

Si se cobra, los pagos y movimientos de caja forman parte de la misma transacción. Un fallo revierte todos sus efectos. El pago aplica FIFO a toda la cuenta: cuando había deuda anterior, cobrar el importe de la venta nueva no implica que ese cargo nuevo quede cancelado primero. La fotografía histórica preserva nombre, código y precio aun si luego cambia el catálogo.

GET /ventas permite buscar y filtrar por fechas, local y usuario con paginación; GET /ventas/:id entrega el documento histórico. Se conservan campos originales sin agregar un precio unitario arbitrario a Detalle_Remito.

### 16.4 Confirmación minorista y remito digital

POST /ventas-minoristas permite cliente opcional: sin cliente se presenta Consumidor final. Requiere caja propia abierta del local y cobros cuya suma coincida exactamente con el total. Admite hasta diez partes de cobro. El servidor toma el precio minorista vigente, valida stock si el control está activado, guarda líneas y cobros, registra caja y auditoría y confirma todo junto. No crea deuda en cuenta corriente.

Toda venta minorista guardada tiene un remito digital estable. El número se deriva de la identidad persistida de la venta; también funciona para ventas minoristas existentes.

```ts
// Código de retail-remittance.ts.
export const retailRemittanceNumber = (saleId: number) =>
  `MIN-${String(saleId).padStart(8, "0")}`;
```

La venta 25 produce MIN-00000025. padStart completa a ocho posiciones y no recorta identificadores más largos. La serie MIN separa esta representación de los remitos mayoristas. No se inserta una segunda venta ni un Remito mayorista; tampoco se duplica stock, deuda o cobro. El número MIN no requiere una migración nueva; la configuración opcional de stock sí requiere la migración 011.

El número aparece al confirmar, consultar, buscar e imprimir y puede utilizarse para buscar el origen de una devolución. Al guardar una venta minorista o mayorista, el aviso junto al botón de confirmación muestra el número y ofrece Ver remito. En el historial minorista se identifica la acción como Imprimir remito. GET /ventas-minoristas y GET /ventas-minoristas/:id recuperan historial y documento; /ventas-minoristas/opciones proporciona opciones autorizadas para filtros. La planilla resume ventas, descuentos, devoluciones y neto; esos totales no equivalen al efectivo de caja.

### 16.5 Precisión, descuentos y concurrencia

Los importes viajan como cadenas y se almacenan DECIMAL(22,2). Los cálculos usan centavos BigInt. La bonificación admite de 0 a 99,99 por ciento y se redondea por línea a centavos con criterio de mitad hacia arriba. Las cantidades son enteras conforme al modelo; se rechazan productos duplicados y precios enviados por el navegador. El formulario admite hasta cincuenta líneas.

Ejemplo explicado: una línea bruta de 10000 centavos con descuento de 1250 puntos básicos aplica 12,50 por ciento y descuenta 1250 centavos. El total de línea queda en 8750. El servidor vuelve a calcular aunque el navegador ya muestre una estimación.

Las transacciones usan READ COMMITTED y bloqueos de filas. Bloquear productos y stock en orden consistente permite que una segunda venta vea la existencia después de esperar y evita vender dos veces la última unidad. No se implementaron reservas de mercadería ni operación desconectada. La validación y descuento de existencias se omiten cuando el Administrador desactiva el control, según 14.9 a 14.13.

### 16.6 Reintentos y respuesta visible

Cada confirmación lleva un UUID y contenido normalizado. Repetir la misma operación devuelve su resultado original; reutilizar el UUID con contenido distinto produce conflicto. Si se pierde la respuesta de red, la interfaz conserva el intento y no debe generar automáticamente otra venta con otra identidad.

La confirmación minorista muestra validaciones junto al botón y estado Confirmando venta. Ambas modalidades muestran el resultado destacado junto al botón, con número y Ver remito. Los errores mayoristas también se presentan en ese sector. Al abrir el comprobante se ofrece Imprimir / Guardar PDF. Se desplaza y enfoca el aviso nuevo sin robar el foco al escribir la siguiente venta. La pérdida del clic por cierre del buscador de productos fue corregida. Un error 4xx permite corregir la entrada; una respuesta incierta requiere recuperar el mismo intento.

### 16.7 Devoluciones y notas de crédito

POST /notas-credito identifica venta minorista o mayorista, detalles, cantidades, reposición opcional, motivo y UUID. GET /notas-credito y GET /notas-credito/:id permiten consultar e imprimir. Se bloquea la venta y se verifica que las cantidades acumuladas no superen lo vendido. El precio es el histórico neto del descuento, no el catálogo actual.

La distribución proporcional conserva los centavos de devoluciones parciales: si el total de dos unidades es 216,63, pueden devolverse 108,31 y luego 108,32, totalizando exactamente lo original. En mayoristas se reduce solo la porción impaga de esa venta y se reintegra la parte ya pagada; en minoristas corresponde reintegro porque la venta se cobró completa.

La reposición vuelve al local de origen y puede desactivarse por mercadería dañada. La nota, sus detalles, cuenta corriente, stock, reintegros, caja y auditoría se guardan en una transacción. La API admite reintegros divididos; la pantalla actual selecciona un medio por nota. Las notas confirmadas son inmutables: no hay anulación o edición de nota de crédito implementada.

### 16.8 Documentos y límites fiscales

La vista de documento se monta en un portal React con estilos de impresión aislados. Ver / Imprimir abre el comprobante histórico y el navegador permite imprimir o Guardar como PDF. No se almacena un PDF por venta en el servidor. Los remitos y notas son documentos informativos: no sustituyen comprobantes fiscales autorizados por ARCA.

Las pruebas cubren identidad MIN estable, precios exactos, descuentos, medios de cobro, permisos, CSRF, concurrencia, reintentos, rollback, devoluciones parciales y documentos. Se verificó un remito de prueba en PDF de una página; operaciones con más líneas pueden ocupar varias.

### 16.9 Ventana de remitos e impresión

Los remitos minoristas y mayoristas del historial se consultan en una ventana con Imprimir / Guardar PDF. El mismo DocumentView se usa al consultar un remito recién confirmado y las notas de crédito que lo reutilizan. El estilo de impresión oculta el listado y todos los botones y permite que un documento largo ocupe varias páginas. Ver 24.7.

### 16.10 Correcciones y anulaciones minoristas

La edición 1.14 permite Corregir / Anular desde el historial minorista a los dos roles administrativos. La ventana incluye motivo, revisión, ajustes por diferencias e historial de versiones. Conserva fecha y local, precios históricos de líneas existentes y cierres de caja; impide la operación si hay devoluciones. Los documentos anulados no afectan los totales vigentes. Ver capítulo 32 para tabla, transacción, cobros efectivos, stock opcional, API y pruebas.

## 17 Caja y cierres

### 17.1 Propiedad y permisos

Cada turno corresponde a un usuario y local configurado. Solo puede existir un turno abierto por usuario y local. Los tres roles operativos pueden abrir, cobrar y cerrar sus propias cajas. Administrador y Administrativo General pueden consultar cajas ajenas; esa capacidad no autoriza cerrar la caja de otra persona.

No se incorporó una entidad Local ausente del modelo ni asignaciones inventadas entre usuarios y locales. STOCK_LOCALS configura los locales disponibles, por defecto 1, 2 y 3. El backend comprueba cada operación; ocultar un botón no es un control suficiente.

### 17.2 Apertura y movimientos

POST /caja abre una caja con fondo inicial no negativo y UUID. GET /caja/propias permite seleccionar cajas abiertas propias; GET /caja y GET /caja/:id ofrecen consulta y detalle autorizado, con filtros y movimientos paginados.

Movimiento_Caja identifica ingresos y egresos y exige un origen trazable: Cobro_Minorista, Pago_Cte o Reintegro_Cliente. La clave de operación evita duplicar movimientos. No existe un endpoint para escribir movimientos arbitrarios manualmente. Los reintegros en efectivo verifican efectivo esperado suficiente y los importes respetan los límites DECIMAL.

### 17.3 Cierre y diferencias

POST /caja/:id/cerrar recibe efectivo declarado, observación y UUID. El efectivo esperado es fondo inicial más ingresos efectivos menos egresos efectivos; otros medios se presentan por separado. La diferencia entre declarado y esperado se almacena con signo. El cierre guarda fecha y un resumen congelado; repetir el mismo intento devuelve el mismo resultado.

Ejemplo ilustrativo: fondo de 1000, cobros en efectivo de 2500 y reintegros efectivos de 300 producen 3200 esperados. Si se declaran 3150, la diferencia es -50. Un cobro por transferencia no aumenta esos 3200, aunque sí forme parte de las ventas y del desglose por medio.

### 17.4 Correcciones posteriores y trazabilidad

Una corrección de pago de una caja cerrada no reescribe ese cierre. Se exige una caja nueva propia abierta del mismo local y se registra allí el ajuste o reversión y el nuevo medio correspondiente. Así el resumen cerrado conserva lo contado y la corrección mantiene su autor, motivo y vínculo con el movimiento anterior.

El log global sigue siendo de solo lectura para el Administrador. Caja, cuenta corriente y documentos permiten rastrear el origen comercial; la auditoría no se utiliza como una pantalla de edición directa de datos.

### 17.5 Fechas y verificaciones

El pool mysql2 declara timezone Z y los registros técnicos usan UTC. Los filtros por días de negocio interpretan fechas argentinas UTC-03 con límites inclusivos adecuados. La fecha de apertura del turno es el criterio de los filtros de caja; no debe confundirse con la fecha individual de cada movimiento.

Las pruebas abarcan apertura duplicada, propiedad, cobros divididos, cierre, diferencia, idempotencia, reintegro, corrección posterior y conservación del resumen cerrado. No se implementaron retiros manuales, conciliación bancaria automática ni un módulo de contabilidad general.


### 17.6 Ventanas de apertura detalle y cierre

Abrir caja muestra el formulario en una ventana. Al confirmar correctamente, se abre el detalle de la caja y se informa su número. Ver caja abre un resumen amplio con medios de pago y movimientos; el botón Cerrar caja aparece para una caja abierta del usuario actual. El cierre cambia a su formulario dentro de la misma ventana, con Volver al detalle. Una confirmación exitosa vuelve al resumen actualizado; el mensaje de cierre queda visible. Ver 24.4.

La edición 1.13 incorpora Imprimir arqueo para cajas abiertas y Ver / imprimir cierre para las cerradas. Después del cierre se ofrece Ver comprobante de cierre. La ventana permite imprimir o guardar PDF con todos los movimientos del turno. La consulta no cierra ni modifica la caja. Ver capítulo 31.

## 18 Módulos comerciales pendientes

### 18.1 Alcance por completar

El asistente está implementado y se describe en el capítulo 29. El despliegue productivo sigue pendiente. Backups y restauración están implementados y se describen en el capítulo 28. Compras y recepciones están implementadas y se describen en el capítulo 25. Presupuestos y reportes se incorporan en los capítulos 26 y 27. La cuenta corriente de proveedores está implementada; sus ventanas se describen en el capítulo 24 y su modelo en docs/PROVEEDORES.md. El módulo de Reportes consolida ventas, unidades vendidas, deudas, stock y seguimiento de compras, con los límites temporales descritos en 27.1. Las tablas originales de órdenes se conservaron; las tablas adicionales de recepción fueron aprobadas antes de implementarse.

### 18.2 Integridad entre módulos

El presupuesto implementado no modifica stock, caja ni deuda. Emitir una orden de compra tampoco debe confundirse con recibir mercadería. Las ventas y las recepciones implementadas actualizan sus efectos en una transacción.

### 18.3 Consistencia y evolución

Ventas, devoluciones y correcciones ya validan concurrencia, límites monetarios y reintentos. GitHub Actions ejecuta la integración continua; permanecen pendientes pruebas de carga, despliegue productivo y operación sin conexión. La restauración verificada está implementada; la activación requiere una decisión administrativa explícita. No existe sincronización offline ni emisión fiscal ARCA.

### 18.4 Chatbot y canales

El asistente de precios, stock, información de clientes y cuenta corriente está implementado. Sigue los menús y estados conversacionales originales con el ajuste aprobado de CUIT y búsqueda por nombre. Incluye ventanas y listas desplegables. No usa un proveedor de modelos de IA ni un servicio externo. El capítulo 29 documenta operación, arquitectura y límites.

WhatsApp aparece en el material como canal de colaboración con el mandatario; no prueba que el chatbot deba vivir en WhatsApp. El asistente aplica sesión y los permisos de los tres roles comerciales, con verificación de actor activo en cada lectura; no permite consultar cuentas corrientes sin autorización.

## 19 Instalación y operación local

### 19.1 Comprobaciones previas

La ruta local registrada es C:\Users\matia\OneDrive\Desktop\Proyecto Juan\del-sol. Antes de instalar dependencias debe verificarse la integridad de los archivos de raíz. No ejecutar git init para disimular una pérdida de metadatos ni generar otro package.json que pueda contradecir la versión remota.

El repositorio utilizado durante el desarrollo fue https://github.com/MatiasYacob/del-sol y se cambió a público. El commit 5938ab8 se publicó en main tras recuperar el historial. Esa referencia es histórica; las ampliaciones posteriores sí se publicaron y su evidencia vigente se identifica en 32.12 y CONTROL-DOCUMENTAL.md.

### 19.2 Configuración sin secretos

| Variable | Finalidad | Ejemplo no secreto |
| --- | --- | --- |
| PORT | Puerto del backend | 3000 |
| FRONTEND_ORIGIN | Origen exacto permitido | http://127.0.0.1:5173 |
| DB_HOST | Servidor MySQL | 127.0.0.1 |
| DB_PORT | Puerto MySQL | 3306 |
| DB_NAME | Base de desarrollo | del_sol_dev |
| DB_USER | Usuario restringido | cuenta_local_de_aplicacion |
| DB_PASSWORD | Credencial local | Completar solo en el archivo privado |
| NODE_ENV | Entorno de ejecución | production activa cookie Secure |

No mezclar localhost y 127.0.0.1 sin ajustar el origen. Son nombres distintos para el navegador y la comprobación es exacta. El proxy de Vite envía /api al backend y evita escribir su URL en cada componente. CORS no reemplaza ese proxy y tampoco autentica una solicitud.

### 19.3 Comandos del proyecto

Los manifiestos y el archivo de bloqueo se recuperaron desde GitHub. Desde del-sol se dispone de npm ci, npm run dev y npm run build. npm run dev inicia backend y frontend mediante los scripts originales. No reinstalar dependencias si no es necesario para la tarea.

Los manifiestos de cada aplicación conservan sus comandos: backend dev ejecuta compilación y supervisión, build ejecuta tsc, start ejecuta dist/main.js y test:auth compila y prueba. Frontend dev inicia Vite, build ejecuta tsc y vite build, y typecheck ejecuta tsc sin emitir archivos. La herramienta concurrently se conserva en las dependencias de desarrollo de la raíz recuperada.

Para desarrollo, abrir dos terminales. Desde la carpeta del proyecto, ejecutar en la primera:

```sh
cd apps/backend
npm run dev
```

En la segunda, desde la carpeta del proyecto:

```sh
cd apps/frontend
npm run dev
```

Mantener MySQL80 iniciado y abrir http://127.0.0.1:5173. También puede usarse npm run dev desde la raíz después de la recuperación documentada.

### 19.4 Alta administrativa y acceso

El procedimiento histórico desde la raíz es npm run create-admin -w @del-sol/backend. El archivo ejecutado es apps/backend/scripts/create-admin.mjs y puede invocarse desde esa carpeta con node scripts/create-admin.mjs cuando la instalación está completa. Carga el .env mediante una ruta relativa al propio script.

Solicita nombre, apellido, usuario y contraseña confirmada, sin mostrarla. Crea Empleado, Usuario y usuario_seguridad dentro de una transacción y asigna el rol Administrador del sistema. No asigna locales ni reemplaza una cuenta existente. Completar documento y teléfono del empleado es una tarea distinta.

## 20 Pruebas y calidad

### 20.1 Pruebas disponibles

| Archivo | Cobertura real | Necesita MySQL |
| --- | --- | --- |
| admin-input.test.mjs | Longitud, confirmación y validación de datos | No |
| auth.integration.test.mjs | Credenciales, cookie, CSRF, sesión y revocación | Sí, base de desarrollo |
| administration.rules.test.mjs | Validación, último administrador y actor transaccional | No |
| administration.integration.test.mjs | Permisos, CRUD de identidad, rollback y concurrencia | Sí, base de desarrollo |
| reset-password.test.mjs | Hash y revocación del asistente local | No |
| assistant.rules.test.mjs | Estados, CUIT, selección, sesión, versión, reintentos y lectura simulada | No; utiliza dobles |
| change-password.rules.test.mjs | Validación y rechazo de login con hash sustituido | No |
| change-password.integration.test.mjs | Cambio propio, tres roles, sesión, auditoría, concurrencia y rollback | Sí, base de pruebas |
| cash-documents.test.mjs | Totales exactos, permisos, resumen conservado y lectura simulada | No |
| cash-documents.integration.test.mjs | Documento completo, propiedad, cierre y lectura sin efectos | Sí, base de pruebas |
| retail-corrections.rules.test.mjs | Entrada estricta, versión, motivo, anulación y JSON canónico | No |
| retail-corrections.integration.test.mjs | Versiones, precios, stock, caja, devoluciones, permisos, reportes y rollback | Sí, base de pruebas |
| Compilación TypeScript | Errores de tipos y generación | No para compilar |

La prueba de integración crea una cuenta y un empleado temporales con nombres aleatorios. Levanta NestJS en un puerto asignado por el sistema y elimina las filas temporales al finalizar. No debe ejecutarse en producción ni suponerse completamente de solo lectura.

### 20.2 Casos cubiertos por autenticación

Se comprueba acceso anónimo rechazado, contraseña incorrecta, origen no autorizado, cookie HttpOnly y SameSite, rol del administrador y ausencia del hash en la respuesta. También se prueba que /me no actualice la actividad, que activity la actualice sin cambiar la creación y que logout invalide el identificador.

Se simulan ambos vencimientos modificando marcas de tiempo de sesiones temporales. Se cubre usuario desactivado y límite de intentos. Esas pruebas validan lógica y consultas relevantes, pero no sustituyen una prueba de seis horas reales, un análisis de carga o una evaluación completa de seguridad.

### 20.3 Evidencia y límites de la edición

La suite general del commit de referencia de esta edición comprende 63 pruebas: identidad, auditoría, productos, FIFO, ventas, caja, devoluciones, correcciones, proveedores, compras, presupuestos, reportes, gráficos, Excel, reglas de backups, seis pruebas del asistente con dobles, tres pruebas de cambio de contraseña propia y tres de comprobantes de caja, además de dos reglas y una integración de correcciones minoristas. Otras dos pruebas dedicadas verifican stock opcional y backups/restauración en bases aisladas, para un total de 65. Se verifican precisión decimal, permisos, CSRF, rollback, concurrencia y reintentos. Las pruebas de integración requieren MySQL y crean datos temporales. El procedimiento acordado ejecuta la suite completa en GitHub Actions después del push y revisa el resultado; no se repite localmente por rutina ni se usa una base productiva.

El recorrido de navegador contra API y MySQL reales verifica formularios, navegación exclusiva, confirmación visible, recuperación de respuesta perdida, remitos, devoluciones, cierre y pantalla móvil. El instalador limpio vigente fue comprobado en una base temporal independiente: 45 tablas, tres roles y ningún usuario de aplicación en el esquema inicial. Las pruebas no acreditan carga ni disponibilidad productiva. La edición 1.6 suma una prueba de integración dedicada al stock opcional, ejecutada aparte por modificar un ajuste global, y la revisión del estado visible solo en Administración.

### 20.4 Calidad pendiente

La integración continua está configurada en .github/workflows/ci.yml y ejecuta las verificaciones con MySQL temporal en GitHub Actions. La evidencia histórica de ventanas está en 24.8; la referencia vigente de esta edición está en 32.12 y CONTROL-DOCUMENTAL.md. Las seis pruebas específicas del asistente usan dobles; su integración dedicada contra MySQL y su recorrido automatizado de navegador quedan por ampliar. La publicación productiva y las pruebas de carga continúan pendientes. Las pruebas futuras deberán cubrir autorización de cada módulo, transacciones concurrentes, idempotencia y recuperación de errores. Cada nuevo requisito debe vincularse con una prueba que compruebe comportamiento y no solo copie la implementación.

## 21 Mantenimiento y diagnóstico

### 21.1 Problemas habituales

| Síntoma | Comprobación | Acción prevista |
| --- | --- | --- |
| Acceso SQL 1045 | Usuario, contraseña y servidor | Revisar .env local sin compartir la credencial |
| Colación desconocida | VERSION y version_comment | Confirmar MySQL frente a MariaDB |
| Puerto ocupado | Proceso que usa 3000 o 5173 | Detener el proceso correcto, no cambiar puertos a ciegas |
| Login devuelve 403 | Origin y CSRF | Usar el origen configurado y recuperar token de sesión |
| Login devuelve 429 | Intentos por IP | Esperar el intervalo y revisar clientes compartidos |
| Asistente sin coincidencias o conversación terminada | Filtro, conexión, versión y sesión | Ver diagnóstico de 29.13; abrir otra conversación si venció |
| Tabla no encontrada | Estado de migraciones | Inspeccionar esquema antes de aplicar scripts |
| Git no reconoce carpeta | Metadatos y archivos de raíz | Recuperar desde una copia o remoto sin sobrescribir trabajo |

### 21.2 Consultas de inspección

```sql
SELECT VERSION(), @@version_comment, @@port;
USE del_sol_dev;
SHOW TABLES;
SHOW CREATE TABLE Usuario;
SHOW CREATE TABLE Empleado;
SHOW CREATE TABLE Rol;
```

Estas consultas inspeccionan estructura. Para listar cuentas no es necesario incluir Contraseña. El siguiente ejemplo relaciona usuario, empleado y rol conservando posibles referencias nulas.

```sql
SELECT u.Id, u.Nombre AS Usuario,
       e.Nombre, e.Apellido, r.`Descripción` AS Rol
FROM Usuario u
LEFT JOIN Empleado e ON e.Id = u.Id_empleado
LEFT JOIN Rol r ON r.Id = u.Id_Rol;
```

### 21.3 Respaldos y recuperación

El módulo de Backups y restauración conserva estructura y datos de las 44 tablas, incluida auditoria_eventos. Permite creación manual, programación diaria, retención de archivos automáticos, descarga e importación de paquetes firmados y preparación verificada en otra base antes de activar. La copia legacy fue un antecedente histórico, no el mecanismo actual. El capítulo 28 detalla operación, cuentas técnicas, clave, recuperación local y límites. Siguen requiriendo definición productiva el almacenamiento externo, cifrado y custodia de configuración y clave.

Si una migración se interrumpe, no eliminar datos para poder ejecutarla otra vez. Primero determinar qué sentencias se aplicaron, guardar una copia y preparar un procedimiento concreto. Las filas de sesiones y los hashes no deben publicarse como material de diagnóstico.

### 21.4 Cambios documentados

Para cada cambio registrar problema, comportamiento esperado, archivos afectados, impacto en datos, pruebas y forma de recuperación. Los cambios al modelo deben identificar el diagrama correspondiente y la aprobación obtenida. Las modificaciones de base se realizan mediante archivos versionados, no solo mediante clics en Workbench sin registro.

## 22 Despliegue y escalabilidad futura

### 22.1 Situación de publicación

La escucha actual del backend está limitada a 127.0.0.1 y el frontend utiliza el servidor de Vite en desarrollo. No se documentó un dominio, hosting, certificado o servidor productivo. Cambiar la escucha para aceptar conexiones externas no constituye por sí solo un despliegue seguro.

Para publicar se deben resolver servicio de aplicación, gestión de procesos, archivos estáticos, HTTPS, origen del navegador, secretos y respaldo MySQL. NODE_ENV=production activa Secure, de modo que una cookie de producción no funcionará correctamente si el acceso continúa por HTTP.

### 22.2 Crecimiento por etapas

La primera escala consiste en medir consultas y ajustar índices y límites del pool. Los reportes grandes podrían necesitar trabajo en segundo plano, pero no hay un mecanismo de colas elegido. Varias instancias de NestJS pueden compartir las sesiones MySQL, aunque el contador de intentos actual no se comparte y debe resolverse antes de ese cambio.

El aumento de locales exige modelar correctamente disponibilidad y permisos, no solamente agregar servidores. La aplicación tiene entidades comerciales y stock por local; todavía no implementa transferencias ni sincronización offline entre sucursales. Más infraestructura no corrige una regla de negocio ambigua.

### 22.3 Operación sin internet

El funcionamiento desconectado es una decisión abierta. No existe almacenamiento local de ventas, cola de sincronización ni resolución de conflictos. La arquitectura descrita requiere comunicación con el backend para autenticar y operar.

Si se exige vender durante cortes, debe definirse qué acciones se permiten, cómo se numeran comprobantes y cómo se reconcilian existencias y cobros al reconectar. Esa capacidad debe tratarse como un cambio arquitectónico con pruebas propias, no como una propiedad automática de React.

### 22.4 Docker

Docker puede incorporarse posteriormente para empaquetar API, frontend y entorno MySQL, conservando los contratos actuales. Harán falta imágenes reproducibles, persistencia de datos mediante volúmenes, redes y tratamiento de secretos. No se debe guardar la base dentro de una imagen ni asumir que eliminar un contenedor elimina de forma segura todo dato persistente.

## 23 Trazabilidad y mantenimiento del manual

### 23.1 Fuentes de esta edición

La fuente principal es el código local inspeccionado y las migraciones SQL presentes. Se consultaron auth.controller.ts, auth.guard.ts, auth.service.ts, session-policy.ts, database.service.ts, main.ts, los módulos NestJS, AuthApp.tsx, HomePage.tsx, home-options.ts, los tsconfig y los manifiestos de cada aplicación.

Las fuentes documentales incluyen LOGIN.md, SEGURIDAD.md, MODELO-ORIGINAL.md, USUARIOS-EMPLEADOS.md, MIDDLEWARES.md, ESTADO.md y PREPARACION.md. Se revisaron los nuevos controladores, servicios, repositorio, validaciones y pruebas para integrar esta edición. Ante contradicción con un comentario antiguo se documenta el comportamiento del código y se registra la diferencia.

La carpeta TALLER 2026 contiene el informe final, dictamen, diagrama de base, DER, casos de uso y diagramas del chatbot. El inventario que acompaña este manual registra rutas relativas y huellas de archivos seleccionados, sin copiar .env, backups, sesiones ni información real de usuarios.

### 23.2 Cómo ampliar cada capítulo

Para documentar un módulo nuevo incluir propósito, actores, entradas, salidas, reglas, permisos, tablas originales utilizadas, contrato de API, estados de error, transacciones, pruebas y límites. Explicar qué decisión se tomó, qué alternativa se descartó y qué consecuencia debe conocer quien mantenga el código.

Un cambio no queda documentado solo por agregar una captura de pantalla. Debe poder seguirse su recorrido desde la interacción del usuario hasta la base. Si falta un módulo, mantenerlo como pendiente con las preguntas abiertas, en lugar de escribir instrucciones de operación ficticias.

### 23.3 Criterio de actualización

Incrementar la edición cuando cambien contratos, esquema, política de acceso o procedimientos de instalación. Registrar fecha, responsable de revisión y referencia de commit cuando Git vuelva a estar disponible. Regenerar el HTML y el PDF desde la fuente para evitar dos descripciones incompatibles.

El control documental de esta entrega está en CONTROL-DOCUMENTAL.md. El contenido editable está en fuente/Manual-del-sistema.md. Los formatos HTML y PDF son representaciones de esa misma fuente. Mantener las credenciales y los datos de operación fuera de la documentación, incluso si la carpeta del manual permanece solo en el escritorio.

### 23.4 Próximos hitos

1. Validar funcionalmente el circuito completo con usuarios de la distribuidora.
2. Validar el circuito de compras y recepción con usuarios de la distribuidora.
3. Validar presupuestos y reportes con usuarios de la distribuidora y medir el volumen real de consultas.
4. Ensayar recuperación en un servidor nuevo y definir almacenamiento externo, cifrado, monitoreo y despliegue.
5. Mantener migraciones, pruebas y este manual junto con cada entrega aprobada.

## 24 Ventanas de operación y consulta

### 24.1 Propósito y decisiones de presentación

Las ventanas permiten realizar una operación o consultar un detalle sin abandonar el listado que dio origen a la acción. Mantienen visibles como contexto los filtros, la página y el módulo seleccionado. Mientras la ventana está abierta, el contenido situado detrás no admite interacción. Las ventas minoristas, mayoristas y devoluciones conservan sus pantallas completas porque necesitan espacio para cargar productos y revisar totales.

La implementación usa el elemento nativo `dialog`, abierto con `showModal()`, y React `createPortal` para insertarlo directamente en `document.body`. El navegador coloca la ventana en su capa superior y vuelve inerte el contenido que queda detrás. Se eligió este mecanismo para compartir comportamiento de teclado y presentación entre módulos, sin incorporar otra biblioteca de ventanas. El formulario y sus reglas permanecen en su componente específico.

No cambia ninguna tabla, migración, endpoint, regla FIFO ni permiso como consecuencia de abrir una ventana. Las comprobaciones autoritativas, la sesión, CSRF, transacciones y auditoría siguen perteneciendo al servidor. Ocultar un botón o bloquear el fondo nunca sustituye un permiso del backend.

### 24.2 Cobertura por módulo

| Módulo | Acciones que abren ventanas | Contenido conservado |
| --- | --- | --- |
| Proveedores | Nuevo proveedor, Editar e Información ampliada | Identidad, contactos y baja dentro de Editar |
| Proveedores | Cuenta corriente, Registrar factura, Registrar pago, Registrar nota de crédito y Ver aplicaciones | Deuda, vencimientos, crédito y facturas canceladas por cada comprobante |
| Clientes | Nuevo cliente, Editar e Información ampliada | Datos originales, zona y estado |
| Clientes | Nueva zona, Editar zona, Nueva subzona y Editar subzona | Descripción y relación de subzona con zona |
| Clientes | Cuenta corriente, Registrar pago, Cargar saldo inicial, Modificar y Anular movimientos | Saldo, historial financiero, versiones y motivos |
| Productos y stock | Nuevo producto, Editar producto, Nueva marca y Editar marca | Código, marca y precios decimales |
| Stock | Registrar movimiento y Editar mínimo | Producto, local, cantidad, motivo y mínimo vigente |
| Administración | Nuevo usuario, Editar usuario, Nuevo empleado, Editar empleado y Restablecer contraseña | Rol, vínculo con empleado y validación de contraseña |
| Auditoría | Ver detalle del evento | Actor, fecha, registro y comparación Antes y Después |
| Caja | Abrir caja, Ver caja, Cerrar caja y comprobante | Fondo inicial, resumen por medio, movimientos completos, diferencia e impresión/PDF |
| Remitos | Ver / Imprimir e Imprimir remito desde el historial | Comprobante minorista o mayorista e impresión o PDF |
| Minoristas | Corregir / Anular, revisión e Historial de cambios | Motivo, versiones, precios históricos, cobros y diferencias de stock y caja |
| Compras | Nueva orden, detalle, edición, anulación, recepción y vínculo de factura | Pendientes por producto, local de recepción e impresión |
| Asistente | Menú guiado, Información ampliada y Ver movimientos | Listas dentro del buscador y resultados de solo lectura |
| Cuenta propia | Cambiar mi contraseña desde la barra superior | Contraseña actual, nueva, confirmación y salida al login |

Los nombres de los botones pueden incluir un número de caja, de comprobante o de movimiento para identificar el registro. La disponibilidad depende del rol, del estado y de las condiciones originales: saldo inicial único, proveedor activo, deuda para pagar y caja propia abierta, entre otras.

### 24.3 Cuenta corriente y formularios secundarios

La cuenta corriente de clientes y la de proveedores son ventanas amplias. Desde ellas se puede abrir una ventana secundaria, por ejemplo Registrar pago. El navegador mantiene inerte la cuenta mientras ese formulario está activo. Cerrar ventana, Cancelar operación, Cancelar corrección o Cerrar formulario devuelve a la cuenta; los textos dependen del formulario. Escape cierra únicamente la ventana superior. Para lograrlo, el manejador cancela el cierre nativo y detiene la propagación del evento antes de invocar `onClose`.

En clientes, los errores de un pago, saldo inicial o corrección se muestran dentro de su ventana. Un registro exitoso cierra ese formulario, actualiza la cuenta y conserva el aviso de resultado. El importe positivo, el límite de pago, la caja de cobro, el motivo obligatorio y los reintentos idempotentes se mantienen. Una anulación conserva el movimiento original y su trazabilidad; abrir su ventana no lo elimina.

En proveedores, los formularios conservan su confirmación visible y el saldo resultante después de guardar; permanecen abiertos para poder leer el resultado y se cierran con Cerrar formulario o Cerrar ventana. Ver aplicaciones muestra factura cancelada, origen e importe aplicado, o el estado sin aplicaciones. El crédito excedente y el orden FIFO no dependen de esta presentación. Registrar factura no recibe mercadería y registrar pago no genera automáticamente un egreso en Caja.

### 24.4 Caja y transiciones entre ventanas

El botón Abrir caja del listado abre el formulario; el botón Abrir caja dentro de la ventana confirma la operación. Son dos pasos distintos. Durante el envío se bloquea el cierre. Si se recibe una respuesta correcta, el formulario de apertura se cierra y se presenta el detalle de la caja creada con el mensaje de confirmación.

Ver caja permite consultar fondo, efectivo esperado, medios y movimientos. Cerrar caja sustituye ese contenido por el formulario de efectivo contado y observación, dentro de la misma ventana. Volver al detalle conserva la consulta sin confirmar el cierre. Al cerrar correctamente la caja se actualiza el resumen, se informa el cierre y se muestran efectivo declarado y diferencia. La autorización real de cerrar una caja propia se revalida en la API.

La carga del detalle y sus errores se muestran dentro de la ventana. Los filtros del listado no se reinician al consultarlo. Los reintentos conservan la solicitud pendiente mediante `useSafeOperation`; el cambio visual no debe generar un UUID nuevo para una operación de resultado incierto que se está recuperando.

### 24.5 Componente compartido y ejemplo de uso

`Modal.tsx` recibe `label`, `children`, `onClose`, `busy`, `wide` y `className`. El ancho normal es de hasta 740 píxeles; el amplio, hasta 1200. El documento imprimible utiliza hasta 1040. Todos reservan margen respecto de la pantalla, limitan la altura disponible y permiten desplazamiento interno. En pantallas pequeñas el ancho se adapta y los botones pueden distribuirse en varias líneas.

Ejemplo simplificado del patrón utilizado en los editores:

```tsx
import { Modal } from "../components/Modal";

{editor && (
  <Modal
    label={editor.value ? "Editar producto" : "Nuevo producto"}
    onClose={close}
    busy={busy}
  >
    {editorContent}
  </Modal>
)}
```

`label` identifica la ventana para lectores de pantalla. `editorContent` contiene el título, los campos, la validación y las acciones del formulario existente. `close` actualiza el estado del módulo y `busy` impide cerrar durante la solicitud. La ventana no sabe calcular precios ni ejecutar SQL. Para cuentas corrientes y detalles extensos se agrega `wide`.

El inicio usa `useLayoutEffect` para abrir el diálogo y conservar el elemento que lo invocó antes de los efectos de los formularios. Un `useRef` guarda ese elemento para evitar reemplazarlo durante las comprobaciones de montaje de React. Al desmontar se cierra el diálogo y se devuelve el foco al elemento invocador si sigue conectado. Un contador compartido mantiene el desplazamiento del documento bloqueado mientras quede al menos una ventana abierta; esto contempla los casos en que varias ventanas se desmontan juntas al confirmar una recepción.

### 24.6 Teclado cierre y estado de guardado

El fondo queda bloqueado mediante el comportamiento nativo de `showModal()`. Se deshabilita el desplazamiento del documento mientras está abierta la ventana. El teclado recorre sus controles; al abrir un formulario se enfoca el primer campo disponible, y algunos detalles conservan el enfoque de su título. Escape no envía el formulario. Un clic en el fondo no está implementado como acción de cierre.

El botón Cerrar ventana y Escape se bloquean con `busy`. Los botones internos de cancelar respetan el mismo estado. En una ventana secundaria, el evento de cancelación no debe propagarse a la cuenta corriente que permanece debajo:

```tsx
onCancel={(event) => {
  event.preventDefault();
  event.stopPropagation();
  if (!busy) onClose();
}}
```

El bloqueo cubre el tiempo de envío; no constituye una advertencia sobre cambios sin guardar. Cerrar un formulario puede descartar campos aún no confirmados. Si una respuesta se pierde, se debe usar el reintento disponible o consultar el historial antes de iniciar otra operación. Los formularios conservan sus reglas de UUID y recuperación; la ventana no convierte una cancelación visual en una reversión de una operación ya confirmada.

### 24.7 Remitos e impresión desde la ventana

`SalesDocument.tsx` reutiliza el componente compartido mediante `DocumentView`. `DocumentButton` consulta el documento y, al recibirlo, abre la ventana. El comprobante contiene número, fecha, local, cliente cuando corresponde, líneas de productos, descuentos y total. Mantiene su carácter informativo sin valor fiscal y no emite una factura ARCA.

```tsx
<Modal
  label="Documento de venta"
  onClose={close}
  wide
  className="sales-print-root"
>
  {/* Herramientas de impresión y hoja del documento */}
</Modal>
```

El botón Imprimir / Guardar PDF llama a `window.print()`. El navegador ofrece impresora o guardado en PDF. Los estilos `@media print` ocultan los elementos ajenos al comprobante, la barra Cerrar ventana y las herramientas de impresión. El diálogo pierde sus límites de altura, ancho y desplazamiento para dejar fluir todas las líneas; el formato de impresión usa A4 con márgenes de 15 mm y evita dividir una fila entre páginas cuando es posible.

Al cerrar se vuelve al historial y al botón que inició la consulta. `DocumentButton` guarda una referencia a ese botón y usa `useLayoutEffect` para restaurar el foco en el mismo render del cierre. Esto cubre la carga asíncrona durante la que el botón estuvo deshabilitado y evita que un callback tardío interrumpa la escritura en la siguiente venta. Los permisos para obtener el documento se mantienen en su endpoint.

### 24.8 Validación realizada y límites de cobertura

La edición 1.7 documentó los cambios de interfaz y la adaptación de recorridos publicados hasta el commit `cac07d8668274037b361c09f3dbe464c5b8ae8a5`. La ejecución de GitHub Actions 51227466667 terminó aprobada: avisos de seguridad altos y críticos, tipos, compilación, bases MySQL temporales, pruebas generales, stock opcional y recorrido de ventas, proveedores y Administración en Chromium. La dirección de consulta es https://github.com/MatiasYacob/del-sol/actions/runs/51227466667.

Las pruebas de navegador se adaptaron para abrir y cerrar las ventanas antes de continuar. En Caja se diferencia el botón del listado del botón de confirmación dentro del diálogo; en proveedores se cierra el formulario confirmado antes de operar con la cuenta. La corrección de estos selectores no modifica la lógica financiera. El resultado de CI corresponde al código citado, no acredita pruebas de carga ni un despliegue productivo.

Además se realizaron comprobaciones locales con respuestas simuladas en escritorio de 1440 píxeles y pantalla estrecha de 390. Cubrieron ventanas principales y secundarias, datos de edición, relación zona y subzona, errores dentro de la ventana, cierre mediante botones y Escape, devolución del foco y bloqueo durante solicitudes. Esas comprobaciones no escribieron en MySQL y no equivalen a integración real de cada combinación de permisos. Se generaron PDF de remitos minoristas y mayoristas con 65 líneas; se verificó la última línea, la paginación y la exclusión del listado y los botones.

Para mantener el sistema, revisar primero el componente común cuando falle el cierre, el foco o el tamaño en varios módulos. Si el error afecta importe, permisos, stock o saldo, seguir el formulario, el cliente HTTP y el endpoint correspondiente. Los navegadores de escritorio y móvil reales deben validarse antes de producción; no se certificó compatibilidad con navegadores antiguos ni tecnologías de asistencia específicas.

## 25 Compras y recepción de mercadería

### 25.1 Alcance y decisiones funcionales

El módulo registra qué mercadería se pide a un proveedor y qué cantidades llegan a cada local. Se accede desde Operaciones, Órdenes de compra. Permite crear, consultar, editar antes de recibir, anular sin recepciones, registrar entregas parciales, consultar recepciones, vincular una factura existente e imprimir los documentos informativos.

Se distinguen tres hechos. La orden expresa un pedido y no mueve stock ni deuda. La recepción registra mercadería y aplica el control de stock configurado. La factura de proveedor, registrada desde Proveedores, genera la obligación financiera y aplica el crédito disponible de acuerdo con el módulo existente. Relacionar esa factura con una recepción no vuelve a generar deuda ni registra un pago.

No se agregó una tabla Compra ambigua para duplicar el circuito. Se conservaron las dos entidades originales de órdenes de 2026 y se aprobaron tres tablas adicionales para estado y recepción. Las cantidades permanecen INT; en este módulo no se incorporan precios al pedido ni costos por línea recibida. Los precios existentes del catálogo y los importes de proveedores siguen utilizando DECIMAL.

### 25.2 Modelo original y relaciones

La referencia física es Diagrama BD.drawio de TALLER 2026, contrastada con el informe final y el DER. El informe pide conservar un registro detallado de productos pedidos y fecha. El diagrama físico contiene Orden_Compra y Orden_Compra_Detalle; no detalla una estructura suficiente para recepciones parciales por local.

| Tabla original | Campos conservados | Relación |
| --- | --- | --- |
| Orden_Compra | Id INT, Numero INT, Fecha_Pedido DATE, Id_Proveedor INT | Cada orden pertenece a un Proveedor |
| Orden_Compra_Detalle | Id INT, Id_Producto INT, Id_Orden_Compra INT, Cantidad INT | Cada línea relaciona una orden con Produto |

Se mantiene la grafía Produto de la base original. Fecha_Pedido admite NULL en SQL conforme al modelo; el formulario y la API exigen una fecha válida para nuevos pedidos. Se agregan autoincrementos, claves foráneas, número de orden positivo y único y una línea por producto dentro de una orden como precisiones de integridad. No se crea una entidad Local: se usa el campo entero y los locales habilitados por STOCK_LOCALS.

Un proveedor puede tener muchas órdenes; una orden tiene muchas líneas y puede tener varias recepciones. Cada recepción corresponde a una orden y un local. Sus líneas apuntan a las líneas de esa misma orden. Una factura puede respaldar varias recepciones; una recepción admite como máximo un vínculo de factura en esta versión.

### 25.3 Tablas adicionales aprobadas

La migración 013_purchases.sql crea cinco tablas: las dos originales y las tres de esta sección. Al publicar Compras, el instalador limpio incorporaba esas definiciones y creaba 41 tablas. Presupuestos agregó tres tablas, alcanzando 44. La edición 1.14 agrega la tabla técnica minorista de 015: el instalador vigente crea 45. La aplicación no sincroniza ni crea el esquema al arrancar.

| Tabla adicional | Campos | Función |
| --- | --- | --- |
| orden_compra_estado | orden_id, anulada, motivo, usuario_anulacion, fecha_anulacion, version | Estado técnico, anulación trazable y control de edición concurrente |
| Recepcion_Compra | Id, Id_Orden_Compra, Local, Fecha, Comprobante, Observacion, Id_Factura, Id_Usuario, Controla_Stock, Creada_En | Cabecera del hecho de recepción |
| Recepcion_Compra_Detalle | Id, Id_Recepcion, Id_Orden_Compra, Id_Orden_Detalle, Cantidad | Cantidades recibidas de cada línea del pedido |

Recepcion_Compra y su detalle son entidades nuevas de negocio, no simples tablas técnicas. El motivo de anulación admite hasta 250 caracteres. El comprobante de recepción es obligatorio, admite hasta 50 caracteres y es único dentro de una orden. Observacion admite hasta 250 y puede guardarse vacía. Id_Factura es opcional; se comprueba que corresponda al mismo proveedor antes de confirmarlo. Controla_Stock conserva el criterio aplicado a esa recepción, aunque luego cambie la configuración global.

Las claves foráneas compuestas de recepción y detalle incluyen Id_Orden_Compra. Evitan que una línea de recepción quede asociada a una línea de otra orden incluso ante una escritura fuera de la API. La cantidad debe ser positiva y la misma línea del pedido no se puede repetir dentro de una recepción. No se agregan columnas a las tablas originales para guardar totales derivados o estado de interfaz.

### 25.4 Estados edición y anulación

El estado se calcula a partir de las cantidades y la marca de anulación. No se mantiene una cadena de estado que pueda quedar desactualizada respecto de las recepciones.

| Estado visible | Condición | Acciones principales |
| --- | --- | --- |
| Pendiente | Orden vigente sin recepciones | Editar, anular, recibir e imprimir |
| Parcial | Existe recepción y queda cantidad pendiente | Recibir lo pendiente, consultar e imprimir |
| Recibida | Todas las líneas están completas | Consultar recepciones e imprimir |
| Anulada | Se confirmó la anulación sin recepciones | Consultar motivo e imprimir el registro conservado |

Editar orden y Anular orden requieren la versión consultada. Si otra persona ya modificó o recibió la orden, se rechaza la operación y se debe volver a consultarla. El servidor aplica estas reglas aunque el botón no esté disponible en la pantalla.

Después de la primera recepción no se permite editar ni anular el pedido. Tampoco se borra una recepción confirmada ni se cierra artificialmente el saldo pendiente de una orden parcial. Las correcciones y devoluciones a proveedor no forman parte de esta versión y requieren un circuito explícito posterior.

### 25.5 Operación desde las ventanas

La pantalla principal ofrece Órdenes de compra y Recepciones de mercadería, búsqueda y filtros por fechas. El listado de órdenes admite los estados Pendiente, Parcial, Recibida y Anulada. La búsqueda de órdenes usa proveedor o número; la de recepciones también usa el comprobante. Las fechas corresponden al pedido en el primer listado y a la recepción en el segundo. Los resultados se cuentan y paginan en la API.

Nueva orden de compra abre una ventana amplia. Se ingresan número, fecha y proveedor activo y se agregan productos activos mediante buscadores paginados. El número es un entero positivo introducido por el usuario; no se genera automáticamente. Se permiten entre una y cien líneas distintas con cantidades enteras positivas. Guardar orden presenta el detalle y la confirmación sin afectar deuda ni stock.

Ver orden muestra producto, pedido, recibido y pendiente, estado y recepciones relacionadas. Editar y Anular aparecen solamente antes de recibir. Registrar recepción abre una ventana secundaria sobre la orden; Cancelar recepción o Escape vuelve al detalle. Ver recepción muestra local, fecha, comprobante, productos y factura vinculada. Desde allí se puede volver a la orden o abrir Vincular factura.

Se reutiliza Modal.tsx para bloquear el fondo, adaptar el ancho, devolver el foco y cerrar solo la ventana superior con Escape. Durante el envío se impide el cierre. Los errores quedan dentro del formulario y los resultados confirmados aparecen en el detalle. Al cambiar de la recepción confirmada al detalle se desmontan las ventanas anteriores sin dejar bloqueado el desplazamiento del documento.

### 25.6 Recepciones parciales y cálculo de pendientes

Al registrar una recepción se elige un único local, fecha, comprobante, observación opcional y cantidad recibida de cada producto. Las cantidades vacías o cero no se envían como líneas. Debe existir al menos una línea positiva; ninguna puede superar lo que queda pendiente ni pertenecer a otra orden. La fecha no puede ser anterior al pedido ni posterior al día actual de Argentina.

Ejemplo: una orden pide 100 filtros. La primera recepción registra 60 en el local 1; quedan 40. Una segunda recepción registra 25 en el local 2; quedan 15. Una tercera recibe los 15 en el local 3 y completa la orden. Las tres recepciones se conservan con sus fechas y comprobantes.

El cálculo se realiza por línea del pedido. Se suma Recepcion_Compra_Detalle.Cantidad para Id_Orden_Detalle y se resta de Orden_Compra_Detalle.Cantidad. Los totales de cabecera son la suma de esas cantidades, no importes monetarios.

```sql
SELECT d.Id,
       d.Cantidad AS pedido,
       COALESCE(SUM(rd.Cantidad), 0) AS recibido,
       d.Cantidad - COALESCE(SUM(rd.Cantidad), 0) AS pendiente
FROM Orden_Compra_Detalle d
LEFT JOIN Recepcion_Compra_Detalle rd
  ON rd.Id_Orden_Detalle = d.Id
WHERE d.Id_Orden_Compra = ?
GROUP BY d.Id, d.Cantidad;
```

El parámetro representa la orden elegida y se envía separado del texto SQL. La consulta es ilustrativa del cálculo; el repositorio usa subconsultas equivalentes. Las sumas que mysql2 devuelve como texto se normalizan a números para el contrato de cantidades, que están acotadas a INT por línea. No se aplica esa conversión a dinero DECIMAL.

### 25.7 Stock deuda y factura existente

Con control de stock activado, la recepción suma unidades a Stock_Producto para el producto y local. Si falta esa fila, se crea con mínimo cero antes de sumar. Se rechaza un resultado que supere el rango INT. Se registra también un ingreso de stock auditado con referencia a la recepción y al número de orden.

Con control desactivado se conserva la recepción, se reduce lo pendiente del pedido y no se altera Stock_Producto. Controla_Stock guarda esa decisión. Reactivar el control después no ingresa retroactivamente esas cantidades. El estado del control continúa visible únicamente en su sección de Administración, conforme al criterio aprobado para el sistema.

La factura puede elegirse durante la recepción o vincularse después desde su detalle. El buscador consulta facturas del proveedor de la orden. La API vuelve a comprobar esa pertenencia y rechaza una factura de otro proveedor. Una vez confirmado el vínculo, no se permite sustituirlo desde esta pantalla. La misma factura puede relacionarse con varias recepciones para respaldar entregas parciales.

Ni la orden ni la recepción generan una Factura, un Pago_a_Proveedor, una nota de crédito ni un movimiento de Caja. Se utilizan los documentos financieros existentes. La vinculación no modifica Cuenta_Con_Proveedor ni reaplica FIFO. Tampoco se actualiza automáticamente Precio_Compra, ni se asignan costos de recepción o valorización a las líneas del pedido.

### 25.8 Recorrido por capas y ejemplo de recepción

PurchasesPage.tsx contiene los listados, los filtros y la selección de orden o recepción. PurchaseForms.tsx contiene las ventanas de alta, edición, recepción, anulación y vínculo. PurchasePicker.tsx pagina proveedores, productos y facturas. El cliente HTTP compartido envía cookie y CSRF; useSafeOperation conserva el mismo intento ante una respuesta incierta.

El controlador PurchasesController comprueba acceso mediante los guards globales y Roles. Las funciones de purchases.validation.ts rechazan campos desconocidos, fechas inválidas, UUID incorrecto, cantidades fuera de rango y líneas repetidas. PurchasesRepository coordina SQL parametrizado, bloqueos, recepción, stock y auditoría mediante DatabaseService. No hay SQL en los componentes React ni decisiones de stock confiadas al navegador.

Ejemplo ilustrativo de cuerpo para POST /api/compras/42/recepciones:

```json
{
  "local": 2,
  "date": "2026-12-23",
  "reference": "REM-PROV-DEMO-01",
  "note": "Entrega parcial de ejemplo",
  "invoiceId": null,
  "items": [
    { "detailId": 101, "quantity": 6 }
  ],
  "requestId": "f872846a-b417-4c35-9481-510217482058"
}
```

Los identificadores 42 y 101 son ejemplos; detailId identifica la línea de la orden, no el producto. Esto permite verificar el pendiente exacto y evita recibir mercadería ajena al pedido. La fecha debe ajustarse al caso real. requestId debe generarse una vez por intento lógico; no copiar el UUID del ejemplo para crear operaciones distintas. invoiceId null permite recibir antes de disponer de la factura.

El importe de una compra no se calcula multiplicando estas cantidades por un precio vigente del catálogo. La obligación económica se conserva en la factura registrada por Proveedores. Esta separación evita cambiar una deuda histórica cuando se edita un precio de producto.

### 25.9 Concurrencia reintentos y auditoría

Cada escritura usa una transacción InnoDB con aislamiento READ COMMITTED. Primero se bloquea el actor y se revalida que esté activo y conserve uno de los dos roles permitidos. Para recibir se obtiene un bloqueo compartido de configuracion_stock; se bloquean proveedor, orden y productos en un orden consistente y se validan los pendientes antes de modificar stock.

El bloqueo de la orden serializa recepciones y ediciones de usuarios distintos. Si dos personas intentan recibir las últimas seis unidades, solo una puede confirmarlas; la siguiente comprueba el pendiente actualizado y se rechaza. Las líneas se procesan en orden de producto para reducir bloqueos cruzados. Un interbloqueo o espera vencida se informa como conflicto para reintentar la misma operación.

La cabecera, sus líneas, el incremento de versión, las existencias cuando corresponde y los eventos de auditoría se confirman juntos. Si falla la auditoría, se revierte toda la recepción. Los eventos del módulo compras guardan el identificador de operación y una entrada normalizada permitida, sin credenciales. Los eventos de stock permiten consultar el ingreso desde el historial existente.

La identidad de reintento se registra en auditoria_eventos para el módulo compras y el actor. Antes de escribir, replay busca requestId y compara los valores normalizados de la solicitud. Un mismo intento confirmado devuelve el identificador original; cambiar operación o contenido con ese UUID produce conflicto. Por eso no se debe purgar esa auditoría sin conservar las identidades necesarias para evitar duplicados. No existe una columna Request_Id adicional en las tablas originales de órdenes.

### 25.10 Permisos API y validación

Administrador del sistema y Administrativo general pueden consultar y operar. Administrativo de ventas no ve la opción y la API lo rechaza. Las escrituras requieren sesión, origen válido y X-CSRF-Token. Los permisos se vuelven a comprobar dentro de la transacción. El interceptor de Administración evita almacenar respuestas sensibles en caché.

| Método y ruta bajo /api | Operación |
| --- | --- |
| GET /compras | Listar órdenes por búsqueda, estado y fechas |
| GET /compras/:id | Ver pedido, líneas pendientes y recepciones |
| POST /compras | Crear orden sin mover stock ni deuda |
| PATCH /compras/:id | Editar orden sin recepciones y con versión vigente |
| POST /compras/:id/anular | Anular orden sin recepciones, con versión y motivo |
| POST /compras/:id/recepciones | Confirmar recepción parcial o completa por local |
| GET /compras/recepciones | Listar recepciones por búsqueda y fechas |
| GET /compras/recepciones/:id | Consultar detalle y factura vinculada |
| POST /compras/recepciones/:id/factura | Vincular una factura existente del mismo proveedor |

Los listados aceptan search, from, to, page y pageSize; el de órdenes utiliza además state con all, pending, partial, received o cancelled. El tamaño de página se limita a 50. Las líneas de pedido y recepción se limitan a cien, con enteros positivos hasta 2147483647. La versión de edición admite cero. Los cuerpos desconocidos y los campos no permitidos se rechazan. La especificación Swagger se publica en /api/docs.

El número de orden es único en todo el sistema. El comprobante de recepción es único por orden. Un duplicado se devuelve como conflicto, sin generar un segundo documento. Los datos de fecha y local, el proveedor y los productos activos se verifican en el servidor, incluso si el formulario ya los filtró.

### 25.11 Impresión y ejemplos cargados

El detalle ofrece Imprimir orden / Guardar PDF o Imprimir recepción / Guardar PDF. Se abre una ventana Documento de compra que reutiliza el estilo sales-print-root. Imprimir / Guardar PDF invoca la impresión del navegador; el listado, las otras ventanas y los controles se ocultan en el documento impreso. Son documentos informativos sin valor fiscal y no sustituyen una factura del proveedor.

Las órdenes muestran proveedor, número, fecha, estado, productos y cantidades pedidas. Las recepciones muestran orden, local, fecha, comprobante y cantidades recibidas. Se conserva el acceso al detalle al cerrar la ventana de impresión. La navegación y el desplazamiento horizontal de tablas están disponibles también en pantalla estrecha.

Se realizó una carga puntual de seis órdenes DEMO para probar visualmente los estados. No se agregó un instalador de mocks ni se subieron esas filas a GitHub. La tabla siguiente describe el estado inicial de esa muestra; puede cambiar si el usuario continúa probando.

| Orden de ejemplo | Proveedor DEMO | Estado inicial | Pedido y recibido | Recepciones |
| --- | --- | --- | --- | --- |
| 970001 | Lubricantes Horizonte | Pendiente | 36 y 0 | 0 |
| 970002 | Repuestos Del Litoral | Pendiente | 50 y 0 | 0 |
| 970003 | Envases Paraná | Parcial | 60 y 25 | 1 |
| 970004 | Accesorios Ruta 12 | Parcial | 90 y 50 | 2 |
| 970005 | Distribuciones Costa | Recibida | 40 y 40 | 1 |
| 970006 | Filtros San Martín | Recibida | 60 y 60 | 2 |

Las seis recepciones de ejemplo se repartieron entre los tres locales y varias fechas. Al cargarlas, el control de stock estaba desactivado: no se modificaron existencias. Tampoco se alteraron las deudas. Los comprobantes usan el prefijo DEMO-REC y las observaciones los identifican como datos ficticios.

### 25.12 Pruebas evidencia y límites de esta edición

La referencia publicada es el commit 43980458052dbf62512241d6c80c5b7cf9c4d33a. GitHub Actions, ejecución 51490978832, finalizó con success: dependencias sin avisos altos o críticos que bloqueen el flujo, tipos, compilación backend/frontend, instalación de las bases MySQL, 39 pruebas generales, una prueba dedicada de stock opcional y recorridos de navegador. Consulta: https://github.com/MatiasYacob/del-sol/actions/runs/51490978832. Esa evidencia corresponde al código; la generación de esta edición documental se comprueba por separado.

purchases.rules.test.mjs comprueba cuerpos, fechas, UUID, rangos y repetición de líneas. purchases.integration.test.mjs comprueba roles, sesión y CSRF, edición con versión, recepciones parciales, sobreentrega rechazada, concurrencia por lo pendiente, reintento sin duplicación, factura de otro proveedor rechazada, vínculo sin deuda adicional, anulación y rollback ante auditoría fallida.

purchases.flow.mjs forma parte del recorrido de navegador de CI: crea una orden, recibe seis unidades en un local y cuatro en otro, recupera una respuesta perdida sin duplicar, vincula una factura existente, comprueba la deuda conservada, la impresión y la vista móvil. Antes de publicar se verificó también el módulo en una base temporal independiente con control de stock activado y desactivado; esa base se eliminó después de las comprobaciones.

La primera ejecución remota detectó que, al cerrar un remito, la devolución tardía del foco podía interrumpir la escritura en el siguiente producto. Se reemplazó el callback diferido por useLayoutEffect en DocumentButton. La ejecución completa del commit citado aprobó después de esa corrección. No se ocultó el fallo eliminando la comprobación del campo de venta.

Permanecen fuera del alcance devoluciones a proveedor, corrección o anulación de recepciones confirmadas, cierre forzado de pendientes de una orden parcial, recepción sin orden previa, entrega superior a la pedida, sustituciones de producto, transferencias entre locales, costos de recepción y valorización. Los documentos no generan facturación fiscal, pagos automáticos ni asientos contables. Las pruebas no certifican carga o disponibilidad productiva.


## 26 Presupuestos minoristas y mayoristas

### 26.1 Propósito y permisos

Un presupuesto conserva una cotización para consultar, editar, anular e imprimir. Se abre desde Operaciones, Presupuestos. Los tres roles originales pueden usar el módulo: Administrador del sistema, Administrativo general y Administrativo de ventas. Las escrituras requieren sesión, origen autorizado y CSRF; el servidor vuelve a comprobar al actor dentro de la transacción.

La cotización no reserva mercadería, no modifica Stock_Producto, no abre caja, no genera cobros y no crea deuda. Tampoco genera ventas, remitos ni facturas fiscales. La disponibilidad y el precio de una venta posterior deben validarse al confirmar esa venta.

### 26.2 Relación con el modelo original y esquema

El informe de 2026 contempla presupuestos, pero el esquema disponible no definía las tablas necesarias para conservar cabecera, renglones y estado. La ampliación aprobada se implementó en 014_quotes.sql: Presupuesto, Presupuesto_Detalle y presupuesto_estado. Utiliza las entidades originales Cliente, Produto y Usuario mediante claves foráneas y no altera sus nombres ni sus campos.

| Tabla | Campo o grupo | Tipo y función |
| --- | --- | --- |
| Presupuesto | Id y Numero | INT autoincremental y VARCHAR(36) único; número visible PRE con identificador de diez posiciones mínimas |
| Presupuesto | Fecha, Vigencia_Hasta | DATE; vigencia opcional y nunca anterior a la fecha del documento |
| Presupuesto | Modalidad | VARCHAR(10), retail o wholesale |
| Presupuesto | Id_Cliente, Id_Usuario, Local | Cliente opcional solo en minorista, autor obligatorio y local configurado |
| Presupuesto | Destinatario, CUIT, Direccion | VARCHAR(50), VARCHAR(19) opcional y VARCHAR(50); copia conservada para el documento |
| Presupuesto | Monto_Total, Descuento_Total | DECIMAL(22,2); importe neto y bonificación acumulada |
| Presupuesto | Observacion y marcas de tiempo | VARCHAR(250), Creado_En y Actualizado_En DATETIME(3) |
| Presupuesto_Detalle | Id, Id_Presupuesto, Id_Producto | Identidad y relación de cada renglón; un producto por presupuesto |
| Presupuesto_Detalle | Codigo y Descripcion | VARCHAR(20) y VARCHAR(100); copia del producto cotizado |
| Presupuesto_Detalle | Cantidad | INT positivo; no admite fracciones |
| Presupuesto_Detalle | Precio_Unitario, Importe_Descuento, Importe | DECIMAL(22,2), importes conservados y calculados en el servidor |
| Presupuesto_Detalle | Descuento | DECIMAL(5,2), porcentaje entre 0 y 99,99 |
| presupuesto_estado | presupuesto_id y version | PK/FK de cabecera y versión INT para edición concurrente |
| presupuesto_estado | anulado, motivo, usuario_anulacion, fecha_anulacion | Baja lógica, motivo VARCHAR(250), autor y DATETIME(3) |

La instalación limpia vigente crea 44 tablas, incluidos estos tres destinos. No ejecutar 001 a 014 después de instalar setup-fresh-development.sql en una base vacía. En una base histórica corresponde inspeccionar qué migraciones ya están aplicadas antes de ejecutar la que falte. Reportes no requiere una migración adicional.

### 26.3 Estados y vigencia

| Estado visible | Criterio | Operaciones |
| --- | --- | --- |
| Vigente | No anulado y sin vencimiento anterior a hoy en Argentina | Consultar, editar, anular e imprimir |
| Vencido | No anulado y Vigencia_Hasta anterior a hoy | Consultar, editar, anular e imprimir; no existe renovación automática |
| Anulado | presupuesto_estado.anulado igual a 1 | Consulta e impresión conservadas; edición y nueva anulación rechazadas |

El vencimiento se deriva al consultar; no se necesita un proceso que actualice filas a medianoche. Un documento sin fecha de vencimiento permanece vigente hasta su anulación. La edición usa version: si otra persona guardó antes, se informa conflicto y se debe volver a consultar.

### 26.4 Operación mediante ventanas

Nuevo presupuesto abre una ventana con modalidad, destinatario o cliente, local, fecha, vigencia, observación y renglones. Mayorista exige un cliente activo; minorista permite un destinatario sin cuenta. Cada producto debe estar activo y aparecer una sola vez. Los buscadores y la grilla reutilizan componentes del circuito de ventas, sin ejecutar una venta.

Al confirmar se informa el resultado y se abre el detalle. Ver muestra el documento conservado. Editar presenta el mismo formulario con versión. Anular solicita motivo y confirma dentro de su propia ventana; la fila no se borra. Imprimir abre el comprobante preparado para impresión o Guardar como PDF. Cerrar o Escape recupera el contexto del listado.

El listado permite buscar por número, destinatario o CUIT y filtrar modalidad, estado y fecha. Los resultados están paginados. Los estados de carga y los errores se muestran dentro de la ventana correspondiente, sin inventar que la operación fue exitosa cuando se perdió la respuesta.

### 26.5 Precios conservados y cálculo monetario

El navegador envía producto, cantidad y bonificación; no puede fijar precio unitario ni total. El servidor toma el precio minorista o mayorista del catálogo. Usa centavos enteros BigInt, calcula la bonificación y conserva el resultado en DECIMAL. El total es la suma de importes netos de los renglones.

```typescript
const previous = before?.items.find(
  (r) => Number(r.productId) === line.productId,
);
const keep = previous && before!.kind === input.kind;
const unitPrice = keep ? String(previous.unitPrice) : p[input.kind];
```

Este fragmento de quotes.repository.ts explica la decisión de edición: un producto que ya estaba cotizado mantiene su precio si sigue en la misma modalidad. Un producto nuevo o un cambio de modalidad toma el precio correspondiente del catálogo. El destinatario vinculado también conserva su copia si no cambia el cliente; imprimir no reemplaza esos datos por los actuales del catálogo.

Como ejemplo ilustrativo, dos unidades a 100,25 con bonificación de 5 % producen un bruto de 200,50, una bonificación redondeada de 10,03 y un neto de 190,47. La aplicación valida rango y redondeo en el servidor; el ejemplo no representa un registro real.

### 26.6 Capas transacción y recuperación

QuoteForm y QuotesPage administran interacción y ventanas. QuotesController valida contratos y delega en QuotesRepository. El repositorio utiliza el helper transaccional de clientes, revalida al actor y bloquea los registros relevantes. Crear o editar conserva cabecera, detalles, estado y auditoría como una unidad; un fallo de auditoría revierte toda la operación.

```text
QuoteForm / QuotesPage
  -> sesión y CSRF -> QuotesController
  -> quoteInput / quoteCancel -> QuotesRepository
  -> transacción y bloqueos
  -> Presupuesto + Presupuesto_Detalle + presupuesto_estado
  -> auditoria_eventos -> commit
```

useSafeOperation conserva requestId ante una respuesta incierta. El servidor busca la operación auditada para ese actor y solicitud, compara una representación canónica de la entrada y devuelve el identificador existente sin duplicar. Reutilizar el identificador con otros datos produce conflicto. La auditoría registra crear, editar y anular, con el contexto necesario para recuperar y consultar la operación.

### 26.7 Contrato de la API

Todas las rutas siguientes tienen el prefijo /api y admiten los tres roles comerciales.

| Método y ruta | Función |
| --- | --- |
| GET /presupuestos | Listado con search, state, kind, from, to, page y pageSize |
| GET /presupuestos/:id | Cabecera conservada, renglones y estado |
| POST /presupuestos | Crear; requiere CSRF y requestId |
| PATCH /presupuestos/:id | Editar; requiere CSRF, requestId y version |
| POST /presupuestos/:id/anular | Anular con reason, version y requestId |

Las fechas usan formato año-mes-día; state admite all, active, expired y cancelled. kind admite all, retail y wholesale. El tamaño máximo del listado es 50 por página. El error 400 señala una entrada inválida, 401 una sesión ausente o vencida, 403 un permiso u origen rechazado y 409 un conflicto de versión, estado o reintento.

### 26.8 Ejemplo de solicitud explicado

```json
{
  "kind": "retail",
  "clientId": null,
  "recipientName": "Destinatario de ejemplo",
  "address": "Dirección de ejemplo",
  "cuit": null,
  "local": 1,
  "date": "2026-12-26",
  "validUntil": "2027-01-05",
  "note": "Cotización informativa",
  "items": [{ "productId": 101, "quantity": 2, "discount": "5.00" }],
  "requestId": "7ee782c8-24ea-45cf-95af-3b3f633ec994"
}
```

Los identificadores y datos son ilustrativos. productId debe existir y estar activo. requestId debe generarse una vez para cada operación lógica; no reutilizar el del ejemplo. El servidor obtiene el precio y calcula el total. Para mayorista, kind es wholesale y clientId debe identificar un cliente activo; se toma la copia de sus datos desde la base.

### 26.9 Evidencia de pruebas

quotes.rules.test.mjs comprueba fechas, destinatario, modalidad, bonificación, productos repetidos y rechazo de importes enviados por el cliente. quotes.integration.test.mjs comprueba precios y destinatario conservados, roles, edición concurrente, idempotencia, rollback y ausencia de efectos en stock, caja o deuda. quotes.flow.mjs integra el recorrido de ventanas, respuesta perdida, documento imprimible y presentación móvil en el navegador de GitHub Actions.

La ejecución aprobada de esta edición también incluye estas pruebas, aunque el módulo se publicó previamente. Se distingue la evidencia del código de la revisión documental del HTML y PDF. Los datos de demostración cargados durante la prueba funcional viven en desarrollo y no forman parte del esquema ni de una carga obligatoria.

### 26.10 Límites y evolución

No se implementaron conversión automática a venta, aprobación por cliente, envío por correo o mensajería, firma, reserva de stock, recalculo masivo de precios ni emisión fiscal. Un presupuesto vencido no significa que exista deuda. Editar reemplaza sus renglones vigentes, conservando la trazabilidad en auditoría; no se presenta como un repositorio de versiones documentales inmutables con descarga de cada revisión.

## 27 Reportes Excel gráficos y niveles de stock

### 27.1 Propósito y alcance de los seis reportes

Reportes se abre desde Administración. Ofrece botones grandes para seleccionar una consulta, filtros propios, totales del conjunto, gráficos plegables, listado paginado, detalle en ventana, Excel e impresión/PDF. Trabaja con las tablas existentes: no crea tablas de resúmenes, no duplica movimientos y no requiere una nueva migración.

| Reporte | Unidad y criterio | Filtros específicos |
| --- | --- | --- |
| Ventas del período | Documentos vigentes y devoluciones por su fecha; ventas, bonificaciones y neto | Fechas, local, minorista/mayorista y búsqueda |
| Productos más y menos vendidos | Unidades vendidas, devueltas y netas; ranking o productos sin ventas | Fechas, local, modalidad, búsqueda y orden |
| Deudas de clientes | Saldo actual, vencido FIFO y próximo vencimiento | Búsqueda, zona y situación |
| Deudas a proveedores | Deuda, facturas vencidas y saldo a favor separados | Búsqueda y situación |
| Stock actual por local | Existencias y mínimos registrados por producto y local | Búsqueda, local y nivel |
| Seguimiento de compras | Cantidades pedidas, recibidas hasta ahora y pendientes | Fecha del pedido, proveedor/número y estado |

La fecha de generación acompaña cada resultado. Saldo actual y stock actual no se presentan como reconstrucciones a una fecha pasada. Una consulta de compras filtrada por fecha de orden incluye todas las recepciones confirmadas de esas órdenes hasta el momento de consulta, aunque alguna recepción tenga otra fecha.

### 27.2 Arquitectura por capas y permisos

ReportsPage gestiona selección, filtros, paginación y exportaciones. ReportDetail consulta comprobantes, movimientos de cuenta o renglones de una orden en una ventana de solo lectura. ReportCharts representa las series preparadas por el backend. Los contratos del frontend están en reports/api.ts; los estilos están en reports.css y reutilizan los componentes y estilos comunes del sistema.

En el backend, ReportsModule registra ReportsController, ReportsService y ReportsRepository. reports.validation.ts admite solo tipos de reporte y filtros conocidos. reports.sql.ts reúne las operaciones de ventas y productos. reports.charts.ts produce series del conjunto completo antes de paginar. El servicio genera el archivo Excel a partir del mismo resultado utilizado para listar e imprimir.

Los tres roles acceden a ventas, productos, deudas de clientes y stock. Solo Administrador del sistema y Administrativo general acceden a deudas de proveedores y compras. El frontend oculta esas dos opciones a Administrativo de ventas; el repositorio revalida al usuario activo y al rol dentro de la consulta, incluida la exportación. Los permisos no dependen de ocultar un botón.

### 27.3 Foto consistente y lectura sin efectos

```sql
SET TRANSACTION ISOLATION LEVEL REPEATABLE READ;
START TRANSACTION WITH CONSISTENT SNAPSHOT, READ ONLY;
-- Validar actor y rol; consultar filas de las entidades existentes.
-- Calcular resultado, totales y series del conjunto filtrado.
COMMIT;
```

Este fragmento reproduce el inicio de ReportsRepository.report. Las consultas de un reporte usan una misma conexión y foto consistente de InnoDB. READ ONLY impide que esa transacción actualice las entidades. Consultar o exportar no mueve stock, no registra cobros, no modifica cuentas y no crea documentos comerciales.

```typescript
const total = result.items.length;
const charts = reportCharts(kind, result.items);
const items = q.all
  ? result.items
  : result.items.slice((q.page - 1) * q.pageSize, q.page * q.pageSize);
```

El fragmento simplificado muestra el orden de cálculo: totales y gráficos corresponden a todos los registros que pasaron los filtros. La página es solo un recorte de presentación. Consultas y exportaciones realizadas en momentos distintos pueden diferir si hubo operaciones entre ambas; cada una tiene su propia fecha de generación.

### 27.4 Ventas devoluciones y fechas argentinas

Las cabeceras de Venta_Minorista y Remito se unen con Nota_Credito, sin unir primero los renglones a los importes de cabecera. Así se evita multiplicar el total de una venta por la cantidad de productos. Se excluyen remitos anulados mediante movimiento_correccion. Las correcciones actuales de un remito se reflejan en la consulta: no es un cierre contable histórico inmutable.

Una venta suma como importe positivo; una devolución resta del neto en su propia fecha. Las bonificaciones ya están incorporadas en el importe neto de cada documento y se informan por separado, sin restarlas dos veces. La devolución de una venta antigua puede producir un día con neto negativo. Ese valor se conserva en la tabla, Excel y gráfico de líneas.

```typescript
const from = new Date("2026-12-26T03:00:00Z").getTime();
const to = new Date("2026-12-27T03:00:00Z").getTime();
// Para el día argentino 26: eventMs >= from y eventMs < to.
```

La aplicación interpreta los días de negocio de Argentina en UTC-03. El límite superior es exclusivo al comienzo del día siguiente. No se aplica este filtro a deudas o stock actuales; el servidor rechaza un intento de corte histórico para no producir una cifra con significado falso.

### 27.5 Deudas FIFO y relaciones con los módulos

Clientes reutiliza el mismo SELECT_CLIENT y la misma normalización del módulo de cuentas corrientes. Los pagos cancelan primero el cargo más antiguo y solo el remanente con más de 30 días se considera vencido. La tabla informa monto vencido, monto del próximo vencimiento, fecha y días restantes. Se incluyen clientes dados de baja que todavía conserven deuda.

Proveedores consulta Cuenta_Con_Proveedor y calcula cada factura pendiente descontando Aplicacion_Cuenta_Proveedor. Se considera vencida una factura cuyo vencimiento es anterior al día actual. Las notas y pagos ya aplicados disminuyen ese pendiente. La deuda positiva y el saldo a favor se muestran separados: el crédito de un proveedor no oculta la deuda con otro.

El detalle de cliente y proveedor consulta los movimientos actuales al abrirse. El de compras consulta la orden y sus renglones; el de ventas permite abrir el comprobante original. Estas lecturas pueden ser posteriores a la foto del reporte, por lo que no se promete que el detalle sea una copia histórica de aquel instante. No hay acciones de escritura en las ventanas de reportes.

### 27.6 Gráficos nativos y significado

Se eligió SVG nativo y CSS, sin agregar una biblioteca de gráficos al frontend. React dibuja líneas y segmentos con los valores preparados por el servidor. Las etiquetas conservan los importes decimales exactos; la conversión a proporciones visuales no se usa para liquidar dinero ni sustituye los cálculos BigInt del backend.

| Reporte | Gráfico | Qué representa |
| --- | --- | --- |
| Ventas | Línea y barras | Neto por día con actividad, ventas y devoluciones del período |
| Productos | Barras | Unidades netas de los primeros diez del ranking seleccionado |
| Clientes | Dona | Deuda vencida y deuda por vencer dentro del conjunto filtrado |
| Proveedores | Dona y barras | Composición de deuda y comparación separada de deuda/saldo a favor |
| Stock | Dona | Cantidad de registros producto/local en cada nivel, no valor monetario ni unidades acumuladas |
| Compras | Dona | Cantidad de órdenes por estado, no importes de compra |

La línea une días con actividad; no rellena automáticamente con ceros los días sin movimientos. Un ranking sin ventas puede tener valores netos cero o negativos si hubo devoluciones; las barras conservan su signo. Una dona sin total positivo informa que no hay proporciones para representar. Las etiquetas y valores siguen visibles y el gráfico diario ofrece Ver valores diarios.

Mostrar gráficos y Ocultar gráficos permiten plegar esa parte sin cambiar filtros o totales. El PDF incluye los gráficos del resultado de impresión. Excel exporta filas y totales; no contiene objetos gráficos nativos de Excel ni una imagen de la pantalla.

### 27.7 Colores estables del nivel de stock

| Nivel | Regla | Presentación |
| --- | --- | --- |
| Disponible | Existencias mayores que cero y no inferiores al mínimo | Verde, con texto legible |
| Bajo mínimo | Existencias mayores que cero e inferiores al mínimo | Amarillo, con texto oscuro |
| Agotado | Existencias iguales a cero | Rojo, con texto legible |

El listado de Productos y stock y la tabla de Reportes comparten las clases stock-ok, stock-low y stock-out. Sus etiquetas usan negrita, fondo suave y borde. El gráfico y su leyenda asignan color por nombre del nivel, de modo que filtrar u ordenar no intercambia los significados. El filtro Bajo mínimo también puede incluir un agotado cuyo mínimo sea mayor que cero; la etiqueta conserva Agotado para distinguirlo.

```typescript
const stockColors: Record<string, string> = {
  Disponible: "#416c60",
  Agotado: "#9b3c35",
  "Bajo mínimo": "#b47b20",
};
```

Este fragmento de ReportCharts.tsx fija los colores de los segmentos y de la leyenda. El texto acompaña al color para que la interpretación no dependa exclusivamente de distinguir tonos. Los valores de stock son los registrados: cuando el control global estuvo desactivado, no se reconstruyen automáticamente movimientos omitidos. El aviso del modo global continúa limitado a su pantalla de Administración.

### 27.8 ExcelJS y precisión de las exportaciones

ExcelJS 4.4.0 se ejecuta en el backend y produce archivos .xlsx. Se conserva en las dependencias de backend y raíz para fijar correctamente el árbol compartido de npm; el lockfile y los overrides fijan unzipper 0.12.5 y uuid 11.1.1. Las versiones no representan una garantía permanente: GitHub vuelve a revisar avisos de dependencias en cada ejecución.

El libro contiene Reporte y Totales. La primera hoja incluye título, criterio temporal, fecha, filtros, cabeceras, filas completas, autofiltro y cabeceras inmovilizadas. La segunda explica los totales, el número exportado y la precisión. El servidor fuerza all para exportar todos los resultados filtrados; la página visible no limita el archivo.

Excel admite aproximadamente quince cifras significativas en sus celdas numéricas. excelValue convierte a número solo si el importe conserva exactamente dos decimales al volver a texto y cabe en ese límite. Los importes grandes y enteros fuera del rango seguro se escriben como texto decimal exacto. Esto protege la precisión, aunque el lector de Excel deba tratarlos explícitamente como texto.

```typescript
excelValue("123.45", "money");
// Número con formato monetario de dos decimales.
excelValue("99999999999999999999.99", "money");
// Texto exacto; no redondear en una celda numérica.
```

Los textos de usuarios se guardan como valores literales, sin construir fórmulas ni hipervínculos. Un nombre que empiece con signo igual permanece texto; la prueba comprueba que no exista una fórmula. La respuesta usa el tipo MIME de .xlsx, Content-Disposition attachment y Cache-Control no-store.

### 27.9 Impresión PDF y ventanas

Imprimir / Guardar PDF pide una versión completa del resultado con all=true y abre Reporte para imprimir en el Modal compartido. Incluye el criterio, fecha de generación, filtros, totales, gráficos y todas las filas. Los datos de filtros pertenecen a esa respuesta y no al borrador que se esté editando en el formulario.

El navegador genera la impresión; no se incorporó un motor PDF al servidor. La hoja usa A4 horizontal y márgenes de 12 mm mediante una página CSS nombrada. body:has(.report-print-root) activa esa orientación solo al imprimir el reporte. Se ocultan menú, botones y herramientas de ventana y se permite que la tabla continúe en páginas posteriores.

Los detalles reutilizan dialog, showModal y createPortal. Cerrar o Escape devuelve el foco al botón que abrió la ventana. La operación del listado conserva filtros y página. El formato informativo no constituye una factura, remito fiscal, balance contable ni certificación de stock físico.

### 27.10 API validación y contratos

| Método y ruta | Respuesta | Acceso |
| --- | --- | --- |
| GET /api/reportes/:kind | Filas, columnas, totales, filtros, fecha de generación y series | Tres roles; proveedores y compras restringidos |
| GET /api/reportes/:kind/excel | Libro completo .xlsx | Los mismos permisos que el reporte |

kind admite ventas, productos, deudas-clientes, deudas-proveedores, stock y compras. Los filtros aceptados son search, from, to, local, mode, state, ranking, zone, page, pageSize y all. La validación rechaza campos desconocidos y combinaciones sin significado: por ejemplo, local en una deuda global o modalidad en compras. La página puede contener hasta 50 filas; la pantalla usa diez.

```text
GET /api/reportes/stock?local=1&state=out&page=1&pageSize=10
GET /api/reportes/ventas?from=2026-12-01&to=2026-12-26
GET /api/reportes/deudas-clientes?state=overdue&zone=Centro
GET /api/reportes/compras/excel?state=partial
```

Las búsquedas se parametrizan en SQL y se tratan como texto literal. Los estados válidos dependen del reporte. La documentación Swagger está dentro del módulo Reportes; una sesión válida sigue siendo obligatoria para invocar los endpoints desde la interfaz de documentación.

### 27.11 Recursos y límites de volumen

El repositorio limita cada conjunto consultado a 20.000 filas. Si se supera, rechaza el reporte y pide acotar filtros; no entrega una exportación silenciosamente incompleta. Es una protección del proceso actual, no una prueba de escalabilidad a millones de registros ni una garantía de tiempos máximos de consulta.

Filas, totales y gráficos se calculan en memoria tras una lectura consistente. No hay cola de exportación, caché distribuida, exportación en streaming ni tablas materializadas. Para volúmenes mayores deberá medirse el plan SQL, ajustar índices y decidir paginación y agregación en servidor sin cambiar el significado de los totales. Los primeros diez productos del gráfico están limitados de forma explícita; la tabla y el Excel mantienen todo el ranking permitido por los filtros.

### 27.12 Pruebas en GitHub Actions

Las pruebas completas se ejecutan después del push en GitHub Actions y se revisan antes de declarar terminada la entrega. No se vuelven a ejecutar localmente por rutina, conforme al criterio acordado para reducir consumo de recursos. La generación y revisión visual del manual se realizan por separado y no son pruebas de la aplicación.

reports.rules.test.mjs cubre filtros, fechas argentinas, gráficos con devoluciones negativas, importes grandes exactos y texto literal en Excel. reports.integration.test.mjs crea operaciones temporales reales, verifica ventas, FIFO, proveedores, stock, compras, permisos y exportación completa, compara gráficos de una página con los del conjunto y comprueba que reportar no altera los saldos o existencias.

reports.flow.mjs forma parte de commerce.e2e.mjs. En Chromium comprueba los seis reportes, filtros, doce productos repartidos en dos páginas, gráficos plegables, detalle en ventana, descarga de doce filas a Excel, impresión completa y ancho móvil. No se conecta al MySQL del usuario: GitHub usa bases temporales de 44 tablas y las descarta al terminar.

La referencia histórica de Reportes en la edición 1.9 es 6298b2c6ecab54c2c564955e9420663659554482. La ejecución Verificaciones Del Sol finalizó con success: 45 pruebas generales, una adicional de stock opcional, tipos, compilación, revisión de dependencias, instalación MySQL y recorrido de navegador. Evidencia: https://github.com/MatiasYacob/del-sol/actions/runs/51981916163. Esta evidencia corresponde a ese código; los cambios del manual se publican y verifican después.

### 27.13 Límites funcionales y siguientes pasos

No se calculan ganancias o margen sin costos históricos fiables. No hay corte histórico de deuda/stock, valorización de inventario, cierre contable, integración fiscal, envío programado de reportes ni gráficos incrustados en Excel. El módulo de compras informa seguimiento de cantidades; no confunde órdenes o recepciones con facturas y pagos.

Backups y restauración verificada se incorporan en el capítulo 28. El asistente de consultas está implementado y se describe en el capítulo 29. El despliegue productivo sigue pendiente. También quedan validación con usuarios, carga y operación productiva. Mantener este capítulo alineado con los contratos y resultados de CI, sin convertir una prueba aprobada en una afirmación de disponibilidad o exactitud de datos ingresados manualmente.

## 28 Backups y restauración de la base de datos

### 28.1 Alcance original y decisiones aprobadas

El diagrama Administrador del sistema V3 de TALLER 2026 incluye Gestionar Back-Up, Realizar Back-Up Base de datos y Levantar Back-Up base de datos. El actor responsable es Administrador del Sistema. El diagrama físico no incorpora una entidad de respaldo ni establece formato de archivo, frecuencia o retención. Al incorporarse Backups se conservaron las 44 tablas entonces vigentes, sin tablas propias de respaldo ni cambios de negocio. La edición 1.14 respalda 45 tablas tras agregar el historial minorista; ver 32.11.

El usuario aprobó un módulo con ventanas, respaldo completo, programación, historial y restauración en una base independiente antes de activarla. Se eligieron las herramientas nativas mysqldump y mysql para el contenido SQL, Node.js para procesos y flujos de archivos, y un catálogo privado fuera de MySQL. Esta separación permite conservar información de recuperación aunque la base de la aplicación no permita iniciar sesión.

La prueba funcional del usuario confirmó creación y preparación verificada sin cambiar los datos utilizados por la aplicación. La activación real, el cierre de sesiones y la recuperación local se comprobaron en las bases desechables de GitHub Actions, no sobre los datos del usuario.

### 28.2 Arquitectura por capas y procesos

BackupsPage administra listado, formularios y seguimiento. Los contratos están en backups/api.ts y las ventanas reutilizan Modal. BackupsController expone las rutas administrativas; BackupsService valida actor, entradas, programación y cola persistente. BackupStore conserva catálogo, configuración, trabajos y destino activo. BackupRunner ejecuta las operaciones y backup.native.ts encapsula conexiones, herramientas MySQL, compresión y comprobaciones.

```text
BackupsPage + Modal
  -> sesión, rol administrador y CSRF
  -> BackupsController -> BackupsService
  -> trabajo persistido -> proceso backup.worker.js
  -> BackupRunner -> mysqldump / mysql
  -> archivos privados y base de recuperación
```

La tarea se ejecuta en un proceso Node separado del ciclo HTTP. El navegador consulta su progreso; cerrar una ventana no cancela la operación. Un reinicio o cierre del sistema puede interrumpir el proceso: el historial contempla ese estado y no lo presenta como éxito. La API no recibe SQL, nombres de bases de destino ni rutas de ejecutables aportadas por el navegador.

### 28.3 Acceso administrador y cuentas técnicas

Solo Administrador del Sistema ve y utiliza Backups y restauración. La API aplica el rol, sesión y CSRF; antes de crear una tarea se comprueba que el actor siga activo y conserve el rol. El proceso vuelve a validarlo al comenzar y antes de activar. Para la activación también se verifica la contraseña actual del usuario de la aplicación, distinta de una contraseña de MySQL.

| Cuenta | Permisos previstos | Ámbito |
| --- | --- | --- |
| Aplicación | SELECT, INSERT, UPDATE, DELETE | Base original y familia de recuperación; sin DDL |
| Lectura de backups | SELECT | Base original y familia de recuperación |
| Recuperación | SELECT, INSERT, UPDATE, DELETE, CREATE, DROP, ALTER, INDEX, REFERENCES, LOCK TABLES | Solo la familia de bases de recuperación |
| Administrador MySQL de preparación | Crear cuentas y conceder los permisos anteriores | Se utiliza durante la preparación; no es la identidad habitual del módulo |

La familia usa los primeros treinta caracteres del nombre original, seguidos de _r_ y un sufijo aleatorio de doce caracteres hexadecimales. El asistente escapa los guiones bajos al conceder permisos por patrón, para no convertirlos accidentalmente en comodines. No otorga privilegios globales ni GRANT OPTION a las cuentas técnicas. La cuenta recuperadora no recibe permisos sobre la base original; después de activar una recuperación, la base activa pertenece a esa familia y debe protegerse también frente al acceso técnico directo.

```sh
npm run setup-backups -w @del-sol/backend
```

Este asistente solicita el acceso administrador de MySQL sin mostrar la contraseña. Genera credenciales aleatorias para las dos cuentas técnicas, guarda solo esas nuevas credenciales y la ubicación privada en el .env local, y conserva una copia anterior de la configuración. La actualización del .env es atómica. Se debe reiniciar el backend para cargarla. No incluir nombres o contraseñas reales en ejemplos, capturas o repositorio.

### 28.4 Archivos privados configuración y clave

La carpeta predeterminada es apps/backend/backups/DB_NAME, resuelta desde la ubicación del backend y no desde la consola actual. BACKUP_DIRECTORY permite elegir otra ubicación. El directorio no se sirve por HTTP y está excluido de Git. Los archivos de origen de los módulos backups sí están versionados: .gitignore distingue las carpetas de datos de las carpetas de código.

| Elemento | Propósito |
| --- | --- |
| copies | Paquetes .dsbackup y registros de catálogo firmados |
| jobs | Estado persistente de cada tarea |
| settings.json | Horario, retención y control de versión |
| active.json | Destino activado, destino anterior, fecha y tarea de origen |
| maintenance.json | Recuperación que mantiene suspendidas las operaciones |
| requests y job.lock | Coordinación de operaciones en curso y exclusión de tareas |
| work | Archivos temporales de ejecución y resultados de verificación |
| .backup-key | Clave privada de integridad, salvo ubicación externa configurada |

Catálogo, trabajos, configuración, mantenimiento y destino activo llevan autenticación de integridad. Los marcadores de coordinación y bloqueo son archivos operativos privados; no se presentan como un registro inalterable. La firma no protege frente a un administrador del equipo que también disponga de la clave.

Las variables nuevas son BACKUP_DIRECTORY, BACKUP_SIGNING_KEY_FILE, BACKUP_DB_USER, BACKUP_DB_PASSWORD, RESTORE_DB_USER, RESTORE_DB_PASSWORD, MYSQLDUMP_PATH y MYSQL_CLIENT_PATH. Los ejecutables se buscan en PATH o en la instalación estándar de MySQL Server 8.0 para Windows, salvo rutas configuradas. Se recomienda usar rutas absolutas para ubicaciones personalizadas.

### 28.5 Crear y descargar una copia

Desde Administración, Backups y restauración, Crear copia abre una ventana con Motivo. Al confirmar se registra una tarea y se abre su detalle. El listado muestra fecha, autor, origen manual/automático/seguridad, tamaño e integridad. Detalle explica qué se comprobó y Descargar permite conservar el paquete fuera de la máquina del servidor.

El proceso valida el esquema, ejecuta mysqldump para obtener una copia consistente de InnoDB, comprime el flujo y vuelve a comprobar que la estructura no haya cambiado. No deben ejecutarse migraciones ni DDL externos mientras se crea el respaldo. Las opciones evitan incluir tablas del sistema MySQL, tablespaces y estado GTID ajeno al objetivo de restaurar esta aplicación.

El respaldo vigente contiene estructura y datos de las 45 tablas, incluidos usuarios de la aplicación, hashes, sesiones, auditoría y configuración de stock. No contiene cuentas del servidor MySQL, la contraseña root, el código fuente ni el .env. La configuración de backups y su clave se conservan fuera de la base y necesitan resguardo separado.

La copia se publica en el catálogo cuando su archivo completo supera la comprobación de integridad. Integridad comprobada significa que el paquete es completo y auténtico para esta instalación; no sustituye una restauración de prueba. Descargar vuelve a verificar el paquete y registra la acción de auditoría.

### 28.6 Formato del paquete e integridad

Un archivo .dsbackup es un paquete propio del módulo: cabecera identificadora, manifiesto autenticado y carga SQL comprimida con gzip. El manifiesto conserva identificador, fecha, versión de esquema 015, huella de estructura, nombres de tablas, tamaño, origen y SHA-256 del contenido comprimido. La autenticación utiliza HMAC-SHA256 con la clave privada de la instalación.

```typescript
createHmac("sha256", privateKey)
  .update(JSON.stringify(manifest))
  .digest("hex");
```

El fragmento simplifica la firma de BackupStore. La implementación compara firmas con timingSafeEqual y comprueba tamaño y huella del contenido antes de ejecutar una importación SQL. No acepta un archivo .sql arbitrario ni un paquete de otra instalación cuya clave no se haya recuperado por una vía confiable.

La compresión y la firma no cifran los datos. El archivo contiene información sensible y debe guardarse con acceso restringido, especialmente al descargarlo o copiarlo a otro dispositivo. La clave privada no viaja en la descarga. Para recuperar en otro equipo deben conservarse la copia y, separadamente, la clave configurada por BACKUP_SIGNING_KEY_FILE o el archivo .backup-key. No reemplazar la clave por una nueva si se necesitan verificar las copias anteriores.

### 28.7 Importar una copia conservada fuera del servidor

Importar copia abre una ventana para seleccionar un archivo .dsbackup de hasta 512 MiB, equivalentes a 512 por 1024 por 1024 bytes. Se envía como application/octet-stream con sesión y CSRF, mediante un flujo limitado. El archivo se conserva temporalmente en una ruta generada por el servidor; el navegador no decide su destino.

La tarea de importación comprueba cabecera, versión, firma, tamaño y contenido, sin ejecutar el SQL. Si el mismo identificador ya existe con el mismo contenido, se conserva la copia existente. Un identificador existente con otro contenido se rechaza. Importar añade una copia al catálogo; preparar y activar son acciones posteriores distintas.

La recuperación en otro equipo requiere preparar MySQL, la aplicación y sus cuentas técnicas, configurar la ubicación privada y recuperar la clave anterior antes de importar. La descarga no es un instalador completo del servidor ni un reemplazo del .env. No cargar el paquete directamente en Workbench como si fuera un SQL sin cabecera.

### 28.8 Preparar una restauración sin cambiar la base actual

Preparar restauración abre una ventana que explica que se utilizará otra base. El proceso valida el paquete y su compatibilidad, genera un nombre dentro de la familia autorizada y crea la base candidata. Ejecuta mysql para importar allí el contenido, sin borrar ni renombrar las tablas de la base utilizada por la aplicación.

Se comprueban las 45 tablas InnoDB, columnas, claves, restricciones e índices. La huella también contempla la configuración de mayúsculas de MySQL: no se promete portabilidad automática entre servidores con convenciones incompatibles. Se recorren las relaciones para detectar referencias huérfanas y se exige al menos un administrador activo con un hash Argon2id compatible.

Después se eliminan las sesiones de la candidata y se comprueba que la cuenta habitual de la aplicación pueda consultarla. Solo una preparación completada y todavía no consumida puede activarse. La fila del catálogo informa Restauración de prueba verificada y la tarea queda pendiente de activación. Los datos comerciales activos siguen en la base anterior; las acciones administrativas sí se registran en auditoría.

### 28.9 Prueba segura desde las ventanas

1. Anotar como referencia el stock de un producto y el saldo de un cliente.
2. Crear una copia con un motivo identificable y esperar Completada.
3. Descargarla y conservar otra copia en una ubicación privada separada.
4. En esa copia elegir Preparar restauración y confirmar la base independiente.
5. Esperar Copia restaurada y verificada; pendiente de activación.
6. Volver a consultar los valores de referencia del sistema y confirmar que no cambiaron.
7. Cerrar la ventana sin pulsar Activar restauración si solo se quiere verificar el respaldo.

Este procedimiento ejecuta una restauración real en otra base. No es una mera comprobación del nombre o tamaño del archivo. El usuario confirmó este circuito en desarrollo sin reemplazar sus datos actuales. Si aparece Fallida o Interrumpida, consultar Ver progreso y resolver el problema antes de intentar la activación.

### 28.10 Activación mantenimiento y regreso al sistema

Activar restauración se ofrece dentro del detalle de una preparación completada. La confirmación pide motivo, la palabra RESTAURAR y la contraseña actual del administrador de la aplicación. La contraseña no se guarda en el trabajo ni en auditoría. Las rutas de preparación y activación tienen un límite específico de solicitudes.

```text
Confirmación de administrador
  -> mantenimiento y bloqueo de nuevas operaciones
  -> esperar las operaciones en curso
  -> respaldo de seguridad de la base que estaba activa
  -> validar otra vez la candidata y eliminar sus sesiones
  -> registrar restauración en la candidata
  -> activar destino mediante archivo firmado y escritura atómica
  -> salir de mantenimiento y publicar Completada
```

Los controles de acceso consultan mantenimiento antes de entrar al controlador. El interceptor conserva un marcador mientras termina cada operación; el proceso espera su drenaje antes del respaldo de seguridad. Se admite consultar salud y progreso durante mantenimiento, mientras el acceso de la sesión siga siendo válido. La activación web se detiene si no puede crear su respaldo de seguridad.

DatabaseService conserva el mismo punto de acceso para todos los módulos, pero toma el destino del registro activo verificado. Al detectar un cambio crea el pool para la base recuperada y cierra el anterior. La activación persiste para los siguientes inicios del backend sin reescribir DB_NAME en el .env. No se debe editar active.json manualmente ni cambiar DB_NAME para intentar simular esa activación.

La base anterior se conserva. Volver a datos más recientes exige elegir la copia de seguridad correspondiente y repetir preparación y activación; no hay reversión contable automática de operaciones posteriores. Todas las sesiones de la base recuperada quedan invalidadas: se inicia sesión con usuarios y contraseñas existentes al crear la copia. No se promete ROLLBACK del DDL ni se reemplazan tablas de negocio sobre la base original.

### 28.11 Programación retención e interrupciones

Programación automática abre una ventana con activación, hora argentina y número de copias automáticas a conservar, entre 1 y 90. El valor inicial es desactivada, horario 02:00 y retención de siete. El archivo tiene una versión para rechazar una edición basada en datos antiguos. Guardar la configuración se audita.

El proceso comprueba el horario cada minuto y al iniciar. Necesita el backend en funcionamiento. Después de la hora prevista intenta una copia por día; si el servidor estaba apagado, al volver a iniciarse intenta la correspondiente al día actual. No crea un respaldo por cada día perdido ni garantiza reintentos ilimitados ante un fallo.

La retención elimina solo copias automáticas antiguas después de conservar las más recientes. No elimina copias manuales, respaldos de seguridad ni copias asociadas a preparaciones conservadas. Tampoco borra automáticamente bases anteriores o candidatas: su espacio debe administrarse con un procedimiento específico, sin confundirlas con archivos de copia.

Los estados son Pendiente, En ejecución, Completada, Fallida e Interrumpida. El bloqueo impide dos tareas simultáneas sobre el mismo catálogo. Al volver a iniciar se revisan procesos desaparecidos. Si una recuperación interrumpida dejó mantenimiento, se exige revisión local; no se desbloquea suponiendo que la operación terminó bien.

### 28.12 Recuperación local cuando no funciona el login

El asistente local usa la configuración privada del servidor y los mismos controles de paquete y destino que el módulo. No requiere una sesión de usuario de la base averiada. Quien pueda ejecutarlo y leer esas credenciales tiene una capacidad administrativa sensible y debe contar con acceso autorizado al equipo.

```sh
npm run backups -w @del-sol/backend -- estado
npm run backups -w @del-sol/backend -- crear
npm run backups -w @del-sol/backend -- importar "RUTA_A_COPIA.dsbackup"
npm run backups -w @del-sol/backend -- preparar ID_DE_COPIA
npm run backups -w @del-sol/backend -- activar ID_DE_PREPARACION RESTAURAR
```

Las rutas y los identificadores del ejemplo deben reemplazarse por valores reales. Preparar devuelve un identificador de trabajo distinto del identificador del archivo. Activar requiere el de la preparación completada. MySQL debe estar iniciado aunque la base de la aplicación sea la que no existe o no permite el login.

La opción --origen-inaccesible permite una recuperación local explícita cuando el origen no puede respaldarse por indisponibilidad o daño reconocido. En ese caso no se afirma que exista una copia de seguridad previa completa; la base anterior se conserva cuando está presente. Esta opción no desactiva firma, compatibilidad de la candidata ni exigencia de administrador activo, y no está disponible como un permiso equivalente en la API web.

```sh
npm run backups -w @del-sol/backend -- desbloquear CONFIRMAR
```

Desbloquear solo procede si el proceso de mantenimiento ya no está vivo. Revisa el destino registrado para clasificar la tarea interrumpida y no modifica tablas. Los asistentes existentes de creación de administrador, restablecimiento de contraseña y cargas de desarrollo resuelven ahora la base activada y dejan un marcador hasta finalizar, para no escribir silenciosamente en la anterior ni cruzarse con una recuperación.

### 28.13 Contratos API y auditoría

| Método y ruta | Propósito |
| --- | --- |
| GET /api/backups?page=1 | Catálogo de diez filas por página, últimas tareas, configuración y disponibilidad |
| GET /api/backups/trabajos/:id | Estado y progreso de una tarea, sin rutas ni credenciales |
| POST /api/backups | Crear con note y requestId |
| PATCH /api/backups/configuracion | enabled, hour, keep y expectedVersion |
| POST /api/backups/importar | Carga binaria de un paquete firmado |
| GET /api/backups/:id/descargar | Descargar una copia comprobada y auditar la acción |
| POST /api/backups/:id/preparar | Preparar con requestId, sin activar |
| POST /api/backups/recuperaciones/:id/activar | Confirmar con note, requestId, confirmation y password |

Se rechazan campos desconocidos, identificadores inválidos y rutas aportadas por el usuario. requestId conserva la identidad de un intento lógico; repetirlo con la misma entrada devuelve la tarea existente y cambiar la entrada produce conflicto. Los resultados que la tarea añade después no cambian la identidad original del intento.

Auditoría incorpora el módulo backups y acciones respaldar, importar, verificar, descargar, restaurar y editar la configuración. Los trabajos firmados conservan también errores e interrupciones fuera de MySQL. En una restauración el nombre del actor de origen se conserva sin atribuir su identificador antiguo a una persona distinta en la base recuperada; se usa el identificador técnico cero y el contexto de origen. No se guardan contraseñas, tokens o claves privadas en esos eventos.

### 28.14 Evidencia de GitHub Actions

La referencia de esta edición es 4d53715049f1e1b422fe6d4eb99680d39b5cee89. Verificaciones Del Sol terminó en success: 48 pruebas generales, una de backups/restauración y una de stock opcional, además de tipos, compilación, dependencias y navegador. Son 50 pruebas backend aprobadas. Evidencia: https://github.com/MatiasYacob/del-sol/actions/runs/52036106065. Los cambios documentales posteriores se publican y verifican en su propia ejecución.

backups.rules.test.mjs comprueba firmas, nombres permitidos, bloqueo, drenaje, alteración de archivos, clave distinta, límite de carga y recuperación idempotente de una tarea que ya añadió su resultado. backups.integration.mjs solo admite la base desechable del_sol_backup_ci: crea y restaura datos reales de prueba, verifica precisión DECIMAL, permisos, mantenimiento, respaldo previo, sesiones invalidadas, base anterior conservada y recuperación mediante CLI sin login operativo.

backups.flow.mjs recorre creación, progreso, detalle, descarga, programación, importación y ancho móvil con Chromium. El primer recorrido detectó que Completada se publicaba antes de salir de mantenimiento; se corrigió el orden y se mantuvo la comprobación. El navegador también identificó una etiqueta de Motivo ambigua por incluir el contenido inicial del textarea; se asoció explícitamente con su campo. No se eliminaron las verificaciones para obtener el resultado verde.

La referencia histórica anterior utilizó cuatro bases de 44 tablas. La edición 1.14 prepara 45 tablas en cada base inicial y conserva las cuentas técnicas limitadas a la familia de recuperación de su prueba. El contenedor, sus credenciales y las bases creadas se descartan al terminar; no se usa el MySQL local del usuario. Las pruebas completas continúan ejecutándose después del push en GitHub Actions; la generación y revisión visual del manual son tareas documentales separadas.

### 28.15 Límites y preparación productiva

El esquema admitido es la versión 015 con 45 tablas InnoDB, sin vistas, eventos, rutinas o triggers adicionales admitidos por este formato. Una estructura distinta requiere evaluar compatibilidad, no forzar su importación. Cada ejecución nativa tiene un máximo de quince minutos, el drenaje admite hasta dos minutos y el contenido descomprimido está limitado a 4 GiB. Estos límites no acreditan tiempos de recuperación para una base grande.

No hay cifrado del archivo, almacenamiento externo automático, recuperación hasta una transacción mediante binlogs, copias incrementales, replicación ni alta disponibilidad. El respaldo descargado no cubre por sí solo un fallo total del equipo: necesita otra ubicación y custodia separada de clave y configuración. La coordinación actual usa el directorio privado compartido del servidor; varios nodos con discos independientes exigirían otra coordinación.

La activación es una decisión administrativa que vuelve los datos al instante del respaldo. El usuario validó la preparación sin reemplazo en desarrollo; la activación automatizada se probó en CI. Antes de producción se deben definir protección del almacenamiento, HTTPS, custodia y rotación de claves, monitoreo de tareas y espacio, recuperación de un servidor nuevo y ensayos con volumen real. El asistente de consultas se incorpora en el capítulo 29; el despliegue productivo continúa pendiente.


## 29 Asistente de consultas de productos y clientes

### 29.1 Alcance y relación con el proyecto original

El asistente permite consultar precios, existencias, información de clientes y cuentas corrientes desde un menú guiado. Se abre en Administración, Asistente de consultas. Respeta el diagrama conversacional y el diagrama de estados del material TALLER 2026, dentro de Diagramas CHATBOT. Conserva los caminos Productos, Clientes, otra consulta y salida, con mensajes de búsqueda y resultado no encontrado.

El dibujo original menciona CUIL. El usuario aprobó utilizar el CUIT existente en Cliente y permitir también búsqueda por nombre. No se agregó un campo CUIL ni se alteraron las relaciones académicas. Cuando se incorporó el asistente, el esquema tenía 44 tablas hasta 014_quotes.sql. La tabla técnica minorista de 015 lleva la versión vigente a 45; el asistente no requiere migraciones propias, cuentas técnicas nuevas, dependencias adicionales ni una clave de proveedor externo.

Se eligió una máquina de estados con opciones cerradas porque las preguntas previstas tienen respuestas concretas en la base. El texto ingresado se interpreta como código, nombre o CUIT; no se ejecuta como una instrucción. No hay modelo generativo, SQL producido por IA, chat libre ni integración con WhatsApp.

### 29.2 Distribución por capas

| Capa | Archivos principales | Responsabilidad |
| --- | --- | --- |
| Presentación | assistant/AssistantPage.tsx | Abrir la conversación, mostrar opciones y resultados, y abrir detalle |
| Buscador | assistant/AssistantSearch.tsx | Desplegar coincidencias, esperar al escribir y manejar selección por teclado |
| Contrato visual | assistant/types.ts y assistant.css | Tipos de respuesta y presentación de listas y resultados |
| HTTP | assistant/assistant.controller.ts | Exponer rutas autenticadas y documentación Swagger |
| Aplicación | assistant/assistant.service.ts | Estados, propietario de sesión, versión y reintentos |
| Validación | assistant/assistant.validation.ts | Aceptar solo acciones, campos y filtros admitidos |
| Datos | assistant/assistant.repository.ts | Lectura consistente y proyección de campos autorizados |

Las rutas de frontend pertenecen a apps/frontend/src; las de backend, a apps/backend/src. AssistantModule importa DatabaseModule, ProductsModule y ClientsModule. ProductsModule exporta su configuración de locales y repositorio; ClientsRepository ya estaba exportado. AppModule incorpora el módulo nuevo y HomePage muestra la opción a los tres roles autorizados.

### 29.3 Operación mediante ventanas

1. Abrir Administración y seleccionar Asistente de consultas.
2. Elegir Productos o Clientes en la ventana principal.
3. En Productos elegir Consultar precios o Consultar stock. En Clientes elegir Información del cliente o Cuenta corriente.
4. Escribir en el buscador y seleccionar una coincidencia, o usar Buscar.
5. Revisar el resultado y su fecha de consulta.
6. Abrir Información ampliada o Ver movimientos para consultar un detalle en otra ventana.
7. Usar Volver, Menú principal, Otra consulta o Salir del asistente.

La ventana usa el componente Modal compartido, basado en dialog y showModal. El fondo queda inerte y el foco regresa al elemento que abrió la ventana cuando corresponde. El detalle puede cerrarse sin cerrar la conversación. Salir del asistente finaliza ese recorrido; no cierra la sesión del sistema. Mientras una acción principal está en curso, sus controles y el cierre se bloquean para evitar confirmaciones simultáneas.

Al cerrar la conversación vuelve a quedar disponible Abrir asistente. El buscador no abre un módulo comercial ni permite editar registros. La interfaz conserva la paleta existente y las etiquetas grandes de las ventanas anteriores.

### 29.4 Listas desplegables dentro del buscador

Al enfocar el campo se despliega una lista limitada a ocho coincidencias. Al escribir se espera 250 milisegundos antes de consultar y se cancela la espera o petición anterior cuando cambia la búsqueda. Las respuestas canceladas no reemplazan una lista más reciente. Este límite reduce consultas y evita cargar un catálogo completo en el navegador.

Productos admite coincidencias parciales por código o nombre. Cada opción muestra nombre, código y estado. Seleccionar una opción envía su código al recorrido existente de precio o stock. Si se usa Buscar directamente, se conserva la búsqueda exacta por código de hasta veinte caracteres; para buscar por nombre se elige el producto de la lista.

Clientes ofrece el selector CUIT o Nombre. Las opciones muestran nombre, CUIT, zona y estado. El CUIT admite números, espacios y guiones; se normaliza sin convertirlo a Number. La lista por CUIT admite coincidencias parciales, mientras que Buscar por CUIT consulta el valor completo. Buscar por nombre abre coincidencias paginadas de cinco registros y exige elegir al cliente, incluso si hay una sola coincidencia. Esto evita confundir nombres repetidos. Los clientes sin CUIT pueden localizarse por nombre.

Las flechas recorren la lista, Enter selecciona la opción marcada y Escape pliega las coincidencias. Sin una opción marcada, Enter conserva el envío del formulario. También se puede elegir con un clic. Cuando hay más registros que el límite, escribir más reduce la lista; el buscador de clientes mantiene Buscar para ver todas las coincidencias paginadas.

### 29.5 Consultas de productos y colores de stock

Consultar precios presenta código, nombre, marca, estado y precios minorista y mayorista. El precio de compra no forma parte de la proyección del asistente. Un precio nulo aparece como Sin precio. Los importes se conservan como cadenas DECIMAL y el formateador price agrega separadores argentinos sin convertirlos a coma flotante.

Consultar stock muestra las existencias registradas de cada local habilitado por ProductsConfig. La consulta no queda limitada al primer local con stock. Una fila ausente se representa con stock y mínimo cero. Disponible usa verde; Bajo mínimo, amarillo; Agotado, rojo. El texto y las cantidades acompañan al color para no depender de él como única señal.

Los productos dados de baja se identifican en la lista y el resultado. El asistente no los reactiva ni genera movimientos. El aviso global de control de stock desactivado continúa reservado a la configuración administrativa; esta ventana presenta las existencias registradas.

### 29.6 Clientes y cuenta corriente con FIFO compartido

Información del cliente muestra nombre, CUIT, dirección, teléfono, correo, zona y estado. No incorpora contraseñas, credenciales o datos de usuarios. La selección se hace por identificador, conservando el CUIT como cadena para evitar pérdida de precisión.

Cuenta corriente utiliza ClientsRepository.get y su cálculo overdueStatus existente. Muestra saldo actual, monto vencido, importe del próximo saldo por vencer, fecha y días restantes. Mantiene FIFO: los pagos cancelan primero la deuda más antigua. No existe un segundo cálculo financiero propio del chatbot ni un saldo almacenado en una tabla nueva.

Ver movimientos abre un detalle de solo lectura, paginado de diez en diez. Presenta fecha, actividad, importe y estado Registrado, Modificado o Anulado. Un importe ausente se muestra con un guion. La proyección no expone el JSON completo de auditoría ni incorpora botones para modificar o anular. Para operar se debe entrar al módulo comercial correspondiente y cumplir sus reglas.

### 29.7 Estados y contexto temporal

AssistantState registra el paso actual, tipo de consulta, código o identificador seleccionado, filtro de clientes, página e identificadores permitidos de esa página. Los pasos son menu, products, clients, await-product, await-client, select-client, result y ended.

```text
Menú -> Productos -> Precios o Stock -> Código -> Resultado
Menú -> Clientes -> Información o Cuenta -> CUIT o Nombre
     -> Selección cuando corresponde -> Resultado
Resultado -> Otra consulta -> Menú
Salir -> Despedida
```

Cada conversación se vincula al tokenHash de la sesión autenticada. Otra sesión no puede continuarla por conocer su UUID. El servidor conserva contexto y último intento en memoria, sin una tabla de historial. El navegador tampoco guarda la conversación en localStorage o sessionStorage. Un reinicio del backend pierde estos contextos y se debe abrir otra conversación.

Se limita a tres conversaciones por sesión y mil en el proceso. Un temporizador limpia las vencidas cada minuto. La vigencia se limita por la política de cinco horas de inactividad y seis horas absolutas de la sesión; la conversación puede vencer aunque el usuario haya seguido trabajando en otra parte del sistema. El cierre intenta eliminar el contexto de inmediato; la expiración limita los contextos cuyo cierre no pudo llegar al servidor.

### 29.8 API y validaciones

Todas las rutas tienen el prefijo /api/asistente/conversaciones. Los tres roles originales pueden usarlas: Administrador del sistema, Administrativo general y Administrativo de ventas. No son rutas públicas.

| Método y sufijo | Entrada principal | Resultado |
| --- | --- | --- |
| POST a la ruta base | requestId UUID v4 | Inicio idempotente y menú |
| POST /:id/acciones | action, version, requestId y campos específicos | Siguiente paso o resultado |
| GET /:id/sugerencias | version, value y searchBy para clientes | Hasta ocho opciones |
| GET /:id/detalle | version y page | Resultado actualizado y movimientos si corresponde |
| DELETE /:id | Identificador de conversación | Intento de cierre del contexto propio |

Los POST y DELETE requieren origen autorizado y X-CSRF-Token, aunque solo modifiquen memoria conversacional. AdministrationNoStoreInterceptor impide cachear las respuestas. AuthGuard verifica la sesión y el rol; el repositorio vuelve a comprobar que el actor esté activo y conserve un rol autorizado dentro de la lectura.

assistantCommand rechaza campos ajenos a cada acción. Los UUID, versiones, páginas, textos e identificadores se validan antes de consultar. El CUIT admite hasta diecinueve dígitos conforme al campo original y se normaliza con BigInt; esta validación no certifica su dígito verificador fiscal. La selección desde el desplegable de clientes vuelve a buscar la coincidencia en el servidor. En la lista paginada solo acepta identificadores de la página habilitada.

### 29.9 Lectura consistente y parámetros SQL

El repositorio toma una conexión del pool activo y trabaja con una transacción REPEATABLE READ, snapshot consistente y READ ONLY. El resultado y sus consultas relacionadas usan esa conexión; al finalizar se confirma la lectura y se libera el recurso. Ante un error se revierte y se libera. No se escriben saldos, stock o auditoría comercial como efecto de consultar. La autenticación puede actualizar la actividad de sesión con sus reglas habituales.

Origen: apps/backend/src/assistant/assistant.repository.ts. Fragmento de inicio de la lectura.

```typescript
await c.query("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ");
await c.query("START TRANSACTION WITH CONSISTENT SNAPSHOT, READ ONLY");
```

Los filtros se envían separados del texto SQL. LOCATE busca una coincidencia literal de texto; no transforma el contenido del buscador en una condición ejecutable. El nombre de la columna se elige entre alternativas internas cerradas, nunca a partir de una columna escrita por el usuario.

Origen: el mismo repositorio. Fragmento de búsqueda exacta de producto.

```typescript
const [rows] = await c.execute<RowDataPacket[]>(
  "SELECT Id FROM Produto WHERE `Código`=? LIMIT 1",
  [code],
);
```

El signo ? representa un parámetro. code viaja como valor y no se concatena al comando. Una cadena con comillas o texto parecido a SQL sigue siendo una búsqueda. El resultado público se proyecta a los campos necesarios, en lugar de devolver todas las columnas del repositorio comercial.

### 29.10 Versiones reintentos y datos actualizados

Cada acción incluye version y un requestId UUID v4. Una acción exitosa avanza la versión. Si una respuesta se pierde, Reintentar consulta conserva el mismo identificador y contenido; el servidor reconoce el último intento y no vuelve a avanzar. Reutilizar ese UUID para otra acción produce conflicto. Una versión antigua también se rechaza. El bloqueo busy evita dos acciones principales simultáneas sobre el mismo contexto.

Los reintentos conservan la transición, no una copia congelada del resultado financiero. Cada presentación vuelve a leer datos actuales. Se informa Consultado con fecha y hora. El detalle se consulta por separado y puede reflejar operaciones posteriores al resultado principal. No se promete que dos ventanas abiertas en momentos distintos representen una única foto compartida.

Origen: apps/backend/src/assistant/assistant.validation.ts. Normalización exacta del CUIT después de validar su forma.

```typescript
const digits = value.replace(/[\s-]/g, "");
if (!/^\d{1,19}$/.test(digits))
  throw new BadRequestException(
    "CUIT: ingresá entre 1 y 19 dígitos, como admite el modelo.",
  );
return BigInt(digits).toString();
```

BigInt conserva enteros que Number no puede representar exactamente. toString devuelve una cadena normalizada, sin guiones ni ceros iniciales. Los importes monetarios siguen siendo cadenas decimales; este uso de BigInt no convierte los precios a enteros.

### 29.11 Seguridad y coordinación con restauración

DatabaseService resuelve el pool de la base activa. El asistente no conserva una conexión permanente a la base anterior ni omite la barrera compartida de mantenimiento. La activación de una restauración invalida las sesiones de la base recuperada; una conversación que siga visible no permite saltar esa autenticación. Después de ingresar nuevamente se abre otra conversación.

La privacidad depende de sesión, permisos y controles del servidor. Ocultar opciones del menú no sustituye esos controles. Los términos, el cliente elegido y el último intento se conservan temporalmente en memoria y deben tratarse como información privada. Las búsquedas no agregan un historial permanente de chat ni eventos nuevos al registro comercial; tampoco se envían a un proveedor de IA.

El contexto reside en un solo proceso. Un despliegue con varios procesos o servidores necesita afinidad de sesión o un almacenamiento compartido con autorización, expiración y control de versiones equivalentes. Ese cambio no está implementado por agregar una réplica del backend.

### 29.12 Evidencia de pruebas y aprobación

El usuario probó el asistente y confirmó el funcionamiento del desplegable antes de autorizar commit, push y actualización del manual. El commit e010091aa7f1fbab80f4aef15efb4280c78c59f9 aprobó GitHub Actions en https://github.com/MatiasYacob/del-sol/actions/runs/52045058825. Se aprobaron dependencias, tipos, compilación, 54 pruebas generales, una de backups/restauración, una de stock opcional y el recorrido Chromium. Son 56 pruebas backend, sin fallos. La suite completa se ejecutó en GitHub; no se repitió localmente.

assistant.rules.test.mjs agrega seis pruebas con dobles de repositorio y conexión. Cubren precisión y normalización de CUIT, acciones inválidas, coincidencias seleccionables, versión sin avance al sugerir, aislamiento entre sesiones, reintentos, códigos inexistentes, paginación, stock de tres locales, errores recuperables y apertura y liberación de lectura READ ONLY. Estas pruebas no equivalen a una integración específica del asistente contra MySQL real.

El recorrido automatizado de Chromium sigue cubriendo los módulos anteriores; no se agregó una prueba dedicada de navegador del asistente en esta entrega. Su validación visual y de operación procede de la prueba del usuario. Quedan por ampliar la integración específica del módulo, accesibilidad automatizada y pruebas con catálogos grandes. La compilación aprobada o una prueba unitaria no certifican esos aspectos.

### 29.13 Diagnóstico y límites operativos

| Situación | Comprobación y acción |
| --- | --- |
| La opción no aparece | Revisar el rol y recargar el frontend |
| No cargan coincidencias | Revisar conexión, mensaje de la lista y API; no confundir falta de resultados con error |
| Nombre de producto sin resultado al usar Buscar | Seleccionar el producto de la lista o ingresar su código exacto |
| Cliente sin CUIT | Cambiar Buscar por a Nombre |
| Las coincidencias cambiaron | Volver a buscar y elegir una opción actual |
| La conversación cambió o terminó | Cerrar la ventana y abrir una nueva conversación |
| Servidor reiniciado | Volver a abrir el asistente; los contextos no son persistentes |
| Saldo distinto entre ventanas | Comparar las fechas de consulta y revisar movimientos recientes |
| Mantenimiento o sesión vencida | Esperar la recuperación o volver a ingresar según el mensaje |

El asistente es de solo lectura y no reemplaza la operación comercial. No incluye chat libre, voz, mensajería, historial persistente ni exportación propia. Despliegue, carga y recuperación de infraestructura requieren verificaciones específicas.

## 30 Cambio de contraseña del propio usuario

### 30.1 Alcance original y conservación del modelo

Los casos de uso de Administrador del sistema y Administrativo de Ventas incluyen Cambiar contraseña, ingresar la actual y modificar las credenciales en la base. Esta función completa ese recorrido para las cuentas autenticadas, incluidos los tres roles originales. Se encuentra en la barra superior, junto a Cerrar sesión, mediante Cambiar mi contraseña.

Se conserva Usuario.Contraseña como hash Argon2id y se reutilizan usuario_seguridad, sesiones y auditoria_eventos. No hay tablas, migraciones, dependencias o credenciales técnicas nuevas. El cambio propio convive con el restablecimiento administrativo y el asistente local de recuperación: el primero requiere conocer la contraseña actual; los otros conservan sus permisos y procedimientos existentes.

### 30.2 Operación mediante ventana

1. Ingresar al sistema y pulsar Cambiar mi contraseña en la barra superior.
2. Completar Contraseña actual, Nueva contraseña y Confirmar nueva contraseña.
3. Revisar la advertencia de cierre de todas las sesiones. Mostrar contraseñas es opcional y solo cambia su visibilidad en el formulario.
4. Pulsar Guardar contraseña y esperar el resultado. Cancelar cierra la ventana sin enviar el cambio.
5. Si el guardado termina correctamente, ingresar nuevamente con la contraseña nueva desde el login.

La ventana usa Modal y dialog nativo, con el fondo inerte, foco en la contraseña actual y retorno al botón de origen cuando se cancela. La confirmación exitosa cierra la ventana, limpia el formulario y muestra Contraseña actualizada en el login. Mientras se guarda, los controles y el cierre permanecen bloqueados para evitar envíos simultáneos.

Una contraseña actual incorrecta mantiene la sesión y la ventana abiertas, con un mensaje para corregirla. El formulario no ofrece seleccionar otro usuario. El nombre visible y el identificador de destino corresponden a la cuenta que inició la sesión.

### 30.3 Archivos y responsabilidades por capa

| Capa | Archivo | Responsabilidad |
| --- | --- | --- |
| Presentación | auth/ChangePasswordForm.tsx | Ventana, campos, validaciones y resultado |
| Sesión visual | auth/AuthApp.tsx | Botón, cierre local y aviso de éxito en login |
| Estilos | auth/password.css | Campos legibles, acciones y adaptación móvil |
| HTTP | auth/auth.controller.ts | Ruta protegida, Swagger y limpieza de cookie |
| Aplicación | auth/change-password.service.ts | Verificación, hash, transacción y auditoría |
| Validación | auth/password.validation.ts | Cuerpo estricto y política de contraseña |
| Datos compartidos | auth/credentials.repository.ts | Bloqueos para login y cambio propio |
| Autenticación | auth/auth.service.ts | Revalidar credenciales antes de emitir sesión |

Los archivos de presentación pertenecen a apps/frontend/src; los del servidor, a apps/backend/src. AuthModule incorpora ChangePasswordService. La auditoría agrega cambiar_password al catálogo de acciones y muestra Cambio de contraseña propia. No se reutiliza la transacción exclusiva de administradores, porque el usuario de ventas también debe poder cambiar su propia contraseña.

### 30.4 Validaciones y tratamiento de los campos

El cuerpo admite solamente currentPassword, password y confirmation. Se rechazan campos adicionales, incluidos id o userId. La contraseña actual debe ser una cadena no vacía de hasta 256 caracteres; no se le exige la longitud mínima nueva porque una cuenta anterior puede conservar otra política. La nueva debe tener entre 12 y 256 caracteres, coincidir con la confirmación y ser distinta de la actual.

No se recortan espacios ni se cambia la capitalización de una contraseña. La validación del servidor reutiliza passwordInput, compartida con el restablecimiento. Los atributos del navegador ayudan a completar los campos, pero no reemplazan las comprobaciones del backend.

Origen: apps/backend/src/auth/password.validation.ts. Fragmento de validación compartida y rechazo de una contraseña sin cambio.

```typescript
const password = passwordInput({
  password: value.password,
  confirmation: value.confirmation,
});
if (password === value.currentPassword)
  throw new BadRequestException(
    "La nueva contraseña debe ser distinta de la actual.",
  );
```

El frontend usa autocomplete current-password y new-password. Los valores permanecen en el formulario durante la operación y no se guardan en localStorage, sessionStorage o la auditoría. Mostrar contraseñas no modifica la forma de guardarlas en la base.

### 30.5 API sesión CSRF y límite de intentos

La ruta es POST /api/auth/password. Requiere sesión válida, origen autorizado y X-CSRF-Token. El servidor obtiene la cuenta de request.auth y no acepta un destinatario indicado en el formulario. El límite específico es de cinco solicitudes por minuto por IP y ruta, con el contador de Throttler en el proceso. No es un bloqueo permanente de la cuenta ni un contador distribuido entre servidores.

| Estado | Significado y respuesta de la interfaz |
| --- | --- |
| 200 | Cambio confirmado, sesiones eliminadas y cookie actual limpiada; volver al login |
| 400 | Datos inválidos, contraseña actual incorrecta, confirmación distinta o nueva igual a la actual; corregir el formulario |
| 401 | Sesión ausente, vencida o revocada, o cuenta modificada durante la operación; volver a ingresar |
| 403 | Origen o token CSRF rechazados |
| 409 | Conflicto de bloqueo o modificación simultánea; volver a intentar |
| 429 | Límite de solicitudes alcanzado; esperar un minuto |
| Error de conexión o servidor | No asumir el resultado; verificar si la sesión terminó y probar el ingreso con la nueva contraseña |

La respuesta usa Cache-Control no-store. La documentación Swagger describe los tres campos como writeOnly y formato password. Esto documenta su propósito, pero no sustituye la sesión, los controles ni HTTPS para el entorno productivo.

### 30.6 Guardado atómico y revocación de sesiones

Primero se consulta la cuenta activa y se verifica la contraseña actual con argon2.verify. Después se calcula un hash Argon2id nuevo. El trabajo costoso se realiza antes de tomar bloqueos en MySQL. No se recupera ni descifra la contraseña anterior almacenada; solo se comprueba el texto ingresado contra el hash.

Dentro de una transacción se bloquea Usuario y después usuario_seguridad. Se verifica que la cuenta siga activa y conserve el hash comprobado. Se bloquea además la sesión actual y se revalidan propietario, token CSRF y vencimientos de cinco horas de inactividad y seis horas absolutas. Si alguna condición cambió, no se guarda una credencial a partir de un contexto antiguo.

Origen: apps/backend/src/auth/change-password.service.ts. Fragmento de las escrituras que preceden a la auditoría y el commit.

```typescript
await connection.execute(
  "UPDATE Usuario SET `Contraseña`=? WHERE Id=?",
  [hash, session.user.id],
);
await connection.execute(
  "DELETE FROM sesiones WHERE usuario_id=?",
  [session.user.id],
);
```

La eliminación incluye la sesión que inició el cambio y las de otros navegadores o equipos de esa misma cuenta. No elimina sesiones de otros usuarios. Después se registra la auditoría y se confirma la transacción. Si una escritura o la auditoría falla antes del commit, se revierten el hash y la eliminación de sesiones. La conexión se libera en ambos casos. La cookie del navegador actual se limpia después del guardado confirmado.

Los demás navegadores detectan la revocación en su próxima consulta autenticada o en la comprobación periódica de sesión. El cambio no promete cancelar solicitudes comerciales que ya estuvieran ejecutándose antes de la revocación.

### 30.7 Login concurrente y respuestas tardías

AuthService.login vuelve a leer las credenciales bajo los mismos bloqueos antes de insertar una sesión. Si el hash o el estado cambiaron después de verificar la contraseña, rechaza ese ingreso. Si el login se confirma primero, el cambio posterior elimina también esa sesión.

Origen: apps/backend/src/auth/auth.service.ts. Revalidación previa a emitir sesión.

```typescript
const current = await lockCredentials(connection, String(user.id));
if (!current?.active || current.hash !== user.password_hash)
  throw new UnauthorizedException("Usuario o contraseña incorrectos.");
```

El controlador comprueba que la sesión emitida siga disponible. AuthApp conserva el aviso de cambio confirmado frente a respuestas tardías de actividad o consulta de sesión.

Una respuesta perdida no confirma si el cambio se guardó; no hay reintento que recupere ese éxito. Si la sesión finaliza, se debe intentar ingresar con la contraseña nueva. Un fallo previo al commit conserva la anterior.

### 30.8 Auditoría sin secretos

El evento utiliza el módulo usuarios, la acción cambiar_password y el identificador de la propia cuenta como registro. Conserva actor y fecha. Antes y Después quedan en null; no se pasan el cuerpo, la contraseña actual, la nueva, la confirmación, el hash o tokens al escritor de auditoría.

El filtro Cambio de contraseña propia permite distinguirlo de Restablecimiento de contraseña, reservado al procedimiento administrativo existente. Los intentos rechazados no generan este evento de operación confirmada. El límite de intentos y la respuesta de validación no sustituyen un historial persistente de accesos, que continúa fuera de esta entrega.

### 30.9 Pruebas y validación del usuario

El usuario probó la ventana y autorizó su publicación. El commit 59f8950 aprobó GitHub Actions: dependencias, tipos, compilación, 57 pruebas generales, una de backups, una de stock y Chromium. Son 59 pruebas backend. La referencia completa está en CONTROL-DOCUMENTAL.md. La suite no se repitió localmente.

change-password.rules.test.mjs comprueba política, confirmación, espacios, destinatario exclusivo y login con hash sustituido. change-password.integration.test.mjs usa cuentas temporales de los tres roles: sesión/CSRF, límite, errores sin efectos, revocación de sesiones propias, conservación de las ajenas, nuevo login y concurrencia. También provoca un fallo de auditoría para comprobar rollback y ausencia de secretos en los eventos.

change-password.flow.mjs cierra el recorrido Chromium: ventana, cancelación, foco, móvil, validaciones, éxito, segundo contexto revocado y nuevo login. Sus capturas de formulario se toman con los campos vacíos.

### 30.10 Diagnóstico y límites

| Situación | Acción |
| --- | --- |
| No aparece el botón | Recargar el frontend y comprobar que haya sesión |
| La contraseña actual no es correcta | Corregirla; no confundir el usuario de la aplicación con MySQL |
| Las nuevas no coinciden o son demasiado cortas | Corregir ambos campos antes de guardar |
| Demasiados intentos | Esperar un minuto y volver a intentar |
| Cuenta o contraseña cambiaron durante el guardado | Volver a ingresar con las credenciales vigentes |
| Error de conexión después de guardar | El cambio puede haberse aplicado; comprobar ingreso con la nueva si la sesión termina |
| No se recuerda la contraseña actual | Solicitar el restablecimiento administrativo o utilizar el procedimiento local autorizado |

No incorpora recuperación por correo, segundo factor, historial, caducidad periódica o comprobación de filtraciones. No cambia credenciales de MySQL. HTTPS, secretos, proxy y evaluación de seguridad productiva siguen pendientes.

## 31 Impresión del arqueo y cierre de caja

### 31.1 Alcance y relación con el modelo

La impresión completa el caso de uso de arqueo diario e impresión de Caja. Reutiliza Caja_Turno, Movimiento_Caja y el resumen Resumen_Cierre existente. No crea tablas, migraciones, numeración adicional, cuentas o dependencias. El número del comprobante es el identificador del turno de caja.

Hay dos documentos: Arqueo de caja para un turno abierto, identificado como PROVISORIO, y Cierre de caja para uno cerrado, identificado como DEFINITIVO. El primero informa la situación al consultar; el segundo conserva los totales guardados al cerrar. Consultar o imprimir no cierra la caja, no registra cobros ni modifica movimientos.

### 31.2 Operación desde las ventanas

1. Entrar a Caja y abrir Ver caja del turno elegido.
2. En una caja abierta pulsar Imprimir arqueo. En una cerrada pulsar Ver / imprimir cierre.
3. Revisar el comprobante en la ventana adicional.
4. Pulsar Imprimir / Guardar PDF y elegir impresora o destino PDF del navegador.
5. Cerrar el comprobante para volver al detalle de caja.

Después de confirmar un cierre aparece Ver comprobante de cierre junto al resumen. Al volver a abrirlo desde el listado se ofrece Ver / imprimir cierre. Las ventanas reutilizan Modal y dialog nativo, con fondo inerte y retorno del foco al botón de origen. Un fallo al cargar el documento deja el detalle abierto y muestra un mensaje para intentar nuevamente.

### 31.3 Datos y significado de los importes

El encabezado contiene logo, título, estado, número de caja, local, usuario responsable y su identificador, apertura, cierre cuando corresponde y fecha de consulta para impresión. El responsable se consulta desde Usuario y Empleado; su nombre no es una copia histórica congelada al cerrar.

| Importe | Interpretación |
| --- | --- |
| Fondo inicial | Dinero informado al abrir el turno |
| Ingresos y egresos por medio | Movimientos registrados en ese turno, incluidos cobros de ventas y pagos de cuenta corriente |
| Neto por medio | Ingresos menos egresos del mismo medio |
| Total de movimientos | Suma de todos los medios; el fondo inicial se muestra por separado |
| Efectivo esperado | Fondo inicial más ingresos en efectivo menos egresos en efectivo |
| Efectivo declarado | Recuento informado al cerrar; no se inventa para el arqueo abierto |
| Diferencia | Declarado menos esperado; se identifica como faltante, sobrante o sin diferencia |

Transferencias, tarjetas, cheques y otros medios tienen su propio desglose y no aumentan el efectivo físico esperado. Los ingresos del turno pueden incluir el pago de una deuda de otra fecha; por eso este documento no equivale al reporte de ventas del día.

La sección de movimientos incluye todas las filas del turno en orden de fecha e identificador. Presenta número, fecha, ingreso o egreso, medio, importe y origen con motivo. El origen identifica un cobro minorista, pago de cuenta corriente o reintegro con su propio número de registro. Incluye observaciones de apertura y cierre, cuando existen.

### 31.4 Arquitectura por capas

| Capa | Archivo principal | Responsabilidad |
| --- | --- | --- |
| Datos y aplicación | sales/cash-documents.service.ts | Leer una foto consistente, aplicar permisos y proyectar el documento completo |
| Cálculo compartido | sales/cash.core.ts | Resumen actual de una caja abierta y representación monetaria con signo |
| HTTP | sales/commerce.controller.ts | GET protegido del comprobante, sin filtros ni paginación |
| Ventana | sales/CashDocument.tsx | Cargar documento, mostrar resumen y movimientos, imprimir y cerrar |
| Presentación | sales/cash-document.css | Tablas, lectura móvil e impresión multipágina |
| Integración | sales/CashPage.tsx | Botones en detalle y después del cierre |

Los archivos del servidor están en apps/backend/src y los de interfaz en apps/frontend/src. SalesModule registra CashDocumentsService. Se reutilizan el formateador price y los estilos de impresión de remitos, con una hoja adicional para caja. La generación del PDF pertenece al navegador; el backend no crea ni archiva un PDF.

### 31.5 API permisos y lectura consistente

GET /api/caja/:id/comprobante devuelve el documento completo. No acepta parámetros de filtros o página: enviar page, pageSize u otro campo produce 400. Las consultas paginadas de GET /api/caja/:id siguen disponibles para la pantalla normal.

Los tres roles operativos pueden consultar sus propias cajas. Administrador del sistema y Administrativo general pueden consultar cajas ajenas. Esa autorización no concede permiso para cerrarlas. AuthGuard verifica la sesión y el rol; la lectura vuelve a comprobar actor activo, rol vigente y propiedad. La respuesta utiliza Cache-Control no-store.

La lectura toma una conexión del pool activo, configura REPEATABLE READ e inicia una transacción con snapshot consistente y READ ONLY. Cabecera, permiso, resumen y filas proceden de esa misma conexión. Al finalizar se confirma la lectura; ante error se revierte y siempre se libera el recurso. No se agregan eventos de auditoría por imprimir; la actividad de sesión conserva sus reglas habituales.

Origen: apps/backend/src/sales/cash-documents.service.ts. Inicio de la lectura.

```typescript
await c.query("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ");
await c.query("START TRANSACTION WITH CONSISTENT SNAPSHOT, READ ONLY");
```

La consulta de movimientos utiliza un parámetro para el turno y no contiene LIMIT u OFFSET. Por eso imprimir desde una pantalla que muestra diez filas incluye también los movimientos de las páginas siguientes.

### 31.6 Arqueo actual y cierre conservado

Para una caja abierta se reutiliza cashSummary sobre los movimientos de la foto de lectura. El comprobante muestra la advertencia de que la caja sigue abierta y puede recibir operaciones. Una consulta posterior puede cambiar sus importes; la fecha de consulta permite distinguir ambas versiones.

Para una caja cerrada se utiliza Resumen_Cierre. No se reemplaza por una suma actual de movimientos. Si falta un resumen válido, se responde con conflicto y se indica revisar los datos antes de imprimir, en lugar de fabricar un cierre. Los valores declarados y la diferencia se leen de los campos guardados en Caja_Turno.

Origen: el mismo servicio. Elección de la fuente del resumen.

```typescript
const summary = cashDocumentSummary(
  closed ? stored : await cashSummary(c, row),
);
```

La proyección omite el identificador técnico de reintento incluido en el JSON de cierre. Las correcciones comerciales posteriores siguen registrándose en una caja abierta, conforme al capítulo 17. El documento imprime el libro de movimientos disponible; no intenta reconstruir modificaciones realizadas por fuera de la API sobre la base.

### 31.7 Precisión y presentación de impresión

Los importes viajan como cadenas decimales. cashDocumentSummary suma ingresos y egresos mediante BigInt en centavos y utiliza signed para representar el neto, incluso si es negativo. Los agregados pueden superar la longitud de un importe individual sin perder precisión por convertirlos a Number. El frontend solo agrega separadores argentinos con price.

```typescript
const income = methods.reduce((n, m) => n + cents(m.income), 0n);
const expense = methods.reduce((n, m) => n + cents(m.expense), 0n);
```

El formato comparte A4 y márgenes de impresión con los comprobantes de venta. Al imprimir se ocultan el menú, el detalle situado detrás, los botones y las herramientas de ventana. Las tablas pueden continuar en páginas siguientes, repiten encabezados y evitan cortar filas. En pantallas pequeñas los movimientos permiten desplazamiento horizontal dentro de su contenedor; la impresión elimina ese desplazamiento y ajusta las columnas al papel.

El navegador permite guardar el resultado como PDF. El nombre del archivo y las opciones de impresora se eligen en su diálogo. Una reimpresión puede tener otra fecha de consulta, aunque los totales cerrados se conserven.

### 31.8 Validación y límites

El usuario probó la función antes de autorizar su publicación. El commit ced47a6a948eaeddb55021e09beda45083bdcadb aprobó GitHub Actions en https://github.com/MatiasYacob/del-sol/actions/runs/52786512659: dependencias, tipos, compilación, 60 pruebas generales, una de backups/restauración, una de stock opcional y Chromium. Son 62 pruebas backend. CONTROL-DOCUMENTAL.md conserva esta evidencia. Las pruebas completas se ejecutan en GitHub Actions después del push; no se repiten localmente por rutina.

cash-documents.test.mjs comprueba agregados de gran magnitud, netos negativos, caja sin movimientos, permisos y resumen cerrado conservado. Comprueba la lectura READ ONLY, ausencia de escrituras y consulta sin paginación. cash-documents.integration.test.mjs usa MySQL temporal, trece movimientos y los tres roles: sesión, acceso propio y ajeno, datos completos, cálculo de arqueo, cierre y repetición sin cambios en caja, movimientos o auditoría.

cash-documents.flow.mjs forma parte del recorrido Chromium antes del cambio de contraseña. Comprueba una pantalla paginada de diez filas y un documento de trece, arqueo provisorio, cierre definitivo, botón posterior al cierre, ventanas, móvil, ocultación del fondo y PDFs de varias páginas. Las filas pertenecen exclusivamente a la prueba y se eliminan al finalizar.

El documento es interno y no fiscal. No incorpora conteo por denominaciones, firmas digitales, envío automático, registro de quién imprimió ni archivo persistente de cada copia. El cierre sigue siendo la operación comercial existente; imprimir no lo confirma otra vez. Antes de producción corresponde validar el resultado con las impresoras y formatos de papel reales de los locales.

## 32 Correcciones y anulaciones de ventas minoristas

### 32.1 Alcance aprobado y relación con el modelo original

El circuito permite corregir errores de carga de una venta minorista ya confirmada o anularla por completo. Se conserva Venta_Minorista como cabecera, Detalle_Venta_Minorista como detalle vigente y Cobro_Minorista como soporte de cobros. No se reutilizan Remito ni movimiento_correccion, que corresponden al circuito mayorista y a movimientos de cuentas de clientes. Tampoco se presenta esta ampliación como una entidad que ya figuraba en el diagrama académico.

El usuario aprobó la estructura de una tabla técnica antes de implementarla y luego probó la función y el ajuste de botones. La fecha, el local, el usuario creador, el identificador y la solicitud de alta de la venta no se modifican. Los importes siguen siendo DECIMAL(22,2); el backend calcula en centavos con BigInt y transmite dinero como texto decimal. Las ventas minoristas continúan totalmente cobradas: cambiar el cliente asociado no genera deuda ni un movimiento de cuenta corriente.

No se permite corregir o anular una venta que ya tenga una Nota_Credito, aunque se pretenda cambiar solo una observación. Esto evita invalidar cantidades devueltas, reintegros o referencias a detalles. Una venta anulada no se reactiva desde esta ventana. La corrección mayorista conserva su circuito anterior y sus reglas.

### 32.2 Tabla técnica y conservación de versiones

La migración 015_retail_corrections.sql crea venta_minorista_correccion. El instalador limpio incorpora la misma definición y produce 45 tablas. La aplicación no ejecuta CREATE al arrancar; la migración de una base existente se realiza una vez desde una conexión administradora, sin dar permisos DDL a la cuenta habitual.

| Campo o restricción | Tipo o relación | Propósito |
| --- | --- | --- |
| id | INT, clave primaria autoincremental | Identificar la operación técnica |
| venta_id | INT, FK a Venta_Minorista.Id | Relacionar cada versión con su venta |
| version | INT positivo | Contar correcciones desde 1; la venta original tiene versión 0 implícita |
| estado | VARCHAR(10), ASCII binario | Admitir únicamente corregida o anulada |
| motivo | VARCHAR(200), no vacío | Explicar la operación confirmada |
| datos_antes y datos_despues | JSON | Conservar las dos representaciones completas |
| solicitud | JSON | Conservar la solicitud normalizada para reintentos |
| efectos | JSON | Referenciar stock, auditorías y movimientos compensatorios de caja |
| editor_id | INT, FK a Usuario.Id | Identificar al usuario que confirmó |
| fecha_ms | BIGINT UNSIGNED | Guardar el instante de la corrección |
| request_id | CHAR(36), ASCII binario | UUID v4 de la operación |
| uq_correccion_venta_version | UNIQUE(venta_id, version) | Evitar dos filas para una misma versión |
| uq_correccion_editor_request | UNIQUE(editor_id, request_id) | Evitar aplicar dos veces una solicitud del mismo editor |

Cada confirmación agrega una fila; las filas técnicas anteriores no se sobrescriben desde el módulo. Una corrección actualiza la cabecera y los detalles vigentes. Los detalles que permanecen conservan su identificador; los productos agregados reciben un detalle nuevo y los retirados se quitan de la relación vigente, conservados en el JSON anterior. El bloqueo de ventas con notas de crédito evita borrar un detalle ya referenciado por una devolución.

Los cobros anteriores no se borran ni se modifican porque respaldan Movimiento_Caja. Cuando cambia su distribución o referencia se agregan los cobros necesarios y datos_despues.payments identifica el conjunto vigente. Por eso no debe calcularse el cobro actual sumando indiscriminadamente todas las filas históricas de Cobro_Minorista. retail-state.ts resuelve la versión y los cobros efectivos; antes de la primera corrección consulta los cobros originales.

### 32.3 Organización por capas

| Archivo o componente | Responsabilidad |
| --- | --- |
| commerce.controller.ts y commerce.api-models.ts | Rutas, sesión, CSRF, roles y contrato Swagger |
| retail-corrections.validation.ts | Entrada estricta, motivo, versión, líneas, cobros, UUID y JSON canónico |
| retail-corrections.service.ts | Vista previa, aplicación transaccional e historial |
| retail-state.ts | Estado y cobros vigentes compartidos con documentos y reportes |
| commerce.service.ts | Planilla minorista, documento consistente y bloqueo de devoluciones sobre ventas anuladas |
| cash.core.ts y stock-policy.ts | Caja propia abierta, diferencias de caja y política de existencias |
| audit.writer.ts | Auditorías de stock y de la edición o anulación |
| reports.sql.ts | Excluir anulaciones y utilizar cantidades e importes vigentes |
| RetailCorrections.tsx | Ventanas de edición, confirmación e historial de cambios |
| RetailHistory.tsx y RemittanceHistory.tsx | Acciones compactas dentro de los listados |
| SalesDocument.tsx | Versión, motivo, estado anulado e impresión/PDF |

La separación mantiene las validaciones de negocio en el servidor. React propone productos, cantidades y medios de pago; no envía precios, totales, fecha ni local para alterar el comprobante. Las mismas reglas de preparación se ejecutan al previsualizar y al guardar.

### 32.4 Operación desde las ventanas

Ingresar con Administrador del sistema o Administrativo general. Ir a Ventas, Historial de remitos y seleccionar Minoristas. Corregir / Anular abre una ventana amplia, conservando el listado y sus filtros como contexto. Allí se puede cambiar cliente, observación, productos, cantidades, bonificaciones y distribución de cobros.

Los productos ya incluidos conservan el precio unitario histórico. Los nuevos utilizan el precio minorista actual del catálogo. Si hay un único cobro, Usar el total propuesto completa su importe; con cobros divididos se ajusta cada parte hasta cubrir exactamente el total. No se considera automáticamente que toda diferencia pertenece al efectivo.

Ingresar un motivo obligatorio y, cuando cambien importes por medio de pago, elegir una caja propia abierta del mismo local. Revisar corrección abre una segunda ventana con Antes, Después, diferencias de total, unidades afectadas y movimientos de caja. La confirmación exige marcar la casilla de revisión. Volver a editar conserva el borrador; preparar otra vista previa vuelve a consultar y validar los datos.

Anular venta se encuentra dentro de la ventana de corrección. Utiliza el motivo y la caja indicados, pero no aplica las modificaciones aún no guardadas de la grilla. La revisión compara la venta vigente con su anulación completa. Al terminar se muestra el resultado, la versión y Ver / Imprimir remito. Historial de cambios abre otra ventana con fecha, editor, motivo, instantáneas y efectos de cada versión.

Las acciones de los historiales minorista y mayorista se distribuyen en dos columnas, con separación, tamaño compacto y texto en negrita. Devolver y Ver cambios evitan repetir números largos dentro del botón; los nombres accesibles conservan su identificación. En dispositivos táctiles se mantiene una altura mínima de 44 píxeles. El contenedor de la tabla admite desplazamiento horizontal en pantallas estrechas.

### 32.5 Contrato HTTP y permisos

| Método y ruta bajo /api | Acceso | Resultado |
| --- | --- | --- |
| GET /ventas-minoristas/:id | Tres roles operativos | Documento vigente, versión, estado y cobros efectivos |
| GET /ventas-minoristas/:id/correcciones | Tres roles operativos | Historial de versiones con sus instantáneas y efectos |
| POST /ventas-minoristas/:id/correcciones/preview | Administrador del sistema y Administrativo general | Validar y mostrar cambios sin persistirlos |
| POST /ventas-minoristas/:id/correcciones | Administrador del sistema y Administrativo general | Confirmar la vista previa en una transacción |

Ambos POST requieren sesión vigente, origen autorizado y X-CSRF-Token. El servicio revalida la cuenta y su rol dentro de la transacción, además del control del endpoint y de los botones visibles. Administrativo de ventas puede consultar e imprimir, pero no corregir ni anular. El historial no constituye un acceso público.

Ejemplo de estructura de una corrección, usando identificadores obtenidos del sistema:

```json
{
  "version": 0,
  "cancel": false,
  "reason": "Cantidad ingresada por error",
  "clientId": null,
  "note": "Observación corregida",
  "tillId": 12,
  "items": [{ "productId": 25, "quantity": 1, "discount": "0.00" }],
  "payments": [{ "amount": "100.25", "method": "efectivo", "reference": "" }],
  "requestId": "UUID v4 generado una sola vez para la operación"
}
```

El UUID del ejemplo es explicativo y debe reemplazarse por un UUID v4 real. El importe también debe coincidir con el total calculado por el servidor. Primero se envía el cuerpo a preview y luego se confirma el mismo cuerpo agregando previewToken recibido. Para anular se envían únicamente version, cancel=true, reason, tillId si corresponde, requestId y previewToken al confirmar. Agregar líneas, cliente u observación a una solicitud de anulación se rechaza, incluso si esos valores están vacíos.

### 32.6 Cálculo de precios y descuentos

El precio histórico se obtiene del detalle vigente, no de un campo editable del formulario. Si el producto no estaba en la venta, se consulta el precio minorista del catálogo y se exige que sea positivo. Un producto nuevo debe estar activo. Cambiar existencias de un producto inactivo requiere reactivarlo.

```ts
const unitPrice = old?.unitPrice ?? product?.price;
const amounts = lineAmounts(unitPrice, next.quantity, next.discount);
total += cents(amounts.total);
discount += cents(amounts.totalDiscount);
```

old representa la línea anterior y next la cantidad y bonificación propuestas. lineAmounts calcula bruto, bonificación redondeada a centavos y neto con BigInt. No se utiliza coma flotante para obtener el total. assertTotal exige que la suma de cobros coincida exactamente; también se controlan la capacidad de DECIMAL(22,2), cantidades positivas, productos duplicados, hasta 50 líneas y hasta diez partes de cobro.

### 32.7 Transacción concurrencia y reintentos

ClientsRepository.transaction utiliza READ COMMITTED y revalida al editor. Luego se bloquea la venta con SELECT ... FOR UPDATE, se revisa un posible reintento, se consulta la versión actual y se comprueba que no existan notas de crédito. Preparar bloquea configuración, caja y productos necesarios, siguiendo para caja y productos el mismo orden de una venta nueva. Los cambios simultáneos o bloqueos incompatibles generan un conflicto; no se completa parcialmente una venta.

```ts
const plan = await this.prepare(c, actor, before, input);
const previewToken = createHash("sha256")
  .update(canonicalRetailJson({ input: { ...input, previewToken: undefined }, plan }))
  .digest("hex");
```

La huella relaciona la solicitud normalizada con lo que se calculó para revisar. Al confirmar se recalcula el plan; si cambió el precio de un producto nuevo, la versión, las existencias relevantes u otro dato del plan, se rechaza esa vista previa y se exige volver a revisarla. La huella no sustituye autenticación, permisos o validaciones del servidor.

JSON canónico ordena las claves de objetos para que la comparación no dependa de cómo MySQL almacena JSON. La solicitud del mismo editor y UUID puede repetirse sin duplicar efectos: si coincide con lo confirmado, devuelve su resultado anterior; si sus datos son diferentes, se rechaza. Una solicitud de versión antigua también se rechaza. El frontend conserva el cuerpo de una confirmación sin respuesta y ofrece Reintentar la misma operación, en vez de inventar otro UUID.

Stock, cabecera, detalles, cobros vigentes, diferencias de caja, fila técnica y auditorías se confirman juntos. Si falla una escritura o auditoría, se revierte la transacción completa. La anulación conserva las filas de venta y sus importes como referencia; no asigna cero a Monto_Total, que mantiene su restricción positiva.

### 32.8 Existencias y control opcional de stock

La diferencia por producto es cantidad anterior menos cantidad nueva. Un resultado positivo repone unidades y uno negativo consume existencias. En una anulación la cantidad nueva efectiva es cero. Se aplica únicamente en el local original, con control global activado y una operación que conservaba seguimiento de stock. Antes de actualizar se comprueban disponibilidad, fila de stock, estado del producto y límites enteros.

```ts
const delta = (old?.quantity ?? 0) - (next?.quantity ?? 0);
const after = Number(stock.Stock) + delta;
```

La actualización usa un valor calculado bajo bloqueo y genera auditoría de ingreso o egreso. efectos.stock conserva el identificador de stock, cantidades anterior y posterior, diferencia y referencia de la auditoría.

Con el control desactivado no se modifican existencias. Si se cambian cantidades en ese modo, la venta queda sin seguimiento para evitar reponer más tarde unidades que no fueron descontadas conforme a su nueva composición. Cambiar solo una nota o un cobro no pierde el seguimiento de las unidades originales. Una venta realizada sin control no inventa movimientos de stock al anularse después de reactivarlo. La advertencia del modo desactivado sigue limitada a Administración.

### 32.9 Caja y conservación de cierres

La compensación se calcula por medio de pago, no solamente por la diferencia del total. Para cada medio se resta el importe anterior al nuevo: un resultado positivo crea un ingreso y uno negativo un egreso. Cambiar efectivo por transferencia puede generar dos movimientos aunque el total de la venta no cambie.

```ts
const delta = sumMethod(payments, method) - sumMethod(before.payments, method);
```

Si existe una diferencia se exige una caja propia abierta del local original. Para un egreso en efectivo se comprueba que el saldo disponible alcance. Cada Movimiento_Caja utiliza una clave de operación por venta, versión y medio, referencia un cobro conservado o nuevo y guarda el motivo. efectos.cash conserva los identificadores de esos movimientos y cobros. Editar solo una observación o referencia sin cambiar los importes por medio no crea una compensación monetaria ni exige caja.

Los ingresos originales no se editan y los cierres no se recalculan. Corregir una venta de una caja ya cerrada afecta una caja abierta actual; Resumen_Cierre anterior permanece igual. El arqueo actual incorpora las compensaciones como movimientos propios, mientras que la venta conserva su fecha original. Registrar la compensación no ejecuta una transferencia, un reembolso de tarjeta ni una conciliación bancaria externos.

### 32.10 Documentos reportes y auditoría

El remito vigente utiliza la cabecera y los detalles actuales y agrega estado, versión y motivo desde la tabla técnica. La consulta pública del documento reúne esas lecturas en un snapshot READ ONLY, para evitar mezclar cabecera de una versión con detalles de otra. Las consultas internas de corrección y devolución participan de su transacción y del bloqueo de la venta.

Una anulación se identifica como ANULADO y su importe impreso como Total de referencia (anulado). En la planilla se conserva la fila y se aclara que no afecta totales. Una corrección conserva el número MIN original y muestra su nueva versión. El PDF se obtiene mediante la impresión del navegador, sin crear un archivo comercial nuevo en el servidor.

Ventas y productos en reportes leen los valores vigentes y excluyen las anulaciones con la misma expresión compartida. Por eso una corrección puede cambiar el resultado de un período anterior: no se ofrece aquí un informe histórico al instante previo a cada corrección. Las devoluciones siguen su fecha propia y no se permiten sobre una venta anulada. La auditoría de ventas_minoristas registra editar o anular, con motivo, versión y efectos; las diferencias de stock tienen además sus auditorías de ingreso o egreso.

### 32.11 Migración y compatibilidad de backups

En Workbench se debe identificar la base realmente activa. Después de una restauración puede ser una base de recuperación distinta de DB_NAME. Antes de aplicar 015 se consulta ese destino y se usa una conexión administradora. Error 1142 indica falta de CREATE; Error 1050 indica que debe inspeccionarse una tabla ya existente, no borrarla para repetir la migración. La cuenta de la aplicación continúa limitada a operaciones de datos.

La versión de respaldo pasa de 014 con 44 tablas a 015 con 45 tablas InnoDB. Las copias nuevas incluyen venta_minorista_correccion y toda su trazabilidad. Las copias anteriores se conservan en disco y catálogo, pero no se admite su restauración sobre esta versión: la comprobación de versión y estructura evita activar una base sin la tabla requerida. No hay conversión automática de copias antiguas. Crear y verificar una copia nueva después de migrar.

Este cambio no concede permisos nuevos a root, no agrega cuentas técnicas ni dependencias. El ajuste del instalador, del conteo de CI y de la compatibilidad del manifiesto acompaña a la nueva tabla; no se debilitan los controles de firma, tamaño, integridad o estructura.

### 32.12 Validación y límites de esta entrega

El commit 19248cbaf7c3cac15b69136147753840c7bc1649 aprobó GitHub Actions en https://github.com/MatiasYacob/del-sol/actions/runs/52874427558: dependencias, tipos, compilación, 63 pruebas generales, una de backups/restauración, una de stock opcional y Chromium. Son 65 pruebas backend sin fallos. El primer recorrido completó las correcciones y detectó que la prueba siguiente debía abrir Administración antes de Backups; se corrigió la navegación y se repitió el flujo completo, sin quitar comprobaciones.

retail-corrections.rules.test.mjs cubre versión, motivo, forma estricta de la anulación, dinero textual, productos repetidos, rechazo de precios enviados y JSON canónico. retail-corrections.integration.test.mjs comprueba permisos HTTP y del servicio, precio histórico y de catálogo, vista previa sin escrituras, reintentos, versión antigua, cierre conservado, diferencias por medio, anulación, reportes, bloqueo por devoluciones, efectivo insuficiente y rollback ante un fallo de auditoría.

stock-mode.integration.mjs amplía la prueba aislada del modo global: corrección sin modificar existencias, anulación tras reactivar el control y conservación del seguimiento al editar solo una observación. retail-corrections.flow.mjs agrega ventanas reales, revisión, respuesta perdida sin duplicación, historial, PDF, anulación y pantalla móvil al recorrido Chromium. Las pruebas completas se ejecutan en GitHub después del push; revisar HTML, PDF e índice del manual es una tarea documental separada y no modifica la base del usuario.

No se implementan reactivación de ventas anuladas, correcciones sobre ventas con devoluciones, alteración de fecha o local originales, precios libres, cambios de movimientos cerrados ni integración fiscal ARCA. Se mantienen pendientes las pruebas de carga, validación de impresoras reales, despliegue productivo y los límites documentados de otros módulos. Una referencia de CI identifica exactamente el código probado y no acredita escenarios que esas pruebas no cubren.
