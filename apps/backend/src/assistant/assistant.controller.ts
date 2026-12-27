// #==========# CONSULTAS AUTENTICADAS, SIN CAMBIOS COMERCIALES #==========#
import {
  Body,
  Controller,
  Delete,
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
import { AdministrationNoStoreInterceptor } from "../administration/no-store.interceptor.js";
import { AssistantService } from "./assistant.service.js";
import {
  ASSISTANT_ROLES,
  conversationId,
  detailQuery,
} from "./assistant.validation.js";
@ApiTags("Asistente de consultas")
@ApiCookieAuth()
@Roles(...ASSISTANT_ROLES)
@UseInterceptors(AdministrationNoStoreInterceptor)
@Controller("asistente/conversaciones")
export class AssistantController {
  constructor(private readonly assistant: AssistantService) {}
  @Post()
  @ApiHeader({ name: "X-CSRF-Token", required: true })
  @ApiOperation({ summary: "Iniciar conversación privada de solo consulta" })
  @ApiBody({
    schema: {
      type: "object",
      required: ["requestId"],
      additionalProperties: false,
      properties: { requestId: { type: "string", format: "uuid" } },
    },
  })
  create(@Req() r: AuthRequest, @Body() body: unknown) {
    return this.assistant.create(r.auth, body);
  }
  @Post(":id/acciones")
  @ApiHeader({ name: "X-CSRF-Token", required: true })
  @ApiOperation({
    summary: "Avanzar por el menú guiado de productos y clientes",
  })
  @ApiBody({
    schema: {
      type: "object",
      required: ["action", "version", "requestId"],
      additionalProperties: false,
      properties: {
        action: {
          type: "string",
          enum: [
            "products",
            "clients",
            "price",
            "stock",
            "information",
            "account",
            "search",
            "select",
            "page",
            "back",
            "menu",
            "again",
            "exit",
          ],
        },
        version: { type: "integer", minimum: 0 },
        requestId: { type: "string", format: "uuid" },
        value: { type: "string", maxLength: 100 },
        searchBy: { type: "string", enum: ["cuit", "name"] },
        id: { type: "integer", minimum: 1 },
        page: { type: "integer", minimum: 1 },
      },
    },
  })
  action(
    @Req() r: AuthRequest,
    @Param("id") id: string,
    @Body() body: unknown,
  ) {
    return this.assistant.command(r.auth, conversationId(id), body);
  }
  @Get(":id/detalle")
  @ApiOperation({
    summary: "Consultar detalle actual y movimientos sin editar",
  })
  detail(
    @Req() r: AuthRequest,
    @Param("id") id: string,
    @Query() raw: Record<string, unknown>,
  ) {
    const q = detailQuery(raw);
    return this.assistant.detail(r.auth, conversationId(id), q.version, q.page);
  }
  @Get(":id/sugerencias")
  @ApiOperation({
    summary: "Desplegar hasta ocho coincidencias de productos o clientes",
  })
  suggestions(
    @Req() r: AuthRequest,
    @Param("id") id: string,
    @Query() raw: Record<string, unknown>,
  ) {
    return this.assistant.suggestions(r.auth, conversationId(id), raw);
  }
  @Delete(":id")
  @ApiHeader({ name: "X-CSRF-Token", required: true })
  @ApiOperation({ summary: "Eliminar la conversación temporal de la sesión" })
  close(@Req() r: AuthRequest, @Param("id") id: string) {
    return this.assistant.close(r.auth, conversationId(id));
  }
}
