// #==========# COMPRAS Y RECEPCIONES; PERMISOS Y CSRF GLOBALES #==========#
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
  ApiTags,
} from "@nestjs/swagger";
import { Roles } from "../auth/roles.js";
import type { AuthRequest } from "../auth/auth.guard.js";
import { idValue } from "../administration/validation.js";
import { AdministrationNoStoreInterceptor } from "../administration/no-store.interceptor.js";
import { PurchasesRepository } from "./purchases.repository.js";
import {
  PURCHASE_ROLES,
  orderInput,
  receiptInput,
  cancelInput,
  invoiceInput,
  purchaseQuery,
} from "./purchases.validation.js";
import {
  OrderBody,
  ReceiptBody,
  CancelOrderBody,
  LinkInvoiceBody,
} from "./purchases.api-models.js";
@ApiTags("Compras y recepción")
@ApiCookieAuth()
@Roles(...PURCHASE_ROLES)
@UseInterceptors(AdministrationNoStoreInterceptor)
@Controller("compras")
export class PurchasesController {
  constructor(private readonly purchases: PurchasesRepository) {}
  @Get()
  @ApiOperation({ summary: "Órdenes por proveedor, número, fechas y estado" })
  list(@Query() q: Record<string, unknown>) {
    return this.purchases.list(purchaseQuery(q));
  }
  @Get("recepciones")
  @ApiOperation({
    summary: "Historial de recepciones por comprobante, proveedor y fecha",
  })
  receipts(@Query() q: Record<string, unknown>) {
    return this.purchases.receipts(purchaseQuery(q));
  }
  @Get("recepciones/:id")
  @ApiOperation({ summary: "Detalle de recepción y factura asociada" })
  receipt(@Param("id") id: string) {
    return this.purchases.receipt(idValue(id));
  }
  @Post("recepciones/:id/factura")
  @ApiBody({ type: LinkInvoiceBody })
  @ApiHeader({ name: "X-CSRF-Token", required: true })
  @ApiOperation({
    summary: "Vincular una factura existente; no vuelve a cargar deuda",
  })
  link(@Req() r: AuthRequest, @Param("id") id: string, @Body() b: unknown) {
    return this.purchases.link(r.auth.user.id, idValue(id), invoiceInput(b));
  }
  @Get(":id")
  @ApiOperation({
    summary: "Pedido, cantidades recibidas y pendientes y recepciones",
  })
  get(@Param("id") id: string) {
    return this.purchases.get(idValue(id));
  }
  @Post()
  @ApiBody({ type: OrderBody })
  @ApiHeader({ name: "X-CSRF-Token", required: true })
  @ApiOperation({ summary: "Crear orden sin afectar stock ni deuda" })
  create(@Req() r: AuthRequest, @Body() b: unknown) {
    return this.purchases.save(r.auth.user.id, orderInput(b));
  }
  @Patch(":id")
  @ApiBody({ type: OrderBody })
  @ApiHeader({ name: "X-CSRF-Token", required: true })
  @ApiOperation({
    summary: "Editar con versión; solo antes de recibir mercadería",
  })
  edit(@Req() r: AuthRequest, @Param("id") id: string, @Body() b: unknown) {
    return this.purchases.save(
      r.auth.user.id,
      orderInput(b, true),
      idValue(id),
    );
  }
  @Post(":id/anular")
  @ApiBody({ type: CancelOrderBody })
  @ApiHeader({ name: "X-CSRF-Token", required: true })
  @ApiOperation({ summary: "Anular con motivo una orden sin recepciones" })
  cancel(@Req() r: AuthRequest, @Param("id") id: string, @Body() b: unknown) {
    return this.purchases.cancel(r.auth.user.id, idValue(id), cancelInput(b));
  }
  @Post(":id/recepciones")
  @ApiBody({ type: ReceiptBody })
  @ApiHeader({ name: "X-CSRF-Token", required: true })
  @ApiOperation({
    summary:
      "Recibir cantidades pendientes por local; aplica política global de stock",
  })
  receive(@Req() r: AuthRequest, @Param("id") id: string, @Body() b: unknown) {
    return this.purchases.receive(r.auth.user.id, idValue(id), receiptInput(b));
  }
}
