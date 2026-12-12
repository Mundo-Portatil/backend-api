import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { GIFT_KIT_REPOSITORY } from '../../domain/ports/out/gift-kit-repository.port';
import type { GiftKitRepositoryPort } from '../../domain/ports/out/gift-kit-repository.port';
import { mapGiftKitToResponse, type GiftKitResponseDto } from '../dto/gift-kit-response.dto';

@Injectable()
export class GetGiftKitDetailUseCase {
  constructor(
    @Inject(GIFT_KIT_REPOSITORY)
    private readonly giftKitRepository: GiftKitRepositoryPort,
  ) {}

  async execute(id: string): Promise<GiftKitResponseDto> {
    const kit = await this.giftKitRepository.findById(id);
    if (!kit) {
      throw new NotFoundException(`Kit de regalo con ID "${id}" no encontrado`);
    }

    return mapGiftKitToResponse(kit);
  }
}
