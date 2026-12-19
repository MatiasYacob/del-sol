import {
  Body,
  Controller,
  Get,
  Post,
  Query,
  Param,
  Req,
  UseInterceptors,
} from "@nestjs/common";
import {
  ApiBody,
  ApiCookieAuth,
  ApiHeader,
  ApiOperation,
  ApiTags,
  ApiQuery,
} from "@nestjs/swagger";
import { Roles } from "../auth/roles.js";
import type { AuthRequest } from "../auth/auth.guard.js";
import { CLIENT_ROLES } from "../clients/clients.validation.js";
import { AdministrationNoStoreInterceptor } from "../administration/no-store.interceptor.js";
import { CommerceService } from "./commerce.service.js";
import { idValue } from "../administration/validation.js";
import { SalesService } from "./sales.service.js";
@ApiTags("Ventas mayoristas")
@ApiCookieAuth()
@Roles(...CLIENT_ROLES)
@UseInterceptors(AdministrationNoStoreInterceptor)
@Controller("ventas")
export class SalesController {
  constructor(
    private readonly sales: SalesService,
    private readonly commerce: CommerceService,
  ) {}
  @Get()
  @ApiOperation({ summary: "Remitos mayoristas a cuenta corriente, paginados" })
  @ApiQuery({ name: "search", required: false })
  @ApiQuery({ name: "page", required: false })
  @ApiQuery({ name: "pageSize", required: false })
  list(@Query() q: Record<string, unknown>) {
    return this.sales.list(q);
  }
  @Get(":id")
  @ApiOperation({
    summary:
      "Remito con precios históricos, descuentos y unidades disponibles para devolver",
  })
  get(@Param("id") id: string) {
    return this.commerce.document("wholesale", idValue(id));
  }
  @Post()
  @ApiHeader({ name: "X-CSRF-Token", required: true })
  @ApiOperation({
    summary:
      "Remito mayorista: descuenta stock y genera deuda con vencimiento a 30 días",
  })
  @ApiBody({
    schema: {
      type: "object",
      additionalProperties: false,
      required: ["clientId", "local", "items", "requestId"],
      properties: {
        clientId: { type: "integer" },
        local: { type: "integer" },
        tillId: { type: "integer" },
        payments: {
          type: "array",
          items: {
            type: "object",
            required: ["amount", "method"],
            properties: {
              amount: { type: "string" },
              method: { type: "string" },
              reference: { type: "string" },
            },
          },
        },
        note: { type: "string", maxLength: 75 },
        requestId: { type: "string", format: "uuid" },
        items: {
          type: "array",
          minItems: 1,
          maxItems: 50,
          items: {
            type: "object",
            required: ["productId", "quantity"],
            properties: {
              productId: { type: "integer" },
              quantity: { type: "integer", minimum: 1 },
              discount: { type: "string", example: "10.00" },
            },
          },
        },
      },
    },
  })
  create(@Req() req: AuthRequest, @Body() body: unknown) {
    return this.sales.create(req.auth.user.id, body);
  }
}
