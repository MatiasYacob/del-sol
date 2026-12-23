// #==========# CLAVE PÚBLICA CONOCIDA; NO ACEPTAR UNA CLAVE ARBITRARIA DE LA RED #==========#
import { readFileSync } from "node:fs";
export function mysqlSecurity(keyFile = process.env.DB_SERVER_PUBLIC_KEY_FILE) {
  return keyFile ? { serverPublicKey: readFileSync(keyFile, "utf8") } : {};
}
