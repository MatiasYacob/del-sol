import { Module } from "@nestjs/common";
import { DatabaseModule } from "../database/database.module.js";
import { AdministrationModule } from "../administration/administration.module.js";
import { BackupsService } from "./backups.service.js";
import { BackupsController } from "./backups.controller.js";
@Module({
  imports: [DatabaseModule, AdministrationModule],
  providers: [BackupsService],
  controllers: [BackupsController],
})
export class BackupsModule {}
