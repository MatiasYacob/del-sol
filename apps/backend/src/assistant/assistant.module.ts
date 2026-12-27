import { Module } from "@nestjs/common";
import { DatabaseModule } from "../database/database.module.js";
import { ProductsModule } from "../products/products.module.js";
import { ClientsModule } from "../clients/clients.module.js";
import { AssistantController } from "./assistant.controller.js";
import { AssistantRepository } from "./assistant.repository.js";
import { AssistantService } from "./assistant.service.js";
@Module({
  imports: [DatabaseModule, ProductsModule, ClientsModule],
  controllers: [AssistantController],
  providers: [AssistantRepository, AssistantService],
})
export class AssistantModule {}
