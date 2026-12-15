// #==========# API DE EMPLEADOS RESTRINGIDA AL ADMINISTRADOR #==========#
import {
  Body,
  Controller,
  Get,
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
import { EmployeeBody } from "../administration/api-models.js";
import { EmployeesService } from "./employees.service.js";
import { AdministrationNoStoreInterceptor } from "../administration/no-store.interceptor.js";

@ApiTags("Empleados")
@ApiCookieAuth()
@Roles(ADMIN_ROLE)
@UseInterceptors(AdministrationNoStoreInterceptor)
@Controller("empleados")
export class EmployeesController {
  constructor(private readonly employees: EmployeesService) {}
  @Get()
  @ApiOperation({ summary: "Listar y buscar empleados con paginación" })
  @ApiQuery({ name: "search", required: false })
  @ApiQuery({ name: "page", required: false, type: Number })
  @ApiQuery({ name: "pageSize", required: false, type: Number })
  list(@Query() query: Record<string, unknown>) {
    return this.employees.list(query);
  }

  @Get(":id")
  @ApiOperation({ summary: "Consultar los campos originales de un empleado" })
  get(@Param("id") id: string) {
    return this.employees.get(id);
  }

  @Post()
  @ApiOperation({ summary: "Registrar un empleado sin crear una cuenta" })
  @ApiHeader({ name: "X-CSRF-Token", required: true })
  @ApiBody({ type: EmployeeBody })
  create(@Req() req: AuthRequest, @Body() body: unknown) {
    return this.employees.create(req.auth.user.id, body);
  }

  @Patch(":id")
  @ApiOperation({
    summary:
      "Actualizar datos del empleado; también se reflejan en sus cuentas vinculadas",
  })
  @ApiHeader({ name: "X-CSRF-Token", required: true })
  @ApiBody({ type: EmployeeBody })
  update(
    @Req() req: AuthRequest,
    @Param("id") id: string,
    @Body() body: unknown,
  ) {
    return this.employees.update(req.auth.user.id, id, body);
  }
}
