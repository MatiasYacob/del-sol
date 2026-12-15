// #==========# ACCESO COMPARTIDO A LAS TABLAS DE IDENTIDAD #==========#
import { Module } from "@nestjs/common";
import { DatabaseModule } from "../database/database.module.js";
import { AdministrationRepository } from "./administration.repository.js";
import { AdministrationNoStoreInterceptor } from "./no-store.interceptor.js";

@Module({
  imports: [DatabaseModule],
  providers: [AdministrationRepository, AdministrationNoStoreInterceptor],
  exports: [AdministrationRepository, AdministrationNoStoreInterceptor],
})
export class AdministrationModule {}
