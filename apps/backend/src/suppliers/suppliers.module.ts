// #==========# MÓDULO DE PROVEEDORES Y OBLIGACIONES #==========#
import { Module } from "@nestjs/common";
import { DatabaseModule } from "../database/database.module.js";
import { AdministrationModule } from "../administration/administration.module.js";
import { SuppliersController } from "./suppliers.controller.js";
import { SuppliersRepository } from "./suppliers.repository.js";
@Module({
  imports: [DatabaseModule, AdministrationModule],
  controllers: [SuppliersController],
  providers: [SuppliersRepository],
})
export class SuppliersModule {}
