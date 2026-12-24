import { Module } from "@nestjs/common";
import { DatabaseModule } from "../database/database.module.js";
import { ClientsModule } from "../clients/clients.module.js";
import { AdministrationModule } from "../administration/administration.module.js";
import { ProductsConfig } from "../products/products.config.js";
import { QuotesRepository } from "./quotes.repository.js";
import { QuotesController } from "./quotes.controller.js";
@Module({
  imports: [DatabaseModule, ClientsModule, AdministrationModule],
  providers: [QuotesRepository, ProductsConfig],
  controllers: [QuotesController],
})
export class QuotesModule {}
