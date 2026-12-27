import { mysqlSecurity } from "../../scripts/mysql-security.mjs";
// #==========# IMPORTACIONES #==========#
import { Injectable } from "@nestjs/common";
import type { OnApplicationShutdown } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { createPool } from "mysql2/promise";
import type { Pool, RowDataPacket } from "mysql2/promise";
import { BackupRuntime } from "../backups/backup.runtime.js";

// #==========# CONEXIONES COMPARTIDAS #==========#
@Injectable()
export class DatabaseService implements OnApplicationShutdown {
  private currentPool: Pool;
  private currentDatabase: string;

  constructor(
    private readonly config: ConfigService,
    private readonly runtime: BackupRuntime,
  ) {
    this.currentDatabase = runtime.database();
    this.currentPool = this.create(this.currentDatabase);
  }
  get pool(): Pool {
    const target = this.runtime.database();
    if (target !== this.currentDatabase) {
      const previous = this.currentPool;
      this.currentPool = this.create(target);
      this.currentDatabase = target;
      void previous.end().catch(() => {});
    }
    return this.currentPool;
  }
  get databaseName() {
    return this.runtime.database();
  }
  private create(database: string): Pool {
    const config = this.config;
    const port = Number(config.get<string>("DB_PORT", "3306"));

    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      throw new Error("DB_PORT debe ser un puerto válido.");
    }

    // El pool abre conexiones cuando hacen falta. No crea ni sincroniza tablas.
    return createPool({
      ...mysqlSecurity(config.get<string>("DB_SERVER_PUBLIC_KEY_FILE")),
      host: config.getOrThrow<string>("DB_HOST"),
      port,
      database,
      user: config.getOrThrow<string>("DB_USER"),
      password: config.getOrThrow<string>("DB_PASSWORD"),
      charset: "utf8mb4",
      timezone: "Z",
      connectionLimit: 5,
      connectTimeout: 5000,
      waitForConnections: true,
      queueLimit: 20,
      multipleStatements: false,
    });
  }

  // #==========# COMPROBACIÓN DE DISPONIBILIDAD #==========#
  // Verifica la conexión sin exponer credenciales ni información del servidor.
  async checkConnection(): Promise<void> {
    await this.pool.query<RowDataPacket[]>({ sql: "SELECT 1", timeout: 5000 });
  }

  // #==========# CIERRE DEL POOL #==========#
  async onApplicationShutdown(): Promise<void> {
    await this.currentPool.end();
  }
}
