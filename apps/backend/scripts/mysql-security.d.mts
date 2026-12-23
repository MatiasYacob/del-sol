import type { ConnectionOptions } from "mysql2";
export function mysqlSecurity(
  keyFile?: string,
): Pick<ConnectionOptions, "serverPublicKey">;
