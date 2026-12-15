// #==========# SOLO ADMINISTRADOR; SIN EDICIÓN NI BORRADO #==========#
import { Controller, Get, Param, Query, UseInterceptors } from "@nestjs/common";
import {
  ApiCookieAuth,
  ApiOperation,
  ApiQuery,
  ApiTags,
} from "@nestjs/swagger";
import { ADMIN_ROLE, Roles } from "../auth/roles.js";
import { AdministrationNoStoreInterceptor } from "../administration/no-store.interceptor.js";
import { AuditService } from "./audit.service.js";
import { AUDIT_ACTIONS, AUDIT_MODULES } from "./audit.writer.js";

@ApiTags("Auditoría")
@ApiCookieAuth()
@Roles(ADMIN_ROLE)
@UseInterceptors(AdministrationNoStoreInterceptor)
@Controller("auditoria")
export class AuditController {
  constructor(private readonly audit: AuditService) {}

  @Get()
  @ApiOperation({
    summary:
      "Consultar actividad confirmada; fechas inclusivas en Argentina (UTC-03:00)",
  })
  @ApiQuery({
    name: "from",
    required: false,
    description: "AAAA-MM-DD, desde inclusive",
  })
  @ApiQuery({
    name: "to",
    required: false,
    description: "AAAA-MM-DD, hasta inclusive",
  })
  @ApiQuery({ name: "search", required: false })
  @ApiQuery({
    name: "user",
    required: false,
    description: "Parte del nombre del usuario que realizó la acción",
  })
  @ApiQuery({ name: "actorId", required: false, type: Number })
  @ApiQuery({
    name: "module",
    required: false,
    enum: [...AUDIT_MODULES],
  })
  @ApiQuery({
    name: "action",
    required: false,
    enum: [...AUDIT_ACTIONS],
  })
  @ApiQuery({ name: "page", required: false, type: Number })
  @ApiQuery({ name: "pageSize", required: false, type: Number })
  list(@Query() query: Record<string, unknown>) {
    return this.audit.list(query);
  }

  @Get(":id")
  @ApiOperation({
    summary: "Ver detalle anterior y posterior, sin credenciales",
  })
  get(@Param("id") id: string) {
    return this.audit.get(id);
  }
}
