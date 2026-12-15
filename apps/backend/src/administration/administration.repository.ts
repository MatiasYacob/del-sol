// #==========# CONSULTAS Y TRANSACCIONES DE ADMINISTRACIÓN #==========#
import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import type {
  PoolConnection,
  ResultSetHeader,
  RowDataPacket,
} from "mysql2/promise";
import { DatabaseService } from "../database/database.service.js";
import { ADMIN_DESCRIPTION } from "../auth/roles.js";
import type { EmployeeInput } from "./validation.js";

const USER_SELECT = `SELECT u.Id AS id, u.Nombre AS username, u.Id_empleado AS employeeId,
  u.Id_Rol AS roleId, r.\`Descripción\` AS role, s.activo AS active,
  e.Nombre AS name, e.Apellido AS surname, e.Num_Documento AS document, e.\`Teléfono\` AS phone
  FROM Usuario u LEFT JOIN Rol r ON r.Id=u.Id_Rol
  LEFT JOIN Empleado e ON e.Id=u.Id_empleado LEFT JOIN usuario_seguridad s ON s.usuario_id=u.Id`;
const EMPLOYEE_SELECT =
  "SELECT Id AS id, Nombre AS name, Apellido AS surname, Num_Documento AS document, `Teléfono` AS phone FROM Empleado";
type QueryOptions = {
  search: string;
  page: number;
  pageSize: number;
  active: string;
};
export interface UserRecord {
  id: number;
  username: string;
  employeeId: number | null;
  roleId: number | null;
  role: string | null;
  active: boolean;
  name: string | null;
  surname: string | null;
  document: number | null;
  phone: string | null;
}

@Injectable()
export class AdministrationRepository {
  constructor(private readonly db: DatabaseService) {}

  // Serializa los cambios administrativos sobre las filas de Rol sin agregar tablas.
  // Revalida al actor dentro de la transacción y protege al último administrador.
  async transaction<T>(
    actorId: string,
    action: (connection: PoolConnection) => Promise<T>,
  ): Promise<T> {
    const connection = await this.db.pool.getConnection();
    try {
      await connection.beginTransaction();
      await connection.execute(
        "SELECT Id FROM Rol WHERE `Descripción` = ? ORDER BY Id FOR UPDATE",
        [ADMIN_DESCRIPTION],
      );
      const [actors] = await connection.execute<RowDataPacket[]>(
        "SELECT u.Id FROM Usuario u JOIN usuario_seguridad s ON s.usuario_id=u.Id JOIN Rol r ON r.Id=u.Id_Rol WHERE u.Id=? AND s.activo=1 AND r.`Descripción`=? FOR UPDATE",
        [actorId, ADMIN_DESCRIPTION],
      );
      if (!actors.length)
        throw new ForbiddenException(
          "Tu cuenta ya no tiene permisos administrativos.",
        );
      const result = await action(connection);
      await connection.commit();
      return result;
    } catch (error) {
      await connection.rollback();
      const code = (error as { code?: string }).code;
      if (code === "ER_DUP_ENTRY")
        throw new ConflictException("Ese nombre de usuario ya existe.");
      if (code === "ER_LOCK_DEADLOCK" || code === "ER_LOCK_WAIT_TIMEOUT")
        throw new ConflictException(
          "Otra operación está modificando estos datos. Volvé a intentar.",
        );
      throw error;
    } finally {
      connection.release();
    }
  }

  async roles() {
    const [rows] = await this.db.pool.query<RowDataPacket[]>(
      "SELECT Id AS id, `Descripción` AS description FROM Rol ORDER BY Id",
    );
    return rows;
  }

  async users(options: QueryOptions) {
    const conditions: string[] = [];
    const params: (string | number)[] = [];
    if (options.search) {
      conditions.push(
        "(LOCATE(?,u.Nombre)>0 OR LOCATE(?,e.Nombre)>0 OR LOCATE(?,e.Apellido)>0)",
      );
      params.push(options.search, options.search, options.search);
    }
    if (options.active !== "all") {
      conditions.push("COALESCE(s.activo,0)=?");
      params.push(options.active === "true" ? 1 : 0);
    }
    const where = conditions.length ? " WHERE " + conditions.join(" AND ") : "";
    const [rows] = await this.db.pool.query<RowDataPacket[]>(
      USER_SELECT + where + " ORDER BY u.Id DESC LIMIT ? OFFSET ?",
      [...params, options.pageSize, (options.page - 1) * options.pageSize],
    );
    const [count] = await this.db.pool.query<RowDataPacket[]>(
      "SELECT COUNT(*) AS total FROM Usuario u LEFT JOIN Empleado e ON e.Id=u.Id_empleado LEFT JOIN usuario_seguridad s ON s.usuario_id=u.Id" +
        where,
      params,
    );
    return {
      items: rows.map((row) => ({ ...row, active: Boolean(row.active) })),
      total: Number(count[0].total),
      page: options.page,
      pageSize: options.pageSize,
    };
  }

