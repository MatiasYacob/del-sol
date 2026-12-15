// #==========# VALIDACIÓN Y COORDINACIÓN DE CONSULTAS #==========#
import { Injectable } from "@nestjs/common";
import { idValue } from "../administration/validation.js";
import { auditQuery } from "./audit.query.js";
import { AuditRepository } from "./audit.repository.js";

@Injectable()
export class AuditService {
  constructor(private readonly repository: AuditRepository) {}
  list(query: Record<string, unknown>) {
    return this.repository.list(auditQuery(query));
  }
  get(id: unknown) {
    return this.repository.get(idValue(id));
  }
}
