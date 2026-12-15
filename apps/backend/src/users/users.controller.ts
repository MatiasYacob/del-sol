// #==========# API DE USUARIOS RESTRINGIDA AL ADMINISTRADOR #==========#
import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseInterceptors,
} from "@nestjs/common";
import {
  ApiBody,
  ApiCookieAuth,
  ApiHeader,
  ApiOperation,
  ApiQuery,
  ApiTags,
} from "@nestjs/swagger";
import { ADMIN_ROLE, Roles } from "../auth/roles.js";
import type { AuthRequest } from "../auth/auth.guard.js";
import {
  CreateUserBody,
  EditUserBody,
  PasswordBody,
  StatusBody,
} from "../administration/api-models.js";
import { UsersService } from "./users.service.js";
import { AdministrationNoStoreInterceptor } from "../administration/no-store.interceptor.js";

@ApiTags("Usuarios")
@ApiCookieAuth()
@Roles(ADMIN_ROLE)
@UseInterceptors(AdministrationNoStoreInterceptor)
@Controller("usuarios")
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get()
  @ApiOperation({ summary: "Listar usuarios sin contraseñas ni hashes" })
  @ApiQuery({ name: "search", required: false })
  @ApiQuery({ name: "page", required: false, type: Number })
  @ApiQuery({ name: "pageSize", required: false, type: Number })
  @ApiQuery({ name: "active", required: false, enum: ["all", "true", "false"] })
  list(@Query() query: Record<string, unknown>) {
    return this.users.list(query);
  }

  @Get(":id")
  @ApiOperation({ summary: "Consultar usuario y empleado vinculado" })
  get(@Param("id") id: string) {
    return this.users.get(id);
  }

  @Post()
  @ApiOperation({
    summary: "Crear cuenta con empleado nuevo o existente y un único rol",
  })
  @ApiHeader({ name: "X-CSRF-Token", required: true })
  @ApiBody({ type: CreateUserBody })
  create(@Req() req: AuthRequest, @Body() body: unknown) {
    return this.users.create(req.auth.user.id, body);
  }

  @Patch(":id")
  @ApiOperation({
    summary: "Editar cuenta; revoca sesiones si cambian sus datos de acceso",
  })
  @ApiHeader({ name: "X-CSRF-Token", required: true })
  @ApiBody({ type: EditUserBody })
  update(
    @Req() req: AuthRequest,
    @Param("id") id: string,
    @Body() body: unknown,
  ) {
    return this.users.update(req.auth.user.id, id, body);
  }

  @Patch(":id/status")
  @ApiOperation({
    summary: "Activar o desactivar; protege al último administrador activo",
  })
  @ApiHeader({ name: "X-CSRF-Token", required: true })
  @ApiBody({ type: StatusBody })
  status(
    @Req() req: AuthRequest,
    @Param("id") id: string,
    @Body() body: unknown,
  ) {
    return this.users.status(req.auth.user.id, id, body);
  }

  @Post(":id/password")
  @HttpCode(204)
  @ApiOperation({
    summary: "Restablecer contraseña e invalidar las sesiones de esa cuenta",
  })
  @ApiHeader({ name: "X-CSRF-Token", required: true })
  @ApiBody({ type: PasswordBody })
  async password(
    @Req() req: AuthRequest,
    @Param("id") id: string,
    @Body() body: unknown,
  ) {
    await this.users.resetPassword(req.auth.user.id, id, body);
  }
}

@ApiTags("Roles")
@ApiCookieAuth()
@Roles(ADMIN_ROLE)
@UseInterceptors(AdministrationNoStoreInterceptor)
@Controller("roles")
export class RolesController {
  constructor(private readonly users: UsersService) {}
  @Get()
  @ApiOperation({
    summary: "Consultar los roles originales; no permite crear roles nuevos",
  })
  list() {
    return this.users.roles();
  }
}
