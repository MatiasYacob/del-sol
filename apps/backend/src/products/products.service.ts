// #==========# REGLAS DE CATÁLOGO, STOCK Y PERMISOS #==========#
import { BadRequestException, Injectable } from "@nestjs/common";
import { idValue, objectBody, text } from "../administration/validation.js";
import { auditQuery } from "../audit/audit.query.js";
import {
  catalogQuery,
  integer,
  movementInput,
  productInput,
  queryText,
} from "./products.validation.js";
import { ProductsConfig } from "./products.config.js";
import { ProductsRepository } from "./products.repository.js";

@Injectable()
export class ProductsService {
  constructor(
    private readonly repository: ProductsRepository,
    private readonly config: ProductsConfig,
  ) {}
  options() {
    return { locals: this.config.locals };
  }
  private local(value: unknown) {
    const local = idValue(value);
    if (!this.config.locals.includes(local))
      throw new BadRequestException("Local no habilitado en STOCK_LOCALS.");
    return local;
  }
  list(q: Record<string, unknown>) {
    return this.repository.products(catalogQuery(q));
  }
  get(id: unknown) {
    return this.repository.product(idValue(id));
  }
  save(actor: string, body: unknown, id?: string) {
    const input = productInput(body),
      key = id === undefined ? undefined : idValue(id);
    return this.repository.transaction(actor, (connection) =>
      this.repository.saveProduct(
        connection,
        actor,
        input,
        this.config.locals,
        key,
      ),
    );
  }
  status(actor: string, id: string, body: unknown) {
    const value = objectBody(body, ["active"]),
      key = idValue(id);
    if (typeof value.active !== "boolean")
      throw new BadRequestException("El estado debe ser verdadero o falso.");
    const active = value.active;
    return this.repository.transaction(actor, (connection) =>
      this.repository.status(connection, actor, key, active),
    );
  }
  brands(q: Record<string, unknown>) {
    const input = objectBody(q, ["search", "page", "pageSize"]),
      { page, pageSize } = catalogQuery(input);
    return this.repository.brands(queryText(q.search, 50), page, pageSize);
  }
  saveBrand(actor: string, body: unknown, id?: string) {
    const value = objectBody(body, ["description"]),
      description = text(value.description, "Descripción de marca", 50);
    const key = id === undefined ? undefined : idValue(id);
    return this.repository.transaction(actor, (connection) =>
      this.repository.saveBrand(connection, actor, description, key),
    );
  }
  stocks(q: Record<string, unknown>) {
    const query = catalogQuery(q, true);
    if (query.local !== undefined) this.local(query.local);
    return this.repository.stocks(query);
  }
  async minimum(actor: string, id: string, body: unknown) {
    const input = objectBody(body, ["minimum"]),
      minimum = integer(input.minimum, "Stock mínimo", true);
    const row = await this.repository.stockById(idValue(id));
    const local = this.local(row.local);
    return this.repository.transaction(actor, (connection) =>
      this.repository.minimum(connection, actor, row.productId, local, minimum),
    );
  }
  move(actor: string, body: unknown) {
    const input = movementInput(body);
    this.local(input.local);
    return this.repository.transaction(actor, (connection) =>
      this.repository.move(connection, actor, input),
    );
  }
  movements(input: Record<string, unknown>) {
    const value = objectBody(input, [
      "search",
      "user",
      "from",
      "to",
      "action",
      "local",
      "page",
      "pageSize",
    ]);
    const { local, ...rest } = value;
    const query = auditQuery({ ...rest, module: "stock" });
    if (query.action && !["ingreso", "egreso", "editar"].includes(query.action))
      throw new BadRequestException("Actividad de stock inválida.");
    return this.repository.movements(
      query,
      local === undefined || local === "" ? undefined : this.local(local),
    );
  }
}
