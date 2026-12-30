// #==========# ENDPOINTS DEL LOGIN #==========#
import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  Headers,
  HttpCode,
  Post,
  Req,
  Res,
  UseInterceptors,
  UnauthorizedException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import {
  ApiBody,
  ApiCookieAuth,
  ApiHeader,
  ApiOperation,
  ApiTags,
} from "@nestjs/swagger";
import { Throttle } from "@nestjs/throttler";
import type { Response } from "express";
import { AuthService } from "./auth.service.js";
import { Public, type AuthRequest } from "./auth.guard.js";
import { ABSOLUTE_MS, COOKIE_NAME } from "./session-policy.js";
import { ChangePasswordService } from "./change-password.service.js";
import { AdministrationNoStoreInterceptor } from "../administration/no-store.interceptor.js";

@ApiTags("Autenticación")
@Controller("auth")
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly config: ConfigService,
    private readonly passwords: ChangePasswordService,
  ) {}

  @Public()
  @Post("login")
  @HttpCode(200)
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  @ApiOperation({ summary: "Iniciar sesión con usuario y contraseña" })
  @ApiBody({
    schema: {
      type: "object",
      required: ["username", "password"],
      properties: {
        username: { type: "string" },
        password: { type: "string", format: "password" },
      },
    },
  })
  async login(
    @Body() body: unknown,
    @Headers("origin") origin: string | undefined,
    @Res({ passthrough: true }) response: Response,
  ) {
    if (origin !== this.config.get("FRONTEND_ORIGIN", "http://localhost:5173"))
      throw new ForbiddenException("Origen no autorizado.");
    const value = body as Record<string, unknown> | null;
    if (
      !value ||
      typeof value.username !== "string" ||
      typeof value.password !== "string" ||
      !value.username.trim() ||
      value.username.length > 50 ||
      !value.password ||
      value.password.length > 256
    ) {
      throw new BadRequestException(
        "Ingresá un usuario y una contraseña válidos.",
      );
    }
    const token = await this.auth.login(value.username.trim(), value.password);
    const session = await this.auth.findSession(token);
    if (!session)
      throw new UnauthorizedException(
        "La cuenta cambió durante el ingreso. Volvé a iniciar sesión.",
      );
    response.setHeader("Cache-Control", "no-store");
    response.cookie(COOKIE_NAME, token, {
      httpOnly: true,
      secure: this.config.get("NODE_ENV") === "production",
      sameSite: "strict",
      path: "/api",
      maxAge: ABSOLUTE_MS,
    });
    return this.payload(session);
  }

  @Get("me")
  @ApiCookieAuth()
  @ApiOperation({ summary: "Consultar la sesión sin renovar su actividad" })
  me(
    @Req() request: AuthRequest,
    @Res({ passthrough: true }) response: Response,
  ) {
    response.setHeader("Cache-Control", "no-store");
    return this.payload(request.auth);
  }

  @Post("activity")
  @HttpCode(204)
  @ApiCookieAuth()
  @ApiOperation({
    summary:
      "Registrar interacción del usuario sin extender el máximo de seis horas",
  })
  @ApiHeader({
    name: "X-CSRF-Token",
    required: true,
    description: "Token devuelto por login o /auth/me.",
  })
  async activity(@Req() request: AuthRequest) {
    await this.auth.touch(request.auth);
  }

  @Post("logout")
  @HttpCode(204)
  @ApiCookieAuth()
  @ApiOperation({ summary: "Invalidar la sesión actual" })
  @ApiHeader({
    name: "X-CSRF-Token",
    required: true,
    description: "Token devuelto por login o /auth/me.",
  })
  async logout(
    @Req() request: AuthRequest,
    @Res({ passthrough: true }) response: Response,
  ) {
    await this.auth.removeSession(request.auth.tokenHash);
    response.clearCookie(COOKIE_NAME, {
      path: "/api",
      httpOnly: true,
      sameSite: "strict",
      secure: this.config.get("NODE_ENV") === "production",
    });
  }

  // #==========# CAMBIAR SOLO LA CONTRASEÑA DE LA SESIÓN AUTENTICADA #==========#
  @Post("password")
  @HttpCode(200)
  @ApiCookieAuth()
  @UseInterceptors(AdministrationNoStoreInterceptor)
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  @ApiOperation({
    summary: "Cambiar mi contraseña e invalidar todas mis sesiones",
  })
  @ApiHeader({ name: "X-CSRF-Token", required: true })
  @ApiBody({
    schema: {
      type: "object",
      additionalProperties: false,
      required: ["currentPassword", "password", "confirmation"],
      properties: {
        currentPassword: {
          type: "string",
          format: "password",
          minLength: 1,
          maxLength: 256,
          writeOnly: true,
        },
        password: {
          type: "string",
          format: "password",
          minLength: 12,
          maxLength: 256,
          writeOnly: true,
        },
        confirmation: {
          type: "string",
          format: "password",
          minLength: 12,
          maxLength: 256,
          writeOnly: true,
        },
      },
    },
  })
  async changePassword(
    @Req() request: AuthRequest,
    @Body() body: unknown,
    @Res({ passthrough: true }) response: Response,
  ) {
    const result = await this.passwords.change(request.auth, body);
    response.clearCookie(COOKIE_NAME, {
      path: "/api",
      httpOnly: true,
      sameSite: "strict",
      secure: this.config.get("NODE_ENV") === "production",
    });
    return result;
  }

  private payload(session: import("./auth.service.js").AuthSession) {
    return {
      user: session.user,
      csrfToken: session.csrfToken,
      createdAt: session.created,
      lastActivityAt: session.activity,
    };
  }
}
