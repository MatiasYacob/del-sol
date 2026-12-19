// #==========# MÓDULO CLIENTES Y CUENTAS CORRIENTES #==========#
import { Module } from "@nestjs/common";
import { DatabaseModule } from "../database/database.module.js";
import { AdministrationModule } from "../administration/administration.module.js";
import {
  ClientsController,
  ZonesController,
  SubzonesController,
} from "./clients.controller.js";
import { ClientsRepository } from "./clients.repository.js";
import { MovementCorrectionsService } from "./movement-corrections.service.js";
import { ClientsService } from "./clients.service.js";
@Module({
  imports: [DatabaseModule, AdministrationModule],
  controllers: [ClientsController, ZonesController, SubzonesController],
  exports: [ClientsRepository],
  providers: [ClientsRepository, ClientsService, MovementCorrectionsService],
})
export class ClientsModule {}
