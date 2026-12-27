// #==========# MÓDULO PRODUCTOS Y STOCK #==========#
import { Module } from "@nestjs/common";
import { DatabaseModule } from "../database/database.module.js";
import { AdministrationModule } from "../administration/administration.module.js";
import {
  ProductsController,
  BrandsController,
  StockController,
} from "./products.controller.js";
import { ProductsConfig } from "./products.config.js";
import { ProductsRepository } from "./products.repository.js";
import { ProductsService } from "./products.service.js";

@Module({
  imports: [DatabaseModule, AdministrationModule],
  controllers: [ProductsController, BrandsController, StockController],
  providers: [ProductsConfig, ProductsRepository, ProductsService],
  exports: [ProductsConfig, ProductsRepository],
})
export class ProductsModule {}
