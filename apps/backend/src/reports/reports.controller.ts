import {
  Controller,
  Get,
  Param,
  Query,
  Req,
  Res,
  UseInterceptors,
} from "@nestjs/common";
import {
  ApiTags,
  ApiCookieAuth,
  ApiOperation,
  ApiQuery,
  ApiProduces,
  ApiParam,
} from "@nestjs/swagger";
import type { Response } from "express";
import { Roles } from "../auth/roles.js";
import type { AuthRequest } from "../auth/auth.guard.js";
import { AdministrationNoStoreInterceptor } from "../administration/no-store.interceptor.js";
import { ReportsService } from "./reports.service.js";
import { REPORT_ROLES, reportKind, reportQuery } from "./reports.validation.js";
@ApiTags("Reportes")
@ApiCookieAuth()
@Roles(...REPORT_ROLES)
@UseInterceptors(AdministrationNoStoreInterceptor)
@Controller("reportes")
export class ReportsController {
  constructor(private readonly reports: ReportsService) {}
  @Get(":kind/excel")
  @ApiOperation({
    summary:
      "Excel de todos los resultados filtrados, con totales y criterio temporal",
  })
  @ApiProduces(
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  )
  async excel(
    @Req() r: AuthRequest,
    @Param("kind") raw: string,
    @Query() query: Record<string, unknown>,
    @Res() response: Response,
  ) {
    const kind = reportKind(raw);
    const buffer = await this.reports.excel(
      r.auth.user.id,
      kind,
      reportQuery(kind, query),
    );
    response.setHeader(
      "Content-Type",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    );
    response.setHeader(
      "Content-Disposition",
      `attachment; filename="reporte-${kind}.xlsx"`,
    );
    response.setHeader("Cache-Control", "no-store");
    response.send(buffer);
  }
  @Get(":kind")
  @ApiOperation({
    summary:
      "Reporte de solo lectura; saldos actuales o documentos vigentes por período",
  })
  @ApiParam({
    name: "kind",
    enum: [
      "ventas",
      "productos",
      "deudas-clientes",
      "deudas-proveedores",
      "stock",
      "compras",
    ],
  })
  @ApiQuery({ name: "search", required: false })
  @ApiQuery({ name: "from", required: false })
  @ApiQuery({ name: "to", required: false })
  @ApiQuery({ name: "local", required: false })
  @ApiQuery({
    name: "mode",
    required: false,
    enum: ["all", "retail", "wholesale"],
  })
  @ApiQuery({ name: "state", required: false })
  @ApiQuery({
    name: "ranking",
    required: false,
    enum: ["top", "bottom", "none"],
  })
  @ApiQuery({ name: "zone", required: false })
  @ApiQuery({ name: "page", required: false })
  @ApiQuery({ name: "pageSize", required: false })
  @ApiQuery({ name: "all", required: false })
  data(
    @Req() r: AuthRequest,
    @Param("kind") raw: string,
    @Query() query: Record<string, unknown>,
  ) {
    const kind = reportKind(raw);
    return this.reports.data(r.auth.user.id, kind, reportQuery(kind, query));
  }
}
