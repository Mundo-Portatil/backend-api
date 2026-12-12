import { Module } from '@nestjs/common';
import { CatalogModule } from '../catalog/catalog.module';
import { CreateGiftKitUseCase } from './application/use-cases/create-gift-kit.use-case';
import { GetGiftKitDetailUseCase } from './application/use-cases/get-gift-kit-detail.use-case';
import { GetGiftKitsUseCase } from './application/use-cases/get-gift-kits.use-case';
import { UpdateGiftKitUseCase } from './application/use-cases/update-gift-kit.use-case';
import { GIFT_KIT_REPOSITORY } from './domain/ports/out/gift-kit-repository.port';
import { GiftKitsController } from './infrastructure/adapters/in/http/gift-kits.controller';
import { PrismaGiftKitRepository } from './infrastructure/adapters/out/persistence/prisma-gift-kit.repository';

@Module({
  imports: [CatalogModule],
  controllers: [GiftKitsController],
  providers: [
    CreateGiftKitUseCase,
    GetGiftKitsUseCase,
    GetGiftKitDetailUseCase,
    UpdateGiftKitUseCase,
    {
      provide: GIFT_KIT_REPOSITORY,
      useClass: PrismaGiftKitRepository,
    },
  ],
  exports: [
    GIFT_KIT_REPOSITORY,
    CreateGiftKitUseCase,
    GetGiftKitsUseCase,
    GetGiftKitDetailUseCase,
    UpdateGiftKitUseCase,
  ],
})
export class GiftKitsModule {}
