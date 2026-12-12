import { Inject, Injectable } from '@nestjs/common';
import { GIFT_KIT_REPOSITORY } from '../../domain/ports/out/gift-kit-repository.port';
import type { GiftKitRepositoryPort } from '../../domain/ports/out/gift-kit-repository.port';
import { mapGiftKitToResponse, type GiftKitResponseDto } from '../dto/gift-kit-response.dto';
import type { QueryGiftKitsDto } from '../dto/query-gift-kits.dto';

@Injectable()
export class GetGiftKitsUseCase {
  constructor(
    @Inject(GIFT_KIT_REPOSITORY)
    private readonly giftKitRepository: GiftKitRepositoryPort,
  ) {}

  async execute(query: QueryGiftKitsDto = {}): Promise<GiftKitResponseDto[]> {
    const kits = await this.giftKitRepository.findAll({
      active: query.active,
      search: query.search?.trim() || undefined,
    });

    return kits.map(mapGiftKitToResponse);
  }
}
