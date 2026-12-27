// #==========# API EXCLUSIVA DEL ADMINISTRADOR; SIN ACEPTAR RUTAS O SQL ARBITRARIOS #==========#
import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
  Res,
  UseInterceptors,
  BadRequestException,
} from "@nestjs/common";
import {
  ApiCookieAuth,
  ApiOperation,
  ApiTags,
  ApiConsumes,
  ApiBody,
  ApiHeader,
} from "@nestjs/swagger";
import { Throttle } from "@nestjs/throttler";
import { createReadStream } from "node:fs";
import { pipeline } from "node:stream/promises";
import type { Response } from "express";
import { ADMIN_ROLE, Roles } from "../auth/roles.js";
import type { AuthRequest } from "../auth/auth.guard.js";
import { AdministrationNoStoreInterceptor } from "../administration/no-store.interceptor.js";
import { BackupsService } from "./backups.service.js";
import { idValue } from "../administration/validation.js";

@ApiTags("Backups y restauración")
@ApiCookieAuth()
@Roles(ADMIN_ROLE)
@UseInterceptors(AdministrationNoStoreInterceptor)
@Controller("backups")
export class BackupsController {
  constructor(private readonly backups: BackupsService) {}
  @Get()
  @ApiOperation({
    summary:
      "Catálogo privado, tareas, configuración y disponibilidad de herramientas",
  })
  overview(@Query() q: Record<string, unknown>) {
    if (Object.keys(q).some((k) => k !== "page"))
      throw new BadRequestException("Filtro no admitido.");
    const page = idValue(q.page ?? 1);
    if (page > 1000000) throw new BadRequestException("Página fuera de rango.");
    return this.backups.overview(page);
  }
  @Get("trabajos/:id")
  @ApiOperation({
    summary:
      "Seguir una tarea; disponible durante mantenimiento mientras la sesión siga vigente",
  })
  job(@Param("id") id: string) {
    return this.backups.job(id);
  }
  @Post()
  @ApiHeader({ name: "X-CSRF-Token", required: true })
  @ApiBody({
    schema: {
      type: "object",
      required: ["note", "requestId"],
      properties: {
        note: { type: "string" },
        requestId: { type: "string", format: "uuid" },
      },
    },
  })
  @ApiOperation({ summary: "Crear respaldo consistente en segundo plano" })
  create(@Req() r: AuthRequest, @Body() body: unknown) {
    return this.backups.create(r.auth, body);
  }
  @Patch("configuracion")
  @ApiHeader({ name: "X-CSRF-Token", required: true })
  @ApiOperation({
    summary: "Programar copia diaria y retención con control de versión",
  })
  settings(@Req() r: AuthRequest, @Body() body: unknown) {
    return this.backups.settings(r.auth, body);
  }
  @Post("importar")
  @ApiConsumes("application/octet-stream")
  @ApiBody({ schema: { type: "string", format: "binary" } })
  @ApiHeader({ name: "X-CSRF-Token", required: true })
  @ApiOperation({
    summary: "Importar un paquete firmado de esta instalación; no ejecuta SQL",
  })
  upload(@Req() r: AuthRequest) {
    return this.backups.upload(r.auth, r);
  }
  @Get(":id/descargar")
  @ApiOperation({
    summary:
      "Descargar copia íntegra; contiene datos sensibles y no la clave privada",
  })
  async download(
    @Req() r: AuthRequest,
    @Param("id") id: string,
    @Res() response: Response,
  ) {
    const file = await this.backups.download(r.auth, id);
    response.setHeader("Content-Type", "application/octet-stream");
    response.setHeader(
      "Content-Disposition",
      `attachment; filename="${file.name}"`,
    );
    response.setHeader("Content-Length", file.bytes);
    response.setHeader("Cache-Control", "no-store");
    await pipeline(createReadStream(file.path), response);
  }
  @Post(":id/preparar")
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  @ApiHeader({ name: "X-CSRF-Token", required: true })
  @ApiOperation({
    summary:
      "Restaurar y verificar en una base independiente; no activa ni borra la actual",
  })
  prepare(
    @Req() r: AuthRequest,
    @Param("id") id: string,
    @Body() body: unknown,
  ) {
    return this.backups.prepare(r.auth, id, body);
  }
  @Post("recuperaciones/:id/activar")
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  @ApiHeader({ name: "X-CSRF-Token", required: true })
  @ApiOperation({
    summary:
      "Confirmar con contraseña, drenar operaciones, crear copia de seguridad y activar; invalida sesiones",
  })
  activate(
    @Req() r: AuthRequest,
    @Param("id") id: string,
    @Body() body: unknown,
  ) {
    return this.backups.activate(r.auth, id, body);
  }
}
