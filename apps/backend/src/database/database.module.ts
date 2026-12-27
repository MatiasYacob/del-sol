// #==========# MÓDULO DE ACCESO A MYSQL #==========#
import { Module } from "@nestjs/common";
import { DatabaseService } from "./database.service.js";
import {
  BackupRuntime,
  BackupMaintenanceInterceptor,
} from "../backups/backup.runtime.js";
import { APP_INTERCEPTOR } from "@nestjs/core";

// Los módulos que necesiten datos deben importar este módulo explícitamente.
@Module({
  providers: [
    BackupRuntime,
    DatabaseService,
    { provide: APP_INTERCEPTOR, useClass: BackupMaintenanceInterceptor },
  ],
  exports: [DatabaseService, BackupRuntime],
})
export class DatabaseModule {}
