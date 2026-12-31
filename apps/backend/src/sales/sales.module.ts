import { Module } from "@nestjs/common";
import { DatabaseModule } from "../database/database.module.js";
import { ClientsModule } from "../clients/clients.module.js";
import { ProductsConfig } from "../products/products.config.js";
import { SalesService } from "./sales.service.js";
import { CommerceService } from "./commerce.service.js";
import { CashDocumentsService } from "./cash-documents.service.js";
import {
  RetailController,
  CashController,
  ReturnsController,
} from "./commerce.controller.js";
import { SalesController } from "./sales.controller.js";
import { RetailCorrectionsService } from "./retail-corrections.service.js";
@Module({
  imports: [DatabaseModule, ClientsModule],
  controllers: [
    SalesController,
    RetailController,
    CashController,
    ReturnsController,
  ],
  providers: [
    SalesService,
    CommerceService,
    CashDocumentsService,
    RetailCorrectionsService,
    ProductsConfig,
  ],
})
export class SalesModule {}
