// #==========# CONFIGURACIÓN PERSISTIDA, VERSIONADA Y AUDITADA #==========#
import {
  BadRequestException,
  ForbiddenException,
  ConflictException,
  Controller,
  Body,
  Get,
  Patch,
  Req,
  Injectable,
  Module,
  UseInterceptors,
} from "@nestjs/common";
import {
  ApiTags,
  ApiCookieAuth,
  ApiOperation,
  ApiHeader,
  ApiBody,
  ApiProperty,
} from "@nestjs/swagger";
import type { RowDataPacket } from "mysql2/promise";
import { ADMIN_ROLE, Roles } from "../auth/roles.js";
import type { AuthRequest } from "../auth/auth.guard.js";
import { DatabaseModule } from "../database/database.module.js";
import { DatabaseService } from "../database/database.service.js";
import { ClientsModule } from "../clients/clients.module.js";
import { ClientsRepository } from "../clients/clients.repository.js";
import { CLIENT_ROLES } from "../clients/clients.validation.js";
import { objectBody } from "../administration/validation.js";
import { writeAudit } from "../audit/audit.writer.js";
import { AdministrationModule } from "../administration/administration.module.js";
import { AdministrationNoStoreInterceptor } from "../administration/no-store.interceptor.js";
class StockModeBody {
  @ApiProperty() enabled!: boolean;
  @ApiProperty({
    description: "Versión leída para evitar sobrescribir otro cambio",
  })
  expectedVersion!: number;
}
@Injectable()
export class StockSettingsService {
  constructor(
    private readonly db: DatabaseService,
    private readonly clients: ClientsRepository,
  ) {}
  async get() {
    const [rows] = await this.db.pool.query<RowDataPacket[]>(
      "SELECT activo,version FROM configuracion_stock WHERE id=1",
    );
    if (!rows.length)
      throw new ConflictException("Falta instalar la configuración de stock.");
    return {
      enabled: Boolean(rows[0].activo),
      version: Number(rows[0].version),
    };
  }
  update(actor: string, body: unknown) {
    const value = objectBody(body, ["enabled", "expectedVersion"]);
    if (
      typeof value.enabled !== "boolean" ||
      !Number.isSafeInteger(value.expectedVersion) ||
      Number(value.expectedVersion) < 0
    )
      throw new BadRequestException(
        "Indicá un estado booleano y una versión válida.",
      );
    return this.clients.transaction(actor, async (connection, role) => {
      if (role !== ADMIN_ROLE) {
        throw new ForbiddenException(
          "Solo el Administrador puede cambiar el control de stock.",
        );
      }
      const [rows] = await connection.execute<RowDataPacket[]>(
        "SELECT activo,version FROM configuracion_stock WHERE id=1 FOR UPDATE",
      );
      if (!rows.length)
        throw new ConflictException(
          "Falta instalar la configuración de stock.",
        );
      const before = {
        enabled: Boolean(rows[0].activo),
        version: Number(rows[0].version),
      };
      if (before.version !== value.expectedVersion)
        throw new ConflictException(
          "La configuración cambió. Actualizá antes de volver a guardar.",
        );
      if (before.enabled === value.enabled) return before;
      const after = { enabled: value.enabled, version: before.version + 1 };
      await connection.execute(
        "UPDATE configuracion_stock SET activo=?,version=? WHERE id=1",
        [after.enabled ? 1 : 0, after.version],
      );
      await writeAudit(
        connection,
        actor,
        "configuracion",
        "editar",
        1,
        before,
        after,
      );
      return after;
    });
  }
}
@ApiTags("Configuración")
@ApiCookieAuth()
@UseInterceptors(AdministrationNoStoreInterceptor)
@Controller("configuracion/stock")
export class StockSettingsController {
  constructor(private readonly settings: StockSettingsService) {}
  @Get()
  @Roles(...CLIENT_ROLES)
  @ApiOperation({ summary: "Consultar si el sistema controla existencias" })
  get() {
    return this.settings.get();
  }
  @Patch()
  @Roles(ADMIN_ROLE)
  @ApiHeader({ name: "X-CSRF-Token", required: true })
  @ApiBody({ type: StockModeBody })
  @ApiOperation({
    summary: "Activar o desactivar globalmente el control de stock",
  })
  update(@Req() req: AuthRequest, @Body() body: unknown) {
    return this.settings.update(req.auth.user.id, body);
  }
}
@Module({
  imports: [DatabaseModule, ClientsModule, AdministrationModule],
  controllers: [StockSettingsController],
  providers: [StockSettingsService],
})
export class SettingsModule {}
