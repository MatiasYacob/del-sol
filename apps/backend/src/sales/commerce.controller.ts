// #==========# RUTAS PROTEGIDAS DE LA AMPLIACIÓN APROBADA #==========#
import {
  Body,
  Controller,
  Get,
  Param,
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
  ApiTags,
} from "@nestjs/swagger";
import { Roles } from "../auth/roles.js";
import type { AuthRequest } from "../auth/auth.guard.js";
import { CLIENT_ROLES, BALANCE_ROLES } from "../clients/clients.validation.js";
import { RetailCorrectionsService } from "./retail-corrections.service.js";
import { idValue } from "../administration/validation.js";
import { AdministrationNoStoreInterceptor } from "../administration/no-store.interceptor.js";
import { CommerceService } from "./commerce.service.js";
import { CashDocumentsService } from "./cash-documents.service.js";
import {
  RetailBody,
  OpenTillBody,
  CloseTillBody,
  ReturnBody,
  RetailCorrectionBody,
} from "./commerce.api-models.js";

@ApiTags("Ventas minoristas")
@ApiCookieAuth()
@Roles(...CLIENT_ROLES)
@UseInterceptors(AdministrationNoStoreInterceptor)
@Controller("ventas-minoristas")
export class RetailController {
  constructor(
    private readonly commerce: CommerceService,
    private readonly corrections: RetailCorrectionsService,
  ) {}
  @Get(":id/correcciones")
  @ApiOperation({
    summary: "Historial de versiones y efectos de una venta minorista",
  })
  history(@Param("id") id: string) {
    return this.corrections.history(idValue(id));
  }
  @Post(":id/correcciones/preview")
  @ApiBody({ type: RetailCorrectionBody })
  @Roles(...BALANCE_ROLES)
  @ApiHeader({ name: "X-CSRF-Token", required: true })
  @ApiOperation({
    summary:
      "Validar y previsualizar una corrección o anulación sin modificar datos",
  })
  preview(
    @Req() req: AuthRequest,
    @Param("id") id: string,
    @Body() body: unknown,
  ) {
    return this.corrections.preview(req.auth.user.id, idValue(id), body);
  }
  @Post(":id/correcciones")
  @ApiBody({ type: RetailCorrectionBody })
  @Roles(...BALANCE_ROLES)
  @ApiHeader({ name: "X-CSRF-Token", required: true })
  @ApiOperation({
    summary:
      "Aplicar la vista previa, versionar y compensar stock y caja de forma atómica",
  })
  correct(
    @Req() req: AuthRequest,
    @Param("id") id: string,
    @Body() body: unknown,
  ) {
    return this.corrections.save(req.auth.user.id, idValue(id), body);
  }
  @Get()
  @ApiOperation({
    summary: "Planilla diaria: filtrar por fecha, local, usuario y cliente",
  })
  list(@Query() q: Record<string, unknown>) {
    return this.commerce.retailList(q);
  }
  @Get("opciones")
  @ApiOperation({ summary: "Locales y usuarios para filtrar ventas y caja" })
  options() {
    return this.commerce.options();
  }
  @Get(":id")
  @ApiOperation({
    summary: "Remito digital minorista: consulta, impresión y devolución",
  })
  get(@Param("id") id: string) {
    return this.commerce.document("retail", idValue(id));
  }
  @Post()
  @ApiHeader({ name: "X-CSRF-Token", required: true })
  @ApiBody({ type: RetailBody })
  @ApiOperation({
    summary:
      "Venta minorista con stock, descuento y cobros divididos en una caja abierta",
  })
  create(@Req() req: AuthRequest, @Body() body: unknown) {
    return this.commerce.createRetail(req.auth.user.id, body);
  }
}
@ApiTags("Caja y cierres")
@ApiCookieAuth()
@Roles(...CLIENT_ROLES)
@UseInterceptors(AdministrationNoStoreInterceptor)
@Controller("caja")
export class CashController {
  constructor(
    private readonly commerce: CommerceService,
    private readonly documents: CashDocumentsService,
  ) {}
  @Get()
  @ApiOperation({
    summary:
      "Cajas por fecha, local, usuario y estado; administración puede consultar las demás",
  })
  list(@Req() req: AuthRequest, @Query() q: Record<string, unknown>) {
    return this.commerce.tills(req.auth.user.id, req.auth.user.roles, q);
  }
  @Get("propias")
  @ApiOperation({
    summary: "Cajas propias disponibles para cobros y reintegros",
  })
  own(@Req() req: AuthRequest, @Query() q: Record<string, unknown>) {
    return this.commerce.tills(req.auth.user.id, [], q);
  }
  @Get(":id/comprobante")
  @ApiOperation({
    summary:
      "Arqueo provisorio o cierre conservado con todos los movimientos; solo lectura",
  })
  document(
    @Req() req: AuthRequest,
    @Param("id") id: string,
    @Query() q: Record<string, unknown>,
  ) {
    return this.documents.document(req.auth.user.id, id, q);
  }
  @Get(":id")
  @ApiOperation({
    summary:
      "Resumen por medio de pago y movimientos paginados; cierre histórico inmutable",
  })
  get(
    @Req() req: AuthRequest,
    @Param("id") id: string,
    @Query() q: Record<string, unknown>,
  ) {
    return this.commerce.till(req.auth.user.id, req.auth.user.roles, id, q);
  }
  @Post()
  @ApiHeader({ name: "X-CSRF-Token", required: true })
  @ApiBody({ type: OpenTillBody })
  @ApiOperation({
    summary: "Abrir una caja propia por local con fondo inicial",
  })
  open(@Req() req: AuthRequest, @Body() body: unknown) {
    return this.commerce.openTill(req.auth.user.id, body);
  }
  @Post(":id/cerrar")
  @ApiHeader({ name: "X-CSRF-Token", required: true })
  @ApiBody({ type: CloseTillBody })
  @ApiOperation({
    summary:
      "Cerrar caja propia con efectivo declarado, diferencia y totales conservados",
  })
  close(
    @Req() req: AuthRequest,
    @Param("id") id: string,
    @Body() body: unknown,
  ) {
    return this.commerce.closeTill(req.auth.user.id, id, body);
  }
}
@ApiTags("Notas de crédito informativas")
@ApiCookieAuth()
@Roles(...CLIENT_ROLES)
@UseInterceptors(AdministrationNoStoreInterceptor)
@Controller("notas-credito")
export class ReturnsController {
  constructor(private readonly commerce: CommerceService) {}
  @Get()
  @ApiOperation({
    summary: "Devoluciones parciales o totales por fecha, local y usuario",
  })
  list(@Query() q: Record<string, unknown>) {
    return this.commerce.notes(q);
  }
  @Get(":id")
  @ApiOperation({
    summary: "Detalle y reintegros de una nota sin valor fiscal",
  })
  get(@Param("id") id: string) {
    return this.commerce.note(id);
  }
  @Post()
  @ApiHeader({ name: "X-CSRF-Token", required: true })
  @ApiBody({ type: ReturnBody })
  @ApiOperation({
    summary:
      "Devolución vinculada a la venta original, con stock y deuda o reintegro exactos",
  })
  create(@Req() req: AuthRequest, @Body() body: unknown) {
    return this.commerce.createReturn(req.auth.user.id, body);
  }
}
