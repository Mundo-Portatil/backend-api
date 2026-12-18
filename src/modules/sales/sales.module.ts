import { Module } from '@nestjs/common';
import { CatalogModule } from '../catalog/catalog.module';
import { CompaniesModule } from '../companies/companies.module';
import { HardwareItemsModule } from '../hardware-items/hardware-items.module';
import { LocationsModule } from '../locations/locations.module';
import { QuantityStockModule } from '../quantity-stock/quantity-stock.module';
import { UsersModule } from '../users/users.module';
import { CREDIT_NOTE_REPOSITORY } from './domain/ports/out/credit-note-repository.port';
import { SALE_REPOSITORY } from './domain/ports/out/sale-repository.port';
import { WARRANTY_REPOSITORY } from './domain/ports/out/warranty-repository.port';
import { WARRANTY_CODE_GENERATOR } from './domain/ports/out/warranty-code-generator.port';
import {
  SALES_RULES_CONFIG,
  defaultSalesRulesConfig,
} from './domain/config/sales-rules.config';
import { PrismaCreditNoteRepository } from './infrastructure/adapters/out/persistence/prisma-credit-note.repository';
import { PrismaSaleRepository } from './infrastructure/adapters/out/persistence/prisma-sale.repository';
import { PrismaWarrantyRepository } from './infrastructure/adapters/out/persistence/prisma-warranty.repository';
import { CryptoWarrantyCodeGeneratorAdapter } from './infrastructure/adapters/out/generators/crypto-warranty-code-generator.adapter';
import { CreateSaleUseCase } from './application/use-cases/create-sale.use-case';
import { GetSalesConfigUseCase } from './application/use-cases/get-sales-config.use-case';
import { GetSalesUseCase } from './application/use-cases/get-sales.use-case';
import { GetSaleDetailUseCase } from './application/use-cases/get-sale-detail.use-case';
import { GetSaleReceiptUseCase } from './application/use-cases/get-sale-receipt.use-case';
import { GetThirdPartyPassesUseCase } from './application/use-cases/get-third-party-passes.use-case';
import { PayThirdPartyPassUseCase } from './application/use-cases/pay-third-party-pass.use-case';
import { CreateWarrantyUseCase } from './application/use-cases/create-warranty.use-case';
import { GetWarrantiesUseCase } from './application/use-cases/get-warranties.use-case';
import { GetWarrantyActUseCase } from './application/use-cases/get-warranty-act.use-case';
import { GetPendingWarrantyItemsUseCase } from './application/use-cases/get-pending-warranty-items.use-case';
import { ResolveWarrantyItemUseCase } from './application/use-cases/resolve-warranty-item.use-case';
import { ResolveDirectWarrantyItemUseCase } from './application/use-cases/resolve-direct-warranty-item.use-case';
import { GetCreditNotesUseCase } from './application/use-cases/get-credit-notes.use-case';
import { GetCreditNoteReceiptUseCase } from './application/use-cases/get-credit-note-receipt.use-case';
import { GetSellersUseCase } from './application/use-cases/get-sellers.use-case';
import { SalesController } from './infrastructure/adapters/in/http/sales.controller';

@Module({
  imports: [
    LocationsModule,
    CompaniesModule,
    UsersModule,
    CatalogModule,
    HardwareItemsModule,
    QuantityStockModule,
  ],
  controllers: [SalesController],
  providers: [
    CreateSaleUseCase,
    GetSalesConfigUseCase,
    GetSalesUseCase,
    GetSaleDetailUseCase,
    GetSaleReceiptUseCase,
    GetThirdPartyPassesUseCase,
    PayThirdPartyPassUseCase,
    CreateWarrantyUseCase,
    GetWarrantiesUseCase,
    GetWarrantyActUseCase,
    GetPendingWarrantyItemsUseCase,
    ResolveWarrantyItemUseCase,
    ResolveDirectWarrantyItemUseCase,
    GetCreditNotesUseCase,
    GetCreditNoteReceiptUseCase,
    GetSellersUseCase,
    {
      provide: SALE_REPOSITORY,
      useClass: PrismaSaleRepository,
    },
    {
      provide: WARRANTY_REPOSITORY,
      useClass: PrismaWarrantyRepository,
    },
    {
      provide: CREDIT_NOTE_REPOSITORY,
      useClass: PrismaCreditNoteRepository,
    },
    {
      provide: WARRANTY_CODE_GENERATOR,
      useClass: CryptoWarrantyCodeGeneratorAdapter,
    },
    {
      provide: SALES_RULES_CONFIG,
      useValue: defaultSalesRulesConfig,
    },
  ],
  exports: [
    SALE_REPOSITORY,
    WARRANTY_REPOSITORY,
    CREDIT_NOTE_REPOSITORY,
    CreateSaleUseCase,
    GetSalesUseCase,
    GetSaleDetailUseCase,
    GetSaleReceiptUseCase,
  ],
})
export class SalesModule {}
