// #==========# REGLAS DE CUENTAS Y ROL ÚNICO #==========#
import { BadRequestException, Injectable } from "@nestjs/common";
import * as argon2 from "argon2";
import { writeAudit } from "../audit/audit.writer.js";
import { ROLE_CODES } from "../auth/roles.js";
import { AdministrationRepository } from "../administration/administration.repository.js";
import {
  createUserInput,
  idValue,
  listQuery,
  objectBody,
  passwordInput,
  userInput,
} from "../administration/validation.js";

@Injectable()
export class UsersService {
  constructor(private readonly repository: AdministrationRepository) {}

  list(query: Record<string, unknown>) {
    return this.repository.users(listQuery(query));
  }
  get(id: unknown) {
    return this.repository.user(idValue(id));
  }
  async roles() {
    return (await this.repository.roles()).filter(
      (row) => ROLE_CODES[row.description],
    );
  }

  async create(actorId: string, body: unknown) {
    const input = createUserInput(body);
    const hash = await argon2.hash(input.password, { type: argon2.argon2id });
    return this.repository.transaction(actorId, async (connection) => {
      const role = await this.repository.role(connection, input.roleId);
      if (!ROLE_CODES[role.description])
        throw new BadRequestException(
          "El rol no corresponde a los definidos para el sistema.",
        );
      const employeeId = input.employee
        ? await this.repository.insertEmployee(connection, input.employee)
        : input.employeeId!;
      await this.repository.employee(employeeId, connection);
      if (input.employee)
        await writeAudit(
          connection,
          actorId,
          "empleados",
          "crear",
          employeeId,
          undefined,
          input.employee as unknown as Record<string, unknown>,
        );
      const result = await this.repository.insertUser(
        connection,
        input.username,
        hash,
        employeeId,
        input.roleId,
      );
      await writeAudit(
        connection,
        actorId,
        "usuarios",
        "crear",
        result.id,
        undefined,
        result as unknown as Record<string, unknown>,
      );
      return result;
    });
  }

  async update(actorId: string, id: unknown, body: unknown) {
    const userId = idValue(id);
    const input = userInput(body);
    return this.repository.transaction(actorId, async (connection) => {
      const current = await this.repository.user(userId, connection);
      const role = await this.repository.role(connection, input.roleId);
      if (!ROLE_CODES[role.description])
        throw new BadRequestException("El rol no corresponde al sistema.");
      if (input.employeeId !== null)
        await this.repository.employee(input.employeeId, connection);
      await this.repository.protectLastAdmin(
        connection,
        current,
        role.description,
        current.active,
      );
      const result = await this.repository.updateUser(
        connection,
        userId,
        input.username,
        input.employeeId,
        input.roleId,
      );
      if (
        current.username !== input.username ||
        current.roleId !== input.roleId ||
        current.employeeId !== input.employeeId
      ) {
        await this.repository.revokeSessions(connection, userId);
      }
      await writeAudit(
        connection,
        actorId,
        "usuarios",
        "editar",
        userId,
        current as unknown as Record<string, unknown>,
        result as unknown as Record<string, unknown>,
      );
      return result;
    });
  }

  async status(actorId: string, id: unknown, body: unknown) {
    const userId = idValue(id);
    const value = objectBody(body, ["active"]);
    if (typeof value.active !== "boolean")
      throw new BadRequestException("El estado debe ser verdadero o falso.");
    const active = value.active;
    return this.repository.transaction(actorId, async (connection) => {
      const current = await this.repository.user(userId, connection);
      await this.repository.protectLastAdmin(
        connection,
        current,
        current.role ?? "",
        active,
      );
      const result = await this.repository.setStatus(
        connection,
        userId,
        active,
      );
      if (!active) await this.repository.revokeSessions(connection, userId);
      if (current.active !== active)
        await writeAudit(
          connection,
          actorId,
          "usuarios",
          active ? "activar" : "desactivar",
          userId,
          current as unknown as Record<string, unknown>,
          result as unknown as Record<string, unknown>,
        );
      return result;
    });
  }

  async resetPassword(actorId: string, id: unknown, body: unknown) {
    const userId = idValue(id);
    const password = passwordInput(body);
    const hash = await argon2.hash(password, { type: argon2.argon2id });
    await this.repository.transaction(actorId, async (connection) => {
      await this.repository.user(userId, connection);
      await this.repository.resetPassword(connection, userId, hash);
      await this.repository.revokeSessions(connection, userId);
      await writeAudit(
        connection,
        actorId,
        "usuarios",
        "restablecer_password",
        userId,
      );
    });
  }
}
