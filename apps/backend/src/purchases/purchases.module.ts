import { Module } from "@nestjs/common";
import { DatabaseModule } from "../database/database.module.js";
import { AdministrationModule } from "../administration/administration.module.js";
import { PurchasesController } from "./purchases.controller.js";
import { PurchasesRepository } from "./purchases.repository.js";
import { ProductsConfig } from "../products/products.config.js";
@Module({
  imports: [DatabaseModule, AdministrationModule],
  controllers: [PurchasesController],
  providers: [PurchasesRepository, ProductsConfig],
})
export class PurchasesModule {}
