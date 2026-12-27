// #==========# CONTROL DE ACCESO Y CSRF #==========#
import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  SetMetadata,
  UnauthorizedException,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { ConfigService } from "@nestjs/config";
import { parse } from "cookie";
import type { Request } from "express";
import { AuthService, type AuthSession } from "./auth.service.js";
import { COOKIE_NAME } from "./session-policy.js";
import { BackupRuntime } from "../backups/backup.runtime.js";

export const Public = () => SetMetadata("public", true);
export type AuthRequest = Request & { auth: AuthSession };

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly auth: AuthService,
    private readonly config: ConfigService,
    private readonly runtime: BackupRuntime,
  ) {}

  async canActivate(context: ExecutionContext) {
    this.runtime.assertAvailable(
      context.switchToHttp().getRequest().path ?? "",
    );
    if (
      this.reflector.getAllAndOverride<boolean>("public", [
        context.getHandler(),
        context.getClass(),
      ])
    )
      return true;
    const request = context.switchToHttp().getRequest<AuthRequest>();
    const session = await this.auth.findSession(
      parse(request.headers.cookie ?? "")[COOKIE_NAME],
    );
    if (!session)
      throw new UnauthorizedException("La sesión venció o no está iniciada.");
    const roles = this.reflector.getAllAndOverride<string[]>("roles", [
      context.getHandler(),
      context.getClass(),
    ]);
    if (
      roles?.length &&
      !roles.some((role) => session.user.roles.includes(role))
    ) {
      throw new ForbiddenException(
        "No tenés permisos para realizar esta operación.",
      );
    }
    request.auth = session;
    if (!["GET", "HEAD", "OPTIONS"].includes(request.method)) {
      if (
        request.headers.origin !==
          this.config.get("FRONTEND_ORIGIN", "http://localhost:5173") ||
        request.headers["x-csrf-token"] !== session.csrfToken
      ) {
        throw new ForbiddenException("Solicitud no autorizada.");
      }
    }
    return true;
  }
}
