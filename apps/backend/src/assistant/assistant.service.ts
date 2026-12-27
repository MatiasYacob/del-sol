// #==========# CONVERSACIÓN TEMPORAL, PRIVADA DE CADA SESIÓN #==========#
import {
  BadRequestException,
  ConflictException,
  GoneException,
  Injectable,
  OnModuleDestroy,
} from "@nestjs/common";
import { randomUUID } from "node:crypto";
import type { PoolConnection } from "mysql2/promise";
import type { AuthSession } from "../auth/auth.service.js";
import { ABSOLUTE_MS, IDLE_MS } from "../auth/session-policy.js";
import { AssistantRepository } from "./assistant.repository.js";
import {
  assistantCommand,
  createConversation,
  normalizeCuit,
  suggestionQuery,
} from "./assistant.validation.js";
import type {
  AssistantState,
  AssistantView,
  AssistantDetail,
  AssistantResult,
} from "./assistant.types.js";
type Conversation = {
  id: string;
  owner: string;
  creation: string;
  expires: number;
  version: number;
  state: AssistantState;
  busy: boolean;
  last?: { id: string; fingerprint: string };
};
const menu = (): AssistantState => ({
  step: "menu",
  kind: null,
  page: 1,
  allowedIds: [],
});
@Injectable()
export class AssistantService implements OnModuleDestroy {
  private readonly conversations = new Map<string, Conversation>();
  private readonly timer = setInterval(() => this.prune(), 60000).unref();
  constructor(private readonly repository: AssistantRepository) {}
  onModuleDestroy() {
    clearInterval(this.timer);
    this.conversations.clear();
  }
  private prune() {
    for (const [id, c] of this.conversations)
      if (c.expires <= Date.now() && !c.busy) this.conversations.delete(id);
  }
  private expiry(s: AuthSession) {
    return Math.min(s.created + ABSOLUTE_MS, s.activity + IDLE_MS);
  }
  private get(s: AuthSession, id: string) {
    const c = this.conversations.get(id);
    if (
      !c ||
      c.owner !== s.tokenHash ||
      c.expires <= Date.now() ||
      this.expiry(s) <= Date.now()
    )
      throw new GoneException(
        "La consulta terminó. Abrí una nueva conversación.",
      );
    c.expires = this.expiry(s);
    return c;
  }
  async create(s: AuthSession, body: unknown) {
    const { requestId } = createConversation(body);
    this.prune();
    const previous = [...this.conversations.values()].find(
      (c) => c.owner === s.tokenHash && c.creation === requestId,
    );
    if (previous) return this.present(s, previous);
    if (
      this.conversations.size >= 1000 ||
      [...this.conversations.values()].filter((c) => c.owner === s.tokenHash)
        .length >= 3
    )
      throw new ConflictException(
        "Cerrá otra ventana del asistente antes de continuar.",
      );
    const c: Conversation = {
      id: randomUUID(),
      owner: s.tokenHash,
      creation: requestId,
      expires: this.expiry(s),
      version: 0,
      state: menu(),
      busy: false,
    };
    this.conversations.set(c.id, c);
    try {
      return await this.present(s, c);
    } catch (e) {
      this.conversations.delete(c.id);
      throw e;
    }
  }
  close(s: AuthSession, id: string) {
    const c = this.conversations.get(id);
    if (c?.owner === s.tokenHash) {
      if (c.busy)
        throw new ConflictException("Esperá a que termine la consulta.");
      this.conversations.delete(id);
    }
    return { closed: true };
  }
  private async result(
    connection: PoolConnection,
    state: AssistantState,
  ): Promise<AssistantResult> {
    if (state.kind === "price" || state.kind === "stock") {
      const product = await this.repository.product(
        connection,
        state.productCode!,
      );
      if (!product)
        throw new BadRequestException(
          "El producto ya no está disponible. Volvé a buscar.",
        );
      return state.kind === "price"
        ? { kind: "price", product }
        : {
            kind: "stock",
            product,
            stocks: await this.repository.stocks(connection, product.id),
          };
    }
    const { client, account } = await this.repository.client(
      connection,
      state.clientId!,
    );
    return state.kind === "account"
      ? { kind: "account", client, account }
      : { kind: "information", client };
  }
  private async view(
    connection: PoolConnection,
    c: Conversation,
    message?: string,
  ): Promise<AssistantView> {
    const state = c.state;
    const messages = {
      menu: "Hola. ¿Qué querés consultar?",
      products: "¿Querés consultar precios o existencias registradas?",
      clients: "¿Querés información de un cliente o su cuenta corriente?",
      "await-product": "Ingresá el código del producto.",
      "await-client": "Buscá al cliente por CUIT o nombre.",
      "select-client": "Elegí el cliente entre las coincidencias.",
      result: "Estos son los datos actuales. ¿Querés hacer otra consulta?",
      ended: "Gracias por consultar. Podés cerrar esta ventana.",
    };
    const v: AssistantView = {
      id: c.id,
      version: c.version,
      step: state.step,
      kind: state.kind,
      message: message ?? messages[state.step],
      asOf: new Date().toISOString(),
    };
    if (state.step === "select-client") {
      v.choices = await this.repository.findClients(
        connection,
        state.search!,
        state.searchBy!,
        state.page,
      );
      state.allowedIds = v.choices.items.map((i) => i.id);
    }
    if (state.step === "result")
      v.result = await this.result(connection, state);
    return v;
  }
  private async present(s: AuthSession, c: Conversation) {
    if (c.busy) throw new ConflictException("Hay otra consulta en curso.");
    c.busy = true;
    try {
      return await this.repository.read(s, (connection) =>
        this.view(connection, c),
      );
    } finally {
      c.busy = false;
    }
  }
  // #==========# SOLO TRANSICIONES DEL MENÚ; LOS REINTENTOS NO DUPLICAN ACCIONES #==========#
  async command(s: AuthSession, id: string, body: unknown) {
    const input = assistantCommand(body),
      c = this.get(s, id),
      fingerprint = JSON.stringify(input);
    if (c.busy) throw new ConflictException("Hay otra consulta en curso.");
    if (c.last?.id === input.requestId) {
      if (c.last.fingerprint !== fingerprint)
        throw new ConflictException("Ese intento corresponde a otra consulta.");
      return this.present(s, c);
    }
    if (input.version !== c.version)
      throw new ConflictException(
        "La conversación cambió. Abrí una nueva consulta.",
      );
    c.busy = true;
    try {
      const next: Conversation = {
        ...c,
        state: structuredClone(c.state),
        version: c.version + 1,
      };
      const response = await this.repository.read(s, async (connection) => {
        let state = next.state,
          message: string | undefined;
        const invalid = () => {
          throw new BadRequestException(
            "Esta opción no corresponde al paso actual.",
          );
        };
        switch (input.action) {
          case "menu":
          case "again":
            next.state = menu();
            break;
          case "exit":
            next.state = { ...menu(), step: "ended" };
            break;
          case "products":
          case "clients":
            if (state.step !== "menu") invalid();
            next.state = { ...menu(), step: input.action };
            break;
          case "price":
          case "stock":
            if (state.step !== "products") invalid();
            next.state = {
              ...menu(),
              kind: input.action,
              step: "await-product",
            };
            break;
          case "information":
          case "account":
            if (state.step !== "clients") invalid();
            next.state = {
              ...menu(),
              kind: input.action,
              step: "await-client",
            };
            break;
          case "back": {
            const step =
              state.step === "await-product"
                ? "products"
                : state.step === "await-client"
                  ? "clients"
                  : state.step === "select-client"
                    ? "await-client"
                    : state.step === "result"
                      ? state.productCode
                        ? "await-product"
                        : "await-client"
                      : "menu";
            next.state = {
              ...menu(),
              step,
              kind: step.startsWith("await") ? state.kind : null,
            };
            break;
          }
          case "search":
            if (state.step === "await-product") {
              if (input.searchBy || input.value!.length > 20)
                throw new BadRequestException(
                  "Ingresá un código de hasta 20 caracteres.",
                );
              if (await this.repository.product(connection, input.value!)) {
                state.productCode = input.value;
                state.step = "result";
              } else
                message =
                  "No encontré ese código. Revisalo e intentá de nuevo.";
            } else if (state.step === "await-client") {
              if (!input.searchBy)
                throw new BadRequestException("Elegí CUIT o nombre.");
              state.searchBy = input.searchBy;
              state.search =
                input.searchBy === "cuit"
                  ? normalizeCuit(input.value!)
                  : input.value!;
              state.page = 1;
              const matches = await this.repository.findClients(
                connection,
                state.search,
                state.searchBy,
                1,
              );
              if (!matches.total)
                message =
                  "No encontré clientes. Revisá el CUIT o probá con el nombre.";
              else if (state.searchBy === "cuit" && matches.total === 1) {
                state.clientId = matches.items[0]!.id;
                state.step = "result";
              } else state.step = "select-client";
            } else invalid();
            break;
          case "select":
            if (state.step === "await-client") {
              if (input.value === undefined || !input.searchBy) invalid();
              const value =
                input.searchBy === "cuit" && input.value
                  ? normalizeCuit(input.value)
                  : input.value!;
              const choices = await this.repository.suggestions(
                connection,
                false,
                value,
                input.searchBy,
              );
              if (!choices.some((choice) => choice.id === input.id))
                throw new BadRequestException(
                  "Las coincidencias cambiaron. Volvé a buscar al cliente.",
                );
              state.clientId = input.id;
              state.step = "result";
              break;
            }
            if (
              state.step !== "select-client" ||
              !state.allowedIds.includes(input.id!)
            )
              invalid();
            state.clientId = input.id;
            state.step = "result";
            break;
          case "page":
            if (state.step !== "select-client") invalid();
            state.page = input.page!;
            break;
        }
        return this.view(connection, next, message);
      });
      c.state = next.state;
      c.version = next.version;
      c.last = { id: input.requestId, fingerprint };
      return response;
    } finally {
      c.busy = false;
    }
  }
  async detail(
    s: AuthSession,
    id: string,
    version: number,
    page: number,
  ): Promise<AssistantDetail> {
    const c = this.get(s, id);
    if (c.busy || c.version !== version || c.state.step !== "result")
      throw new ConflictException("La consulta cambió. Volvé al asistente.");
    const state = structuredClone(c.state);
    return this.repository.read(s, async (connection) => ({
      asOf: new Date().toISOString(),
      result: await this.result(connection, state),
      ...(state.kind === "account"
        ? {
            movements: await this.repository.movements(
              connection,
              state.clientId!,
              page,
            ),
          }
        : {}),
    }));
  }
  async suggestions(s: AuthSession, id: string, raw: Record<string, unknown>) {
    const q = suggestionQuery(raw),
      c = this.get(s, id);
    if (
      c.busy ||
      c.version !== q.version ||
      !["await-product", "await-client"].includes(c.state.step)
    )
      throw new ConflictException("La consulta cambió. Volvé al buscador.");
    const product = c.state.step === "await-product";
    if (!product && !q.searchBy)
      throw new BadRequestException("Elegí CUIT o nombre.");
    const value =
      !product && q.searchBy === "cuit" && q.value
        ? normalizeCuit(q.value)
        : q.value;
    return this.repository.read(s, async (connection) => ({
      items: await this.repository.suggestions(
        connection,
        product,
        value,
        q.searchBy,
      ),
      limit: 8,
    }));
  }
}
