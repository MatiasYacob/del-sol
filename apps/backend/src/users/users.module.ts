// #==========# MÓDULO DE USUARIOS Y CATÁLOGO DE ROLES #==========#
import { Module } from "@nestjs/common";
import { AdministrationModule } from "../administration/administration.module.js";
import { UsersController, RolesController } from "./users.controller.js";
import { UsersService } from "./users.service.js";
@Module({
  imports: [AdministrationModule],
  controllers: [UsersController, RolesController],
  providers: [UsersService],
})
export class UsersModule {}