  async user(id: number, connection?: PoolConnection) {
    const [rows] = await (connection ?? this.db.pool).execute<RowDataPacket[]>(
      USER_SELECT + " WHERE u.Id=?",
      [id],
    );
    if (!rows.length) throw new NotFoundException("No se encontró el usuario.");
    return { ...rows[0], active: Boolean(rows[0].active) } as UserRecord;
  }

  async employees(options: QueryOptions) {
    const where = options.search
      ? " WHERE LOCATE(?,Nombre)>0 OR LOCATE(?,Apellido)>0 OR LOCATE(?,CAST(Num_Documento AS CHAR))>0"
      : "";
    const params = options.search
      ? [options.search, options.search, options.search]
      : [];
    const [rows] = await this.db.pool.query<RowDataPacket[]>(
      EMPLOYEE_SELECT + where + " ORDER BY Id DESC LIMIT ? OFFSET ?",
      [...params, options.pageSize, (options.page - 1) * options.pageSize],
    );
    const [count] = await this.db.pool.query<RowDataPacket[]>(
      "SELECT COUNT(*) AS total FROM Empleado" + where,
      params,
    );
    return {
      items: rows,
      total: Number(count[0].total),
      page: options.page,
      pageSize: options.pageSize,
    };
  }

  async employee(id: number, connection?: PoolConnection) {
    const [rows] = await (connection ?? this.db.pool).execute<RowDataPacket[]>(
      EMPLOYEE_SELECT + " WHERE Id=?",
      [id],
    );
    if (!rows.length)
      throw new NotFoundException("No se encontró el empleado.");
    return rows[0];
  }

  async insertEmployee(connection: PoolConnection, input: EmployeeInput) {
    const [result] = await connection.execute<ResultSetHeader>(
      "INSERT INTO Empleado (Nombre,Apellido,Num_Documento,`Teléfono`) VALUES (?,?,?,?)",
      [input.name, input.surname, input.document, input.phone],
    );
    return result.insertId;
  }

  async updateEmployee(
    connection: PoolConnection,
    id: number,
    input: EmployeeInput,
  ) {
    await this.employee(id, connection);
    await connection.execute(
      "UPDATE Empleado SET Nombre=?,Apellido=?,Num_Documento=?,`Teléfono`=? WHERE Id=?",
      [input.name, input.surname, input.document, input.phone, id],
    );
    return this.employee(id, connection);
  }

  async role(connection: PoolConnection, id: number) {
    const [rows] = await connection.execute<RowDataPacket[]>(
      "SELECT Id AS id, `Descripción` AS description FROM Rol WHERE Id=?",
      [id],
    );
    if (!rows.length) throw new NotFoundException("No se encontró el rol.");
    return rows[0];
  }

  async insertUser(
    connection: PoolConnection,
    username: string,
    hash: string,
    employeeId: number,
    roleId: number,
  ) {
    const [result] = await connection.execute<ResultSetHeader>(
      "INSERT INTO Usuario (Nombre,`Contraseña`,Id_empleado,Id_Rol) VALUES (?,?,?,?)",
      [username, hash, employeeId, roleId],
    );
    await connection.execute(
      "INSERT INTO usuario_seguridad (usuario_id) VALUES (?)",
      [result.insertId],
    );
    return this.user(result.insertId, connection);
  }

  async updateUser(
    connection: PoolConnection,
    id: number,
    username: string,
    employeeId: number | null,
    roleId: number,
  ) {
    await connection.execute(
      "UPDATE Usuario SET Nombre=?,Id_empleado=?,Id_Rol=? WHERE Id=?",
      [username, employeeId, roleId, id],
    );
    return this.user(id, connection);
  }

  async setStatus(connection: PoolConnection, id: number, active: boolean) {
    await connection.execute(
      "INSERT INTO usuario_seguridad (usuario_id,activo) VALUES (?,?) ON DUPLICATE KEY UPDATE activo=?",
      [id, active ? 1 : 0, active ? 1 : 0],
    );
    return this.user(id, connection);
  }

  async resetPassword(connection: PoolConnection, id: number, hash: string) {
    await connection.execute("UPDATE Usuario SET `Contraseña`=? WHERE Id=?", [
      hash,
      id,
    ]);
  }

  async revokeSessions(connection: PoolConnection, id: number) {
    await connection.execute("DELETE FROM sesiones WHERE usuario_id=?", [id]);
  }

  async protectLastAdmin(
    connection: PoolConnection,
    current: UserRecord,
    nextRole: string,
    active: boolean,
  ) {
    if (
      !current.active ||
      current.role !== ADMIN_DESCRIPTION ||
      (active && nextRole === ADMIN_DESCRIPTION)
    )
      return;
    const [admins] = await connection.execute<RowDataPacket[]>(
      "SELECT u.Id FROM Usuario u JOIN usuario_seguridad s ON s.usuario_id=u.Id JOIN Rol r ON r.Id=u.Id_Rol WHERE s.activo=1 AND r.`Descripción`=? FOR UPDATE",
      [ADMIN_DESCRIPTION],
    );
    if (admins.length <= 1)
      throw new ConflictException(
        "No se puede desactivar ni quitar el rol al último administrador activo.",
      );
  }
}
