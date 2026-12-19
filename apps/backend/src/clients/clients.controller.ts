// #==========# CLIENTES, ZONAS Y CUENTAS CON ACCESO POR ROL #==========#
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
import { Roles } from "../auth/roles.js";
import type { AuthRequest } from "../auth/auth.guard.js";
import { AdministrationNoStoreInterceptor } from "../administration/no-store.interceptor.js";
import { MovementCorrectionsService } from "./movement-corrections.service.js";
import { ClientsService } from "./clients.service.js";
import { BALANCE_ROLES, CLIENT_ROLES } from "./clients.validation.js";
import {
  ClientBody,
  ClientStatusBody,
  OpeningBody,
  PaymentBody,
  SubzoneBody,
  ZoneBody,
} from "./clients.api-models.js";

@ApiTags("Clientes")
@ApiCookieAuth()
@Roles(...CLIENT_ROLES)
@UseInterceptors(AdministrationNoStoreInterceptor)
@Controller("clientes")
export class ClientsController {
  constructor(
    private readonly clients: ClientsService,
    private readonly corrections: MovementCorrectionsService,
  ) {}
  @Get()
  @ApiOperation({
    summary:
      "Clientes y deuda actual; CUIT y saldo se devuelven como texto exacto",
  })
  @ApiQuery({ name: "search", required: false })
  @ApiQuery({ name: "zone", required: false })
  @ApiQuery({ name: "zoneId", required: false })
  @ApiQuery({ name: "active", required: false, enum: ["true", "false", "all"] })
  @ApiQuery({
    name: "debt",
    required: false,
    enum: ["all", "pending", "clear", "overdue"],
  })
  @ApiQuery({ name: "page", required: false })
  @ApiQuery({ name: "pageSize", required: false })
  list(@Query() q: Record<string, unknown>) {
    return this.clients.list(q);
  }
  @Get(":id")
  @ApiOperation({ summary: "Ficha original del cliente y cuenta asociada" })
  get(@Param("id") id: string) {
    return this.clients.get(id);
  }
  @Post()
  @ApiOperation({
    summary:
      "Crear cliente activo y cuenta corriente en cero en una transacción",
  })
  @ApiHeader({ name: "X-CSRF-Token", required: true })
  @ApiBody({ type: ClientBody })
  create(@Req() req: AuthRequest, @Body() body: unknown) {
    return this.clients.save(req.auth.user.id, body);
  }
  @Patch(":id")
  @ApiOperation({ summary: "Editar datos; no modifica la deuda" })
  @ApiHeader({ name: "X-CSRF-Token", required: true })
  @ApiBody({ type: ClientBody })
  edit(
    @Req() req: AuthRequest,
    @Param("id") id: string,
    @Body() body: unknown,
  ) {
    return this.clients.save(req.auth.user.id, body, id);
  }
  @Patch(":id/status")
  @ApiOperation({
    summary: "Baja lógica solo con deuda cero; permite reactivar",
  })
  @ApiHeader({ name: "X-CSRF-Token", required: true })
  @ApiBody({ type: ClientStatusBody })
  status(
    @Req() req: AuthRequest,
    @Param("id") id: string,
    @Body() body: unknown,
  ) {
    return this.clients.status(req.auth.user.id, id, body);
  }
  @Get(":id/cuenta")
  @ApiOperation({ summary: "Saldo adeudado y disponibilidad de carga inicial" })
  account(@Param("id") id: string) {
    return this.clients.account(id);
  }
  @Post(":id/saldo-inicial")
  @Roles(...BALANCE_ROLES)
  @ApiOperation({
    summary: "Saldo inicial único; solo administrador o administrativo general",
  })
  @ApiHeader({ name: "X-CSRF-Token", required: true })
  @ApiBody({ type: OpeningBody })
  opening(
    @Req() req: AuthRequest,
    @Param("id") id: string,
    @Body() body: unknown,
  ) {
    return this.clients.financial(req.auth.user.id, id, body);
  }
  @Post(":id/pagos")
  @ApiOperation({
    summary:
      "Pago positivo hasta el saldo adeudado; reintento idempotente por actor/UUID",
  })
  @ApiHeader({ name: "X-CSRF-Token", required: true })
  @ApiBody({ type: PaymentBody })
  payment(
    @Req() req: AuthRequest,
    @Param("id") id: string,
    @Body() body: unknown,
  ) {
    return this.clients.financial(req.auth.user.id, id, body, true);
  }
  @Post(":id/movimientos/:eventId/correcciones")
  @Roles(...BALANCE_ROLES)
  @ApiOperation({
    summary:
      "Modificar o anular un movimiento conservando el historial y recalculando saldo y stock",
  })
  @ApiHeader({ name: "X-CSRF-Token", required: true })
  @ApiBody({
    schema: {
      type: "object",
      required: ["mode", "reason", "expectedVersion", "requestId"],
      properties: {
        mode: { type: "string", enum: ["modify", "cancel"] },
        reason: { type: "string", maxLength: 200 },
        expectedVersion: { type: "integer", minimum: 0 },
        requestId: { type: "string", format: "uuid" },
        amount: { type: "string" },
        method: { type: "string" },
        reference: { type: "string" },
        note: { type: "string" },
        items: {
          type: "array",
          items: {
            type: "object",
            properties: {
              productId: { type: "integer" },
              quantity: { type: "integer", minimum: 1 },
            },
          },
        },
      },
    },
  })
  correct(
    @Req() req: AuthRequest,
    @Param("id") id: string,
    @Param("eventId") eventId: string,
    @Body() body: unknown,
  ) {
    return this.corrections.correct(req.auth.user.id, id, eventId, body);
  }
  @Get(":id/movimientos")
  @ApiOperation({
    summary:
      "Historial financiero de este cliente; fechas inclusivas de Argentina",
  })
  @ApiQuery({ name: "search", required: false })
  @ApiQuery({ name: "from", required: false })
  @ApiQuery({ name: "to", required: false })
  @ApiQuery({
    name: "action",
    required: false,
    enum: ["saldo_inicial", "pagar", "crear", "editar", "anular", "devolucion"],
  })
  @ApiQuery({ name: "page", required: false })
  @ApiQuery({ name: "pageSize", required: false })
  movements(@Param("id") id: string, @Query() q: Record<string, unknown>) {
    return this.clients.movements(id, q);
  }
}

