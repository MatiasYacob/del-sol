// #==========# CAMBIO PROPIO Y REVOCACIÓN DE SESIONES EN UNA SOLA TRANSACCIÓN #==========#
import {
  BadRequestException,
  ConflictException,
  Injectable,
  UnauthorizedException,
} from "@nestjs/common";
import type { RowDataPacket } from "mysql2/promise";
import * as argon2 from "argon2";
import { DatabaseService } from "../database/database.service.js";
import { writeAudit } from "../audit/audit.writer.js";
import type { AuthSession } from "./auth.service.js";
import { lockCredentials } from "./credentials.repository.js";
import { sessionExpired } from "./session-policy.js";
import { changePasswordInput } from "./password.validation.js";

@Injectable()
export class ChangePasswordService {
  constructor(private readonly db: DatabaseService) {}

  async change(session: AuthSession, body: unknown) {
    const input = changePasswordInput(body);
    const [users] = await this.db.pool.execute<RowDataPacket[]>(
      "SELECT u.`Contraseña` AS password_hash,s.activo FROM Usuario u JOIN usuario_seguridad s ON s.usuario_id=u.Id WHERE u.Id=?",
      [session.user.id],
    );
    if (!users[0]?.activo)
      throw new UnauthorizedException("La sesión finalizó. Volvé a ingresar.");
    const previousHash = String(users[0].password_hash);
    if (
      !(await argon2
        .verify(previousHash, input.currentPassword)
        .catch(() => false))
    )
      throw new BadRequestException("La contraseña actual no es correcta.");
    // El trabajo costoso se realiza antes de tomar bloqueos en MySQL.
    const hash = await argon2.hash(input.password, { type: argon2.argon2id });
    const connection = await this.db.pool.getConnection();
    try {
      await connection.beginTransaction();
      const account = await lockCredentials(connection, session.user.id);
      if (!account?.active || account.hash !== previousHash)
        throw new UnauthorizedException(
          "La cuenta o su contraseña cambiaron. Volvé a ingresar.",
        );
      const [sessions] = await connection.execute<RowDataPacket[]>(
        "SELECT csrf_token,creada_en_ms,actividad_en_ms FROM sesiones WHERE token_hash=? AND usuario_id=? FOR UPDATE",
        [session.tokenHash, session.user.id],
      );
      const current = sessions[0];
      if (
        !current ||
        current.csrf_token !== session.csrfToken ||
        sessionExpired(
          Number(current.creada_en_ms),
          Number(current.actividad_en_ms),
          Date.now(),
        )
      )
        throw new UnauthorizedException(
          "La sesión finalizó. Volvé a ingresar.",
        );
      await connection.execute("UPDATE Usuario SET `Contraseña`=? WHERE Id=?", [
        hash,
        session.user.id,
      ]);
      await connection.execute("DELETE FROM sesiones WHERE usuario_id=?", [
        session.user.id,
      ]);
      // Nunca pasar el formulario o el hash a la auditoría.
      await writeAudit(
        connection,
        session.user.id,
        "usuarios",
        "cambiar_password",
        Number(session.user.id),
      );
      await connection.commit();
    } catch (error) {
      await connection.rollback();
      if (
        ["ER_LOCK_DEADLOCK", "ER_LOCK_WAIT_TIMEOUT"].includes(
          (error as { code?: string }).code ?? "",
        )
      )
        throw new ConflictException(
          "Otra operación está modificando tu cuenta. Volvé a intentar.",
        );
      throw error;
    } finally {
      connection.release();
    }
    return {
      message:
        "Contraseña actualizada. Se cerraron todas tus sesiones. Ingresá con la nueva contraseña.",
    };
  }
}
