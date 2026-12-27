// #==========# COPIAS Y TAREAS SIN EXPONER RUTAS NI CREDENCIALES #==========#
export type BackupRecord = {
  id: string;
  createdAt: string;
  bytes: number;
  origin: "manual" | "automatic" | "safety";
  actorName: string;
  verifiedAt: string;
  restoredAt?: string;
  schemaVersion: string;
  tables: string[];
  sha256: string;
};
export type BackupJob = {
  id: string;
  kind: "backup" | "prepare" | "activate" | "import";
  state: "queued" | "running" | "success" | "failed" | "interrupted";
  stage: string;
  createdAt: string;
  updatedAt: string;
  actorName: string;
  backupId?: string;
  preparedId?: string;
  safetyId?: string;
  note: string;
  error?: string;
  consumedAt?: string;
};
export type BackupSettings = {
  enabled: boolean;
  hour: string;
  keep: number;
  version: number;
  lastAttemptDay: string | null;
};
export type BackupsOverview = {
  items: BackupRecord[];
  total: number;
  page: number;
  jobs: BackupJob[];
  settings: BackupSettings;
  readiness: { backup: boolean; restore: boolean };
  recovered: { activatedAt: string; jobId: string } | null;
  maintenance: boolean;
};
export const JOB_KINDS = {
  backup: "Crear respaldo",
  prepare: "Preparar restauración",
  activate: "Activar recuperación",
  import: "Importar archivo",
};
export const JOB_STATES = {
  queued: "Pendiente",
  running: "En ejecución",
  success: "Completada",
  failed: "Fallida",
  interrupted: "Interrumpida",
};
export const BACKUP_ORIGINS = {
  manual: "Manual",
  automatic: "Automática",
  safety: "Seguridad previa a restauración",
};
export const running = (job: BackupJob) =>
  ["queued", "running"].includes(job.state);
export const sizeLabel = (bytes: number) =>
  `${(bytes / 1024 / 1024).toLocaleString("es-AR", { maximumFractionDigits: 2 })} MB`;
