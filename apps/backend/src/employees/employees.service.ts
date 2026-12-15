// #==========# DATOS DEL EMPLEADO DEL MODELO ORIGINAL #==========#
import { Injectable } from "@nestjs/common";
import { writeAudit } from "../audit/audit.writer.js";
import { AdministrationRepository } from "../administration/administration.repository.js";
import {
  employeeInput,
  idValue,
  listQuery,
} from "../administration/validation.js";

@Injectable()
export class EmployeesService {
  constructor(private readonly repository: AdministrationRepository) {}
  list(query: Record<string, unknown>) {
    return this.repository.employees(listQuery(query));
  }
  get(id: unknown) {
    return this.repository.employee(idValue(id));
  }
  async create(actorId: string, body: unknown) {
    const input = employeeInput(body);
    return this.repository.transaction(actorId, async (connection) => {
      const result = await this.repository.employee(
        await this.repository.insertEmployee(connection, input),
        connection,
      );
      await writeAudit(
        connection,
        actorId,
        "empleados",
        "crear",
        result.id,
        undefined,
        result,
      );
      return result;
    });
  }
  update(actorId: string, id: unknown, body: unknown) {
    const employeeId = idValue(id);
    const input = employeeInput(body);
    return this.repository.transaction(actorId, async (connection) => {
      const before = await this.repository.employee(employeeId, connection);
      const result = await this.repository.updateEmployee(
        connection,
        employeeId,
        input,
      );
      await writeAudit(
        connection,
        actorId,
        "empleados",
        "editar",
        employeeId,
        before,
        result,
      );
      return result;
    });
  }
}
