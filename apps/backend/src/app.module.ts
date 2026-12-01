import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { EncryptionModule } from './common/encryption/encryption.module.js';
import { envValidationSchema } from './config/env.validation.js';
import { typeOrmConfigFactory } from './config/typeorm.config.js';
import { AuthModule } from './modules/auth/auth.module.js';
import { AuditLogModule } from './modules/audit-log/audit-log.module.js';
import { CatalogsModule } from './modules/catalogs/catalogs.module.js';
import { CompaniesModule } from './modules/companies/companies.module.js';
import { CyclesModule } from './modules/cycles/cycles.module.js';
import { DashboardModule } from './modules/dashboard/dashboard.module.js';
import { EmailModule } from './modules/email/email.module.js';
import { FarmsModule } from './modules/farms/farms.module.js';
import { FileStorageModule } from './modules/file-storage/file-storage.module.js';
import { FishStockModule } from './modules/fish-stock/fish-stock.module.js';
import { HealthModule } from './modules/health/health.module.js';
import { InventoryModule } from './modules/inventory/inventory.module.js';
import { MembershipsModule } from './modules/memberships/memberships.module.js';
import { TransactionsModule } from './modules/transactions/transactions.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      validationSchema: envValidationSchema,
    }),
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: typeOrmConfigFactory,
    }),
    EncryptionModule,
    AuditLogModule,
    EmailModule,
    FileStorageModule,
    AuthModule,
    MembershipsModule,
    CompaniesModule,
    FarmsModule,
    CyclesModule,
    CatalogsModule,
    InventoryModule,
    FishStockModule,
    TransactionsModule,
    DashboardModule,
    HealthModule,
  ],
})
export class AppModule {}
