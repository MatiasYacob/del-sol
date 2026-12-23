// #==========# API EXCLUSIVA DE ADMINISTRADOR Y ADMINISTRATIVO GENERAL #==========#
import {
  BadRequestException,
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
import { idValue, objectBody } from "../administration/validation.js";
import { AdministrationNoStoreInterceptor } from "../administration/no-store.interceptor.js";
import {
  SUPPLIER_ROLES,
  supplierFinancial,
  supplierInput,
  supplierQuery,
  type SupplierOperation,
} from "./suppliers.validation.js";
import { SuppliersRepository } from "./suppliers.repository.js";
import {
  SupplierBody,
  SupplierStatusBody,
  SupplierInvoiceBody,
  SupplierPaymentBody,
  SupplierCreditBody,
} from "./suppliers.api-models.js";
@ApiTags("Proveedores")
@ApiCookieAuth()
@Roles(...SUPPLIER_ROLES)
@UseInterceptors(AdministrationNoStoreInterceptor)
@Controller("proveedores")
export class SuppliersController {
  constructor(private readonly suppliers: SuppliersRepository) {}
  @Get()
  @ApiOperation({
    summary:
      "Listar proveedores con deuda, saldo a favor y vencido por fecha de factura",
  })
  @ApiQuery({ name: "search", required: false })
  @ApiQuery({ name: "active", required: false, enum: ["true", "false", "all"] })
  @ApiQuery({
    name: "debt",
    required: false,
    enum: ["all", "pending", "clear", "credit", "overdue"],
  })
  @ApiQuery({ name: "page", required: false })
  @ApiQuery({ name: "pageSize", required: false })
  list(@Query() q: Record<string, unknown>) {
    return this.suppliers.list(supplierQuery(q));
  }
  @Get(":id")
  @ApiOperation({
    summary: "Datos originales y estado de cuenta del proveedor",
  })
  get(@Param("id") id: string) {
    return this.suppliers.get(idValue(id));
  }
  @Post()
  @ApiHeader({ name: "X-CSRF-Token", required: true })
  @ApiBody({ type: SupplierBody })
  @ApiOperation({ summary: "Crear proveedor, estado técnico y cuenta en cero" })
  create(@Req() req: AuthRequest, @Body() body: unknown) {
    return this.suppliers.save(req.auth.user.id, supplierInput(body));
  }
  @Patch(":id")
  @ApiHeader({ name: "X-CSRF-Token", required: true })
  @ApiBody({ type: SupplierBody })
  @ApiOperation({
    summary: "Editar contacto sin alterar deuda ni comprobantes",
  })
  edit(
    @Req() req: AuthRequest,
    @Param("id") id: string,
    @Body() body: unknown,
  ) {
    return this.suppliers.save(
      req.auth.user.id,
      supplierInput(body),
      idValue(id),
    );
  }
  @Patch(":id/status")
  @ApiHeader({ name: "X-CSRF-Token", required: true })
  @ApiBody({ type: SupplierStatusBody })
  @ApiOperation({ summary: "Baja lógica solo con saldo cero o reactivación" })
  status(
    @Req() req: AuthRequest,
    @Param("id") id: string,
    @Body() body: unknown,
  ) {
    const q = objectBody(body, ["active"]);
    if (typeof q.active !== "boolean")
      throw new BadRequestException("El estado debe ser verdadero o falso.");
    return this.suppliers.status(req.auth.user.id, idValue(id), q.active);
  }
  @Get(":id/movimientos")
  @ApiOperation({
    summary:
      "Historial paginado de facturas, pagos y notas de crédito recibidas",
  })
  @ApiQuery({
    name: "kind",
    required: false,
    enum: ["all", "invoice", "payment", "credit"],
  })
  @ApiQuery({ name: "search", required: false })
  @ApiQuery({ name: "from", required: false })
  @ApiQuery({ name: "to", required: false })
  @ApiQuery({ name: "page", required: false })
  @ApiQuery({ name: "pageSize", required: false })
  history(@Param("id") id: string, @Query() q: Record<string, unknown>) {
    return this.suppliers.history(idValue(id), supplierQuery(q, true));
  }
  @Get(":id/movimientos/:kind/:movementId/aplicaciones")
  @ApiOperation({
    summary: "Ver qué factura cancela cada importe, sin modificar el historial",
  })
  applications(
    @Param("id") id: string,
    @Param("kind") kind: string,
    @Param("movementId") movement: string,
  ) {
    if (!["invoice", "payment", "credit"].includes(kind))
      throw new BadRequestException("Tipo de comprobante inválido.");
    return this.suppliers.applications(
      idValue(id),
      kind as SupplierOperation,
      idValue(movement),
    );
  }
  @Post(":id/facturas")
  @ApiHeader({ name: "X-CSRF-Token", required: true })
  @ApiBody({ type: SupplierInvoiceBody })
  @ApiOperation({
    summary:
      "Registrar factura recibida y aplicar saldo a favor disponible; no mueve stock",
  })
  invoice(
    @Req() req: AuthRequest,
    @Param("id") id: string,
    @Body() body: unknown,
  ) {
    return this.suppliers.financial(
      req.auth.user.id,
      idValue(id),
      supplierFinancial(body, "invoice"),
    );
  }
  @Post(":id/pagos")
  @ApiHeader({ name: "X-CSRF-Token", required: true })
  @ApiBody({ type: SupplierPaymentBody })
  @ApiOperation({
    summary:
      "Registrar pago efectuado e imputar FIFO; no registra un egreso de caja",
  })
  payment(
    @Req() req: AuthRequest,
    @Param("id") id: string,
    @Body() body: unknown,
  ) {
    return this.suppliers.financial(
      req.auth.user.id,
      idValue(id),
      supplierFinancial(body, "payment"),
    );
  }
  @Post(":id/notas-credito")
  @ApiHeader({ name: "X-CSRF-Token", required: true })
  @ApiBody({ type: SupplierCreditBody })
  @ApiOperation({
    summary:
      "Registrar nota recibida, cancelar facturas y conservar excedente a favor; no mueve stock",
  })
  credit(
    @Req() req: AuthRequest,
    @Param("id") id: string,
    @Body() body: unknown,
  ) {
    return this.suppliers.financial(
      req.auth.user.id,
      idValue(id),
      supplierFinancial(body, "credit"),
    );
  }
}
