import { Module } from "@nestjs/common";
import { DatabaseModule } from "../database/database.module.js";
import { AdministrationModule } from "../administration/administration.module.js";
import { ProductsConfig } from "../products/products.config.js";
import { ReportsRepository } from "./reports.repository.js";
import { ReportsService } from "./reports.service.js";
import { ReportsController } from "./reports.controller.js";
@Module({
  imports: [DatabaseModule, AdministrationModule],
  controllers: [ReportsController],
  providers: [ReportsRepository, ReportsService, ProductsConfig],
})
export class ReportsModule {}
