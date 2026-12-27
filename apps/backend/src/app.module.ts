import { ReportsModule } from "./reports/reports.module.js";
import { BackupsModule } from "./backups/backups.module.js";
import { AssistantModule } from "./assistant/assistant.module.js";
import { QuotesModule } from "./quotes/quotes.module.js";
import { PurchasesModule } from "./purchases/purchases.module.js";
import { SuppliersModule } from "./suppliers/suppliers.module.js";
// #==========# IMPORTACIONES #==========#
import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { DatabaseModule } from "./database/database.module.js";
import { HealthModule } from "./health/health.module.js";
import { AuthModule } from "./auth/auth.module.js";
import { UsersModule } from "./users/users.module.js";
import { EmployeesModule } from "./employees/employees.module.js";
import { AuditModule } from "./audit/audit.module.js";
import { ProductsModule } from "./products/products.module.js";
import { ClientsModule } from "./clients/clients.module.js";

import { SettingsModule } from "./settings/settings.module.js";
import { SalesModule } from "./sales/sales.module.js";

// #==========# MÓDULO PRINCIPAL #==========#
// Carga las variables locales antes de inicializar la conexión y los módulos.
@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    DatabaseModule,
    HealthModule,
    AuthModule,
    UsersModule,
    EmployeesModule,
    AuditModule,
    ProductsModule,
    ClientsModule,
    SalesModule,
    SuppliersModule,
    PurchasesModule,
    QuotesModule,
    ReportsModule,
    SettingsModule,
    BackupsModule,
    AssistantModule,
  ],
})
export class AppModule {}
