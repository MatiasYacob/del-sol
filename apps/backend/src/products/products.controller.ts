// #==========# RUTAS PROTEGIDAS DEL CATÁLOGO Y EXISTENCIAS #==========#
import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseInterceptors,
} from "@nestjs/common";
import {
  ApiBody,
  ApiCookieAuth,
  ApiHeader,
  ApiOperation,
  ApiQuery,
  ApiTags,
} from "@nestjs/swagger";
import { Roles } from "../auth/roles.js";
import type { AuthRequest } from "../auth/auth.guard.js";
import { AdministrationNoStoreInterceptor } from "../administration/no-store.interceptor.js";
import { PRODUCT_ROLES } from "./products.validation.js";
import { ProductsService } from "./products.service.js";
import {
  BrandBody,
  MinimumBody,
  MovementBody,
  ProductBody,
  ProductStatusBody,
} from "./products.api-models.js";

@ApiTags("Productos")
@ApiCookieAuth()
@Roles(...PRODUCT_ROLES)
@UseInterceptors(AdministrationNoStoreInterceptor)
@Controller("productos")
export class ProductsController {
  constructor(private readonly products: ProductsService) {}
  @Get("opciones")
  @ApiOperation({ summary: "Locales habilitados para stock" })
  options() {
    return this.products.options();
  }
  @Get()
  @ApiOperation({
    summary: "Catálogo paginado; precios como cadenas decimales exactas",
  })
  @ApiQuery({ name: "search", required: false })
  @ApiQuery({ name: "brand", required: false })
  @ApiQuery({ name: "brandId", required: false })
  @ApiQuery({ name: "active", required: false, enum: ["true", "false", "all"] })
  @ApiQuery({ name: "page", required: false })
  @ApiQuery({ name: "pageSize", required: false })
  list(@Query() query: Record<string, unknown>) {
    return this.products.list(query);
  }
  @Get(":id")
  @ApiOperation({ summary: "Consultar producto original y su estado técnico" })
  get(@Param("id") id: string) {
    return this.products.get(id);
  }
  @Post()
  @ApiHeader({ name: "X-CSRF-Token", required: true })
  @ApiBody({ type: ProductBody })
  @ApiOperation({
    summary:
      "Crear producto activo y stock inicial cero en los locales configurados",
  })
  create(@Req() req: AuthRequest, @Body() body: unknown) {
    return this.products.save(req.auth.user.id, body);
  }
  @Patch(":id")
  @ApiHeader({ name: "X-CSRF-Token", required: true })
  @ApiBody({ type: ProductBody })
  @ApiOperation({ summary: "Editar datos y precios; no modifica existencias" })
  update(
    @Req() req: AuthRequest,
    @Param("id") id: string,
    @Body() body: unknown,
  ) {
    return this.products.save(req.auth.user.id, body, id);
  }
  @Patch(":id/status")
  @ApiHeader({ name: "X-CSRF-Token", required: true })
  @ApiBody({ type: ProductStatusBody })
  @ApiOperation({
    summary: "Activar o dar de baja; rechaza la baja con existencias",
  })
  status(
    @Req() req: AuthRequest,
    @Param("id") id: string,
    @Body() body: unknown,
  ) {
    return this.products.status(req.auth.user.id, id, body);
  }
}

@ApiTags("Marcas")
@ApiCookieAuth()
@Roles(...PRODUCT_ROLES)
@UseInterceptors(AdministrationNoStoreInterceptor)
@Controller("marcas")
export class BrandsController {
  constructor(private readonly products: ProductsService) {}
  @Get()
  @ApiQuery({ name: "search", required: false })
  @ApiQuery({ name: "page", required: false })
  @ApiQuery({ name: "pageSize", required: false })
  @ApiOperation({ summary: "Buscar marcas con paginación" })
  list(@Query() query: Record<string, unknown>) {
    return this.products.brands(query);
  }
  @Post()
  @ApiHeader({ name: "X-CSRF-Token", required: true })
  @ApiBody({ type: BrandBody })
  @ApiOperation({ summary: "Crear marca del modelo original" })
  create(@Req() req: AuthRequest, @Body() body: unknown) {
    return this.products.saveBrand(req.auth.user.id, body);
  }
  @Patch(":id")
  @ApiHeader({ name: "X-CSRF-Token", required: true })
  @ApiBody({ type: BrandBody })
  @ApiOperation({
    summary: "Editar descripción de marca; no elimina productos",
  })
  update(
    @Req() req: AuthRequest,
    @Param("id") id: string,
    @Body() body: unknown,
  ) {
    return this.products.saveBrand(req.auth.user.id, body, id);
  }
}

@ApiTags("Stock")
@ApiCookieAuth()
@Roles(...PRODUCT_ROLES)
@UseInterceptors(AdministrationNoStoreInterceptor)
@Controller("stock")
export class StockController {
  constructor(private readonly products: ProductsService) {}
  @Get()
  @ApiOperation({
    summary:
      "Existencias por producto y local, con filtros de mínimo y agotados",
  })
  @ApiQuery({ name: "search", required: false })
  @ApiQuery({ name: "local", required: false })
  @ApiQuery({ name: "level", required: false, enum: ["all", "low", "out"] })
  @ApiQuery({ name: "active", required: false, enum: ["true", "false", "all"] })
  @ApiQuery({ name: "page", required: false })
  @ApiQuery({ name: "pageSize", required: false })
  list(@Query() query: Record<string, unknown>) {
    return this.products.stocks(query);
  }
  @Get("movimientos")
  @ApiOperation({
    summary:
      "Historial exclusivo de stock; fechas inclusivas en Argentina UTC-03",
  })
  @ApiQuery({ name: "search", required: false })
  @ApiQuery({ name: "user", required: false })
  @ApiQuery({ name: "local", required: false })
  @ApiQuery({ name: "from", required: false })
  @ApiQuery({ name: "to", required: false })
  @ApiQuery({
    name: "action",
    required: false,
    enum: ["ingreso", "egreso", "editar"],
  })
  @ApiQuery({ name: "page", required: false })
  @ApiQuery({ name: "pageSize", required: false })
  movements(@Query() query: Record<string, unknown>) {
    return this.products.movements(query);
  }
  @Post("movimientos")
  @ApiHeader({ name: "X-CSRF-Token", required: true })
  @ApiBody({ type: MovementBody })
  @ApiOperation({
    summary:
      "Ingreso/egreso transaccional con motivo y reintento idempotente por actor y UUID",
  })
  move(@Req() req: AuthRequest, @Body() body: unknown) {
    return this.products.move(req.auth.user.id, body);
  }
  @Patch(":id/minimo")
  @ApiHeader({ name: "X-CSRF-Token", required: true })
  @ApiBody({ type: MinimumBody })
  @ApiOperation({
    summary: "Modificar mínimo del registro Stock_Producto; conserva el saldo",
  })
  minimum(
    @Req() req: AuthRequest,
    @Param("id") id: string,
    @Body() body: unknown,
  ) {
    return this.products.minimum(req.auth.user.id, id, body);
  }
}
