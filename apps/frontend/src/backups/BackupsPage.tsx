// #==========# VENTANAS DE COPIA, PROGRAMACIÓN Y RECUPERACIÓN EN DOS PASOS #==========#
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { Modal } from "../components/Modal";
import { eventDate, type RequestApi } from "../products/api";
import {
  BACKUP_ORIGINS,
  JOB_KINDS,
  JOB_STATES,
  running,
  sizeLabel,
  type BackupJob,
  type BackupRecord,
  type BackupsOverview,
} from "./api";
import "../administration/administration.css";
import "../products/products.css";
import "./backups.css";

export function BackupsPage({
  request,
  csrfToken,
  onUnauthorized,
}: {
  request: RequestApi;
  csrfToken: string;
  onUnauthorized: () => void;
}) {
  const noteId = useId();
  const [data, setData] = useState<BackupsOverview | null>(null);
  const [page, setPage] = useState(1),
    [reload, setReload] = useState(0);
  const [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  const [dialog, setDialog] = useState<"create" | "settings" | "import" | null>(
    null,
  );
  const [record, setRecord] = useState<BackupRecord | null>(null),
    [prepare, setPrepare] = useState<BackupRecord | null>(null);
  const [jobId, setJobId] = useState<string | null>(null),
    [job, setJob] = useState<BackupJob | null>(null),
    [activation, setActivation] = useState<BackupJob | null>(null);
  const [busy, setBusy] = useState(false),
    [formError, setFormError] = useState(""),
    [jobError, setJobError] = useState("");
  const intent = useRef<{ key: string; id: string } | null>(null);
  const refresh = () => setReload((v) => v + 1);
  useEffect(() => {
    const abort = new AbortController();
    request<BackupsOverview>(`/backups?page=${page}`, { signal: abort.signal })
      .then((v) => {
        if (!abort.signal.aborted) {
          setData(v);
          setError("");
        }
      })
      .catch((e) => {
        if (!abort.signal.aborted) setError(e.message);
      });
    return () => abort.abort();
  }, [request, page, reload]);
  const activeTasks = data?.jobs.some(running);
  useEffect(() => {
    if (!activeTasks || (job?.kind === "activate" && running(job))) return;
    const timer = setInterval(refresh, 4000);
    return () => clearInterval(timer);
  }, [activeTasks, job?.kind, job?.state]);
  useEffect(() => {
    if (!jobId) return;
    const abort = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    const poll = () =>
      request<BackupJob>(`/backups/trabajos/${jobId}`, { signal: abort.signal })
        .then((v) => {
          if (abort.signal.aborted) return;
          setJob(v);
          setJobError("");
          if (running(v)) timer = setTimeout(poll, 1500);
          else {
            if (v.kind === "activate" && v.state !== "success") {
              try {
                sessionStorage.removeItem("del_sol_restore_pending");
              } catch {}
            }
            refresh();
          }
        })
        .catch((e) => {
          if (!abort.signal.aborted) {
            setJobError(e.message);
            timer = setTimeout(poll, 4000);
          }
        });
    void poll();
    return () => {
      abort.abort();
      clearTimeout(timer);
    };
  }, [request, jobId]);
  function open(value: typeof dialog) {
    setDialog(value);
    setFormError("");
    intent.current = null;
  }
  function showJob(value: BackupJob) {
    setJob(value);
    setJobId(value.id);
    setJobError("");
    setNotice(
      "La tarea quedó registrada. Podés seguir su progreso en esta ventana o volver al historial.",
    );
  }
  function requestId(key: string) {
    if (!intent.current || intent.current.key !== key)
      intent.current = { key, id: crypto.randomUUID() };
    return intent.current.id;
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setFormError("");
    const form = event.currentTarget,
      values = new FormData(form);
    try {
      if (dialog === "settings") {
        await request("/backups/configuracion", {
          method: "PATCH",
          body: JSON.stringify({
            enabled: values.get("enabled") === "on",
            hour: values.get("hour"),
            keep: Number(values.get("keep")),
            expectedVersion: data!.settings.version,
          }),
        });
        setDialog(null);
        setNotice("Programación guardada.");
        refresh();
        return;
      }
      if (dialog === "import") {
        const file = values.get("file");
        if (
          !(file instanceof File) ||
          !file.size ||
          file.size > 512 * 1024 * 1024 + 65536
        )
          throw Error("Seleccioná una copia .dsbackup de hasta 512 MB.");
        const response = await fetch("/api/backups/importar", {
          method: "POST",
          credentials: "include",
          headers: {
            "Content-Type": "application/octet-stream",
            "X-CSRF-Token": csrfToken,
          },
          body: file,
        });
        if (response.status === 401) {
          onUnauthorized();
          return;
        }
        const result = await response.json();
        if (!response.ok)
          throw Error(result.message ?? "No se pudo importar el archivo.");
        setDialog(null);
        showJob(result);
        refresh();
        return;
      }
      const note = String(values.get("note") ?? "");
      let path = "/backups",
        body: Record<string, unknown> = {
          note,
          requestId: requestId("backup:" + note),
        };
      if (prepare) {
        path = `/backups/${prepare.id}/preparar`;
        body = { requestId: requestId("prepare:" + prepare.id) };
      }
      if (activation) {
        path = `/backups/recuperaciones/${activation.id}/activar`;
        body = {
          note,
          requestId: requestId("activate:" + activation.id + ":" + note),
          confirmation: values.get("confirmation"),
          password: values.get("password"),
        };
      }
      const result = await request<BackupJob>(path, {
        method: "POST",
        body: JSON.stringify(body),
      });
      if (activation) {
        try {
          sessionStorage.setItem("del_sol_restore_pending", String(Date.now()));
        } catch {}
      }
      form.reset();
      intent.current = null;
      setDialog(null);
      setPrepare(null);
      setActivation(null);
      showJob(result);
      refresh();
    } catch (e) {
      setFormError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function download(item: BackupRecord) {
    setBusy(true);
    setError("");
    try {
      const response = await fetch(`/api/backups/${item.id}/descargar`, {
        credentials: "include",
      });
      if (response.status === 401) {
        onUnauthorized();
        return;
      }
      if (!response.ok) {
        const value = await response.json().catch(() => null);
        throw Error(value?.message ?? "No se pudo descargar la copia.");
      }
      const url = URL.createObjectURL(await response.blob()),
        link = document.createElement("a");
      link.href = url;
      link.download = `del-sol-${item.id}.dsbackup`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setNotice(
        "Copia descargada. Guardala en una ubicación privada, preferentemente en otro dispositivo.",
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const pending = busy || Boolean(activeTasks);
  return (
    <section
      className="administration backups"
      aria-label="Backups y restauración"
    >
      <p>
        Resguardá la base completa y verificá una copia independiente antes de
        activarla.
      </p>
      <div className="admin-actions">
        <button
          className="admin-primary"
          disabled={!data?.readiness.backup || pending}
          onClick={() => open("create")}
        >
          <strong>Crear copia</strong>
        </button>
        <button disabled={pending || !data} onClick={() => open("import")}>
          <strong>Importar copia</strong>
        </button>
        <button disabled={pending || !data} onClick={() => open("settings")}>
          <strong>Programación automática</strong>
        </button>
        <button disabled={busy} onClick={refresh}>
          Actualizar
        </button>
      </div>
      {notice && <p role="status">{notice}</p>}
      {error && <p role="alert">{error}</p>}
      {!data && !error && <p role="status">Consultando copias…</p>}
      {data && (
        <>
          {!data.readiness.backup && (
            <p className="backup-warning">
              Falta configurar la herramienta de MySQL para crear copias.
            </p>
          )}
          {!data.readiness.restore && (
            <p className="backup-warning">
              La restauración requiere configurar la cuenta técnica y el cliente
              de MySQL en el servidor.
            </p>
          )}
          <p>
            Programación:{" "}
            <strong>
              {data.settings.enabled
                ? `diaria a las ${data.settings.hour} (Argentina)`
                : "desactivada"}
            </strong>
            . Se conservan las últimas {data.settings.keep} copias automáticas;
            las manuales y de seguridad se mantienen.
          </p>
          <p>
            Las copias automáticas requieren el backend encendido. Una copia
            omitida se intenta al volver a iniciarlo, una vez en el día.
          </p>
          {data.recovered && (
            <p className="backup-info">
              Se activó una base recuperada el{" "}
              {eventDate(data.recovered.activatedAt)}. La base anterior se
              conserva.
            </p>
          )}
          <h2>Copias disponibles</h2>
          <div className="products-table-wrap">
            <table className="products-table">
              <thead>
                <tr>
                  <th>Fecha</th>
                  <th>Origen</th>
                  <th>Tamaño</th>
                  <th>Verificación</th>
                  <th>Acciones</th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((item) => (
                  <tr key={item.id}>
                    <th scope="row">
                      {eventDate(item.createdAt)}
                      <small>{item.actorName}</small>
                    </th>
                    <td>{BACKUP_ORIGINS[item.origin]}</td>
                    <td>{sizeLabel(item.bytes)}</td>
                    <td>
                      {item.restoredAt
                        ? "Restauración de prueba verificada"
                        : "Integridad comprobada"}
                    </td>
                    <td>
                      <div className="admin-row-actions">
                        <button onClick={() => setRecord(item)}>
                          <strong>Detalle</strong>
                        </button>
                        <button disabled={busy} onClick={() => download(item)}>
                          <strong>Descargar</strong>
                        </button>
                        <button
                          disabled={pending || !data.readiness.restore}
                          onClick={() => {
                            setPrepare(item);
                            setFormError("");
                            intent.current = null;
                          }}
                        >
                          <strong>Preparar restauración</strong>
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!data.total && (
            <p>No hay copias todavía. Creá la primera para comenzar.</p>
          )}
          <div className="admin-pagination">
            <button disabled={page === 1} onClick={() => setPage((p) => p - 1)}>
              Anteriores
            </button>
            <span>
              Página {page} de {Math.max(1, Math.ceil(data.total / 10))}
            </span>
            <button
              disabled={page * 10 >= data.total}
              onClick={() => setPage((p) => p + 1)}
            >
              Más copias
            </button>
          </div>
          <h2>Tareas recientes</h2>
          <ul className="backup-jobs">
            {data.jobs.map((j) => (
              <li key={j.id}>
                <div>
                  <strong>
                    {JOB_KINDS[j.kind]} · {JOB_STATES[j.state]}
                  </strong>
                  <p>
                    {eventDate(j.createdAt)} · {j.stage}
                  </p>
                </div>
                <button onClick={() => showJob(j)}>
                  <strong>Ver progreso</strong>
                </button>
              </li>
            ))}
          </ul>
          {!data.jobs.length && <p>Todavía no se registraron tareas.</p>}
        </>
      )}
      {record && (
        <Modal label="Detalle de la copia" wide onClose={() => setRecord(null)}>
          <h2>Detalle de la copia</h2>
          <dl className="backup-fields">
            <dt>Fecha</dt>
            <dd>{eventDate(record.createdAt)}</dd>
            <dt>Origen</dt>
            <dd>{BACKUP_ORIGINS[record.origin]}</dd>
            <dt>Creada por</dt>
            <dd>{record.actorName}</dd>
            <dt>Tamaño comprimido</dt>
            <dd>{sizeLabel(record.bytes)}</dd>
            <dt>Tablas</dt>
            <dd>{record.tables.length}</dd>
            <dt>Integridad comprobada</dt>
            <dd>{eventDate(record.verifiedAt)}</dd>
            <dt>Restauración de prueba</dt>
            <dd>
              {record.restoredAt
                ? eventDate(record.restoredAt)
                : "Todavía no realizada"}
            </dd>
          </dl>
          <p>
            Contiene usuarios, hashes de contraseñas y datos comerciales. La
            compresión y la firma no cifran el contenido: conservá el archivo en
            un lugar privado. Nunca lo subas al repositorio.
          </p>
          <p>
            Para recuperar en otro equipo también hace falta conservar por
            separado la clave privada de copias del servidor. El archivo
            descargado no incluye esa clave.
          </p>
          <button disabled={busy} onClick={() => download(record)}>
            Descargar copia
          </button>
        </Modal>
      )}
      {jobId && (
        <Modal
          label="Detalle de la tarea"
          wide
          onClose={() => {
            setJobId(null);
            setJob(null);
          }}
        >
          <h2>{job ? JOB_KINDS[job.kind] : "Consultando tarea"}</h2>
          {job && (
            <>
              <p>
                <strong>{JOB_STATES[job.state]}</strong>
              </p>
              <p role="status">{job.stage}</p>
              <p>{job.note}</p>
              <p>
                Iniciada por {job.actorName} · {eventDate(job.createdAt)}
              </p>
              {job.error && <p role="alert">{job.error}</p>}
              {job.safetyId && (
                <p>
                  Se conservó una copia de seguridad de la base que estaba
                  activa.
                </p>
              )}
              {job.kind === "prepare" &&
                job.state === "success" &&
                !job.consumedAt && (
                  <>
                    <p>
                      La base actual todavía no cambió. Activar esta copia
                      vuelve los datos al momento del respaldo y cierra todas
                      las sesiones.
                    </p>
                    <button
                      className="admin-primary"
                      disabled={pending}
                      onClick={() => {
                        setActivation(job);
                        setFormError("");
                        intent.current = null;
                      }}
                    >
                      <strong>Activar restauración</strong>
                    </button>
                  </>
                )}
              {running(job) && (
                <p>
                  Podés cerrar esta ventana. La tarea continúa en segundo plano.
                </p>
              )}
            </>
          )}
          {jobError && <p role="alert">{jobError}</p>}
        </Modal>
      )}
      {(dialog || prepare || activation) && (
        <Modal
          label={
            activation
              ? "Confirmar activación de restauración"
              : prepare
                ? "Preparar restauración"
                : dialog === "create"
                  ? "Crear copia de seguridad"
                  : dialog === "settings"
                    ? "Programación de copias"
                    : "Importar copia"
          }
          wide
          busy={busy}
          onClose={() => {
            setDialog(null);
            setPrepare(null);
            setActivation(null);
          }}
        >
          <h2>
            {activation
              ? "Activar copia recuperada"
              : prepare
                ? "Preparar restauración"
                : dialog === "create"
                  ? "Crear copia de seguridad"
                  : dialog === "settings"
                    ? "Programación automática"
                    : "Importar copia"}
          </h2>
          <form className="admin-form" onSubmit={submit}>
            {dialog === "settings" && data ? (
              <>
                <label>
                  <input
                    type="checkbox"
                    name="enabled"
                    defaultChecked={data.settings.enabled}
                  />{" "}
                  Activar copia diaria
                </label>
                <label>
                  Horario de Argentina
                  <input
                    name="hour"
                    type="time"
                    required
                    defaultValue={data.settings.hour}
                  />
                </label>
                <label>
                  Copias automáticas a conservar
                  <input
                    name="keep"
                    type="number"
                    required
                    min="1"
                    max="90"
                    defaultValue={data.settings.keep}
                  />
                </label>
                <p>
                  Las copias manuales, las de seguridad y las que tienen una
                  recuperación preparada no se eliminan automáticamente.
                </p>
              </>
            ) : dialog === "import" ? (
              <>
                <label>
                  Archivo de copia
                  <input name="file" type="file" accept=".dsbackup" required />
                </label>
                <p>
                  Solo se admiten paquetes firmados con la clave privada de esta
                  instalación, de hasta 512 MB. Importar comprueba el archivo;
                  no cambia la base.
                </p>
              </>
            ) : prepare ? (
              <>
                <p>
                  Se restaurará la copia del{" "}
                  <strong>{eventDate(prepare.createdAt)}</strong> en otra base y
                  se comprobarán estructura, relaciones y acceso del
                  administrador.
                </p>
                <p>Este paso no activa la copia ni reemplaza la base actual.</p>
              </>
            ) : (
              <>
                <label htmlFor={noteId}>Motivo</label>
                <textarea
                  id={noteId}
                  className="backup-note"
                  name="note"
                  required
                  maxLength={250}
                  defaultValue={
                    activation ? "Recuperación de datos" : "Respaldo manual"
                  }
                />
                {activation && (
                  <>
                    <p className="backup-warning">
                      Esta operación vuelve los datos al estado de la copia. Se
                      detienen nuevas operaciones, se espera que terminen las
                      que estén en curso y se crea un respaldo de seguridad
                      antes de cambiar de base.
                    </p>
                    <p>
                      Se cerrarán todas las sesiones. Después ingresarás con las
                      credenciales existentes en esa copia. La base anterior se
                      conserva.
                    </p>
                    <label>
                      Escribí RESTAURAR
                      <input
                        name="confirmation"
                        required
                        autoComplete="off"
                        pattern="RESTAURAR"
                      />
                    </label>
                    <label>
                      Tu contraseña actual
                      <input
                        name="password"
                        type="password"
                        required
                        maxLength={256}
                        autoComplete="current-password"
                      />
                    </label>
                  </>
                )}
              </>
            )}
            {formError && <p role="alert">{formError}</p>}
            <div className="admin-actions">
              <button className="admin-primary" disabled={busy} type="submit">
                <strong>
                  {busy
                    ? "Procesando…"
                    : activation
                      ? "Confirmar y activar restauración"
                      : prepare
                        ? "Preparar copia independiente"
                        : dialog === "settings"
                          ? "Guardar programación"
                          : dialog === "import"
                            ? "Importar y comprobar"
                            : "Crear respaldo"}
                </strong>
              </button>
              <button
                disabled={busy}
                type="button"
                onClick={() => {
                  setDialog(null);
                  setPrepare(null);
                  setActivation(null);
                }}
              >
                Cancelar
              </button>
            </div>
          </form>
        </Modal>
      )}
    </section>
  );
}
