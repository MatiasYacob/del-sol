// #==========# CONTRASEÑAS SIN RECORTAR NI CAMBIAR EL TEXTO INGRESADO #==========#
import { BadRequestException } from "@nestjs/common";
import { objectBody, passwordInput } from "../administration/validation.js";

export function changePasswordInput(body: unknown) {
  const value = objectBody(body, [
    "currentPassword",
    "password",
    "confirmation",
  ]);
  if (
    typeof value.currentPassword !== "string" ||
    !value.currentPassword.length ||
    value.currentPassword.length > 256
  )
    throw new BadRequestException(
      "Ingresá tu contraseña actual (hasta 256 caracteres).",
    );
  const password = passwordInput({
    password: value.password,
    confirmation: value.confirmation,
  });
  if (password === value.currentPassword)
    throw new BadRequestException(
      "La nueva contraseña debe ser distinta de la actual.",
    );
  return { currentPassword: value.currentPassword, password };
}
