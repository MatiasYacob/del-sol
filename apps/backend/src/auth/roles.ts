// #==========# ROLES DEL MODELO ORIGINAL #==========#
import { SetMetadata } from "@nestjs/common";

export const ADMIN_ROLE = "administrador_sistema";
export const ADMIN_DESCRIPTION = "Administrador del sistema";
export const ROLE_CODES: Record<string, string> = {
  [ADMIN_DESCRIPTION]: ADMIN_ROLE,
  "Administrativo general": "administrativo_general",
  "Administrativo de ventas": "administrativo_ventas",
};

export const Roles = (...roles: string[]) => SetMetadata("roles", roles);
