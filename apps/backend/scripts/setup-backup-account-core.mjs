// #==========# CUENTAS TÉCNICAS LIMITADAS AL ESQUEMA Y A SU FAMILIA DE RECUPERACIÓN #==========#
import { randomBytes } from "node:crypto";
export async function provisionBackupAccounts(
  admin,
  { database, appUser, appHost },
) {
  if (!/^[a-zA-Z0-9_]{1,48}$/.test(database))
    throw Error("Nombre de base no admitido.");
  const suffix = randomBytes(4).toString("hex");
  const readUser = "del_sol_b_" + suffix,
    restoreUser = "del_sol_r_" + suffix;
  const readPassword = randomBytes(32).toString("hex"),
    restorePassword = randomBytes(32).toString("hex");
  const family =
    (database.slice(0, 30) + "_r_").replace(/[\\_%]/g, (c) => "\\" + c) + "%";
  const exact = database.replace(/[\\_%]/g, (c) => "\\" + c);
  const identifier = (name) => "`" + name.replaceAll("`", "``") + "`";
  const created = [];
  try {
    for (const [user, password] of [
      [readUser, readPassword],
      [restoreUser, restorePassword],
    ]) {
      await admin.query("CREATE USER ?@? IDENTIFIED BY ?", [
        user,
        appHost,
        password,
      ]);
      created.push(user);
    }
    for (const scope of [exact, family])
      await admin.query(`GRANT SELECT ON ${identifier(scope)}.* TO ?@?`, [
        readUser,
        appHost,
      ]);
    await admin.query(
      `GRANT SELECT,INSERT,UPDATE,DELETE,CREATE,DROP,ALTER,INDEX,REFERENCES,LOCK TABLES ON ${identifier(family)}.* TO ?@?`,
      [restoreUser, appHost],
    );
    await admin.query(
      `GRANT SELECT,INSERT,UPDATE,DELETE ON ${identifier(family)}.* TO ?@?`,
      [appUser, appHost],
    );
    return {
      BACKUP_DB_USER: readUser,
      BACKUP_DB_PASSWORD: readPassword,
      RESTORE_DB_USER: restoreUser,
      RESTORE_DB_PASSWORD: restorePassword,
    };
  } catch (error) {
    for (const user of created)
      await admin.query("DROP USER ?@?", [user, appHost]).catch(() => {});
    throw error;
  }
}
