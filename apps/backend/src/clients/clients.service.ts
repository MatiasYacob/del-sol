// #==========# VALIDACIÓN Y COORDINACIÓN DEL MÓDULO #==========#
import { BadRequestException, Injectable } from "@nestjs/common";
import { objectBody, idValue, text } from "../administration/validation.js";
import { auditQuery } from "../audit/audit.query.js";
import {
  clientInput,
  clientQuery,
  financialInput,
} from "./clients.validation.js";
import { ClientsRepository } from "./clients.repository.js";
@Injectable()
export class ClientsService {
  constructor(private readonly repository: ClientsRepository) {}
  list(q: Record<string, unknown>) {
    return this.repository.list(clientQuery(q));
  }
  get(id: string) {
    return this.repository.get(idValue(id));
  }
  account(id: string) {
    return this.repository.account(idValue(id));
  }
  save(actor: string, body: unknown, id?: string) {
    const input = clientInput(body),
      key = id === undefined ? undefined : idValue(id);
    return this.repository.transaction(actor, (connection) =>
      this.repository.save(connection, actor, input, key),
    );
  }
  status(actor: string, id: string, body: unknown) {
    const q = objectBody(body, ["active"]),
      key = idValue(id);
    if (typeof q.active !== "boolean")
      throw new BadRequestException("El estado debe ser verdadero o falso.");
    const active = q.active;
    return this.repository.transaction(actor, (connection) =>
      this.repository.status(connection, actor, key, active),
    );
  }
  zones(q: Record<string, unknown>, subzones = false) {
    return this.repository.zones(clientQuery(q, true), subzones);
  }
  saveZone(actor: string, body: unknown, id?: string, subzone = false) {
    const q = objectBody(
        body,
        subzone ? ["description", "zoneId"] : ["description"],
      ),
      description = text(q.description, "Descripción", 50);
    const key = id === undefined ? undefined : idValue(id),
      zone = subzone ? idValue(q.zoneId) : undefined;
    return this.repository.transaction(actor, (connection) =>
      this.repository.saveZone(connection, actor, description, key, zone),
    );
  }
  financial(actor: string, id: string, body: unknown, payment = false) {
    const input = financialInput(body, payment),
      key = idValue(id);
    return this.repository.transaction(actor, (connection, role) =>
      this.repository.financial(connection, actor, role, key, input, payment),
    );
  }
  movements(id: string, input: Record<string, unknown>) {
    const q = objectBody(input, [
        "search",
        "from",
        "to",
        "action",
        "page",
        "pageSize",
      ]),
      key = idValue(id);
    const query = auditQuery(q);
    if (
      query.action &&
      ![
        "saldo_inicial",
        "pagar",
        "crear",
        "editar",
        "anular",
        "devolucion",
      ].includes(query.action)
    )
      throw new BadRequestException("Actividad de cuenta inválida.");
    return this.repository.movements(key, query);
  }
}
