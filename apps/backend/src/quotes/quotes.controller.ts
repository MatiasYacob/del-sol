// #==========# API DE COTIZACIONES CON SESIÓN, PERMISOS Y CSRF #==========#
import {
  Controller,
  Get,
  Post,
  Patch,
  Query,
  Param,
  Body,
  Req,
  UseInterceptors,
} from "@nestjs/common";
import {
  ApiTags,
  ApiCookieAuth,
  ApiBody,
  ApiOperation,
  ApiHeader,
  ApiQuery,
} from "@nestjs/swagger";
import { Roles } from "../auth/roles.js";
import type { AuthRequest } from "../auth/auth.guard.js";
import { AdministrationNoStoreInterceptor } from "../administration/no-store.interceptor.js";
import { idValue } from "../administration/validation.js";
import { QuotesRepository } from "./quotes.repository.js";
import {
  QUOTE_ROLES,
  quoteInput,
  quoteCancel,
  quoteQuery,
} from "./quotes.validation.js";
import { QuoteBody, QuoteCancelBody } from "./quotes.api-models.js";
@ApiTags("Presupuestos")
@ApiCookieAuth()
@Roles(...QUOTE_ROLES)
@UseInterceptors(AdministrationNoStoreInterceptor)
@Controller("presupuestos")
export class QuotesController {
  constructor(private readonly quotes: QuotesRepository) {}
  @Get()
  @ApiOperation({
    summary:
      "Buscar presupuestos por destinatario, número, fechas, modalidad y estado",
  })
  @ApiQuery({ name: "search", required: false })
  @ApiQuery({
    name: "state",
    required: false,
    enum: ["all", "active", "expired", "cancelled"],
  })
  @ApiQuery({
    name: "kind",
    required: false,
    enum: ["all", "retail", "wholesale"],
  })
  @ApiQuery({ name: "from", required: false })
  @ApiQuery({ name: "to", required: false })
  @ApiQuery({ name: "page", required: false })
  @ApiQuery({ name: "pageSize", required: false })
  list(@Query() q: Record<string, unknown>) {
    return this.quotes.list(quoteQuery(q));
  }
  @Get(":id")
  @ApiOperation({
    summary: "Consultar copia conservada del presupuesto para ver e imprimir",
  })
  get(@Param("id") id: string) {
    return this.quotes.get(idValue(id));
  }
  @Post()
  @ApiBody({ type: QuoteBody })
  @ApiHeader({ name: "X-CSRF-Token", required: true })
  @ApiOperation({
    summary: "Crear presupuesto sin afectar stock, caja, ventas ni deudas",
  })
  create(@Req() r: AuthRequest, @Body() body: unknown) {
    return this.quotes.save(r.auth.user.id, quoteInput(body));
  }
  @Patch(":id")
  @ApiBody({ type: QuoteBody })
  @ApiHeader({ name: "X-CSRF-Token", required: true })
  @ApiOperation({
    summary:
      "Editar con versión y conservar precios existentes de la misma modalidad",
  })
  edit(@Req() r: AuthRequest, @Param("id") id: string, @Body() body: unknown) {
    return this.quotes.save(
      r.auth.user.id,
      quoteInput(body, true),
      idValue(id),
    );
  }
  @Post(":id/anular")
  @ApiBody({ type: QuoteCancelBody })
  @ApiHeader({ name: "X-CSRF-Token", required: true })
  @ApiOperation({
    summary:
      "Anular con motivo y conservar historial; no revierte operaciones financieras",
  })
  cancel(
    @Req() r: AuthRequest,
    @Param("id") id: string,
    @Body() body: unknown,
  ) {
    return this.quotes.cancel(r.auth.user.id, idValue(id), quoteCancel(body));
  }
}
