// #==========# TODAS LAS CAPAS USAN EL DESTINO ACTIVADO, SIN ALTERAR EL MODELO #==========#
import {
  Injectable,
  ServiceUnavailableException,
  type NestInterceptor,
  type ExecutionContext,
  type CallHandler,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { finalize } from "rxjs";
import { BackupStore } from "./backup.store.js";

export function backupEnvironment(
  config: ConfigService,
): Record<string, string | undefined> {
  return Object.fromEntries(
    [
      "DB_NAME",
      "DB_HOST",
      "DB_PORT",
      "DB_USER",
      "DB_PASSWORD",
      "DB_SERVER_PUBLIC_KEY_FILE",
      "BACKUP_DIRECTORY",
      "BACKUP_SIGNING_KEY_FILE",
      "BACKUP_DB_USER",
      "BACKUP_DB_PASSWORD",
      "RESTORE_DB_USER",
      "RESTORE_DB_PASSWORD",
      "MYSQLDUMP_PATH",
      "MYSQL_CLIENT_PATH",
    ].map((k) => [k, config.get<string>(k)]),
  );
}
@Injectable()
export class BackupRuntime {
  readonly store: BackupStore;
  constructor(config: ConfigService) {
    this.store = new BackupStore(backupEnvironment(config));
  }
  database() {
    return this.store.active()?.database ?? this.store.base;
  }
  assertAvailable(path: string) {
    try {
      this.store.assertAvailable(path);
    } catch {
      throw new ServiceUnavailableException(
        "El sistema está en mantenimiento por recuperación. Intentá nuevamente al terminar.",
      );
    }
  }
}
@Injectable()
export class BackupMaintenanceInterceptor implements NestInterceptor {
  constructor(private readonly runtime: BackupRuntime) {}
  intercept(context: ExecutionContext, next: CallHandler) {
    let release: () => void;
    try {
      release = this.runtime.store.enter(
        context.switchToHttp().getRequest().path ?? "",
      );
    } catch {
      throw new ServiceUnavailableException(
        "El sistema está en mantenimiento por recuperación. Intentá nuevamente al terminar.",
      );
    }
    try {
      return next.handle().pipe(finalize(release));
    } catch (e) {
      release();
      throw e;
    }
  }
}
