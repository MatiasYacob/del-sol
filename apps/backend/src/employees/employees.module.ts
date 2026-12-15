// #==========# MÓDULO DE EMPLEADOS #==========#
import { Module } from "@nestjs/common";
import { AdministrationModule } from "../administration/administration.module.js";
import { EmployeesController } from "./employees.controller.js";
import { EmployeesService } from "./employees.service.js";
@Module({
  imports: [AdministrationModule],
  controllers: [EmployeesController],
  providers: [EmployeesService],
})
export class EmployeesModule {}