@ApiTags("Zonas")
@ApiCookieAuth()
@Roles(...CLIENT_ROLES)
@UseInterceptors(AdministrationNoStoreInterceptor)
@Controller("zonas")
export class ZonesController {
  constructor(private readonly clients: ClientsService) {}
  @Get()
  @ApiOperation({ summary: "Buscar zonas con paginación" })
  @ApiQuery({ name: "search", required: false })
  @ApiQuery({ name: "page", required: false })
  @ApiQuery({ name: "pageSize", required: false })
  list(@Query() q: Record<string, unknown>) {
    return this.clients.zones(q);
  }
  @Post()
  @ApiHeader({ name: "X-CSRF-Token", required: true })
  @ApiBody({ type: ZoneBody })
  @ApiOperation({ summary: "Crear zona original" })
  create(@Req() req: AuthRequest, @Body() body: unknown) {
    return this.clients.saveZone(req.auth.user.id, body);
  }
  @Patch(":id")
  @ApiHeader({ name: "X-CSRF-Token", required: true })
  @ApiBody({ type: ZoneBody })
  @ApiOperation({ summary: "Editar descripción de zona" })
  edit(
    @Req() req: AuthRequest,
    @Param("id") id: string,
    @Body() body: unknown,
  ) {
    return this.clients.saveZone(req.auth.user.id, body, id);
  }
}

@ApiTags("Subzonas")
@ApiCookieAuth()
@Roles(...CLIENT_ROLES)
@UseInterceptors(AdministrationNoStoreInterceptor)
@Controller("subzonas")
export class SubzonesController {
  constructor(private readonly clients: ClientsService) {}
  @Get()
  @ApiOperation({
    summary: "Subzonas de una zona; no asignadas directamente al cliente",
  })
  @ApiQuery({ name: "zoneId", required: false })
  @ApiQuery({ name: "search", required: false })
  @ApiQuery({ name: "page", required: false })
  @ApiQuery({ name: "pageSize", required: false })
  list(@Query() q: Record<string, unknown>) {
    return this.clients.zones(q, true);
  }
  @Post()
  @ApiHeader({ name: "X-CSRF-Token", required: true })
  @ApiBody({ type: SubzoneBody })
  @ApiOperation({ summary: "Crear subzona relacionada con Zona" })
  create(@Req() req: AuthRequest, @Body() body: unknown) {
    return this.clients.saveZone(req.auth.user.id, body, undefined, true);
  }
  @Patch(":id")
  @ApiHeader({ name: "X-CSRF-Token", required: true })
  @ApiBody({ type: SubzoneBody })
  @ApiOperation({ summary: "Editar subzona y su zona" })
  edit(
    @Req() req: AuthRequest,
    @Param("id") id: string,
    @Body() body: unknown,
  ) {
    return this.clients.saveZone(req.auth.user.id, body, id, true);
  }
}
