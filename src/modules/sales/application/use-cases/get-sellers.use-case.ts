import { Inject, Injectable } from '@nestjs/common';
import { USER_REPOSITORY } from '../../../users/domain/ports/out/user-repository.port';
import type { UserRepositoryPort } from '../../../users/domain/ports/out/user-repository.port';

export interface SellerOptionDto {
  id: string;
  name: string;
  role: string;
  locationId: string | null;
  locationName: string | null;
}

@Injectable()
export class GetSellersUseCase {
  constructor(
    @Inject(USER_REPOSITORY)
    private readonly userRepository: UserRepositoryPort,
  ) {}

  async execute(locationId?: string): Promise<SellerOptionDto[]> {
    const users = await this.userRepository.findAll();

    return users
      .filter((u) => {
        if (!u.active) return false;
        const isEligibleRole =
          u.role === 'VENDEDOR' ||
          u.role === 'ENCARGADO_ALMACEN' ||
          u.role === 'ADMIN';
        if (!isEligibleRole) return false;
        if (locationId && u.locationId !== locationId) return false;
        return true;
      })
      .sort((a, b) => a.name.localeCompare(b.name, 'es'))
      .map((u) => ({
        id: u.id,
        name: u.name,
        role: u.role,
        locationId: u.locationId,
        locationName: u.locationName,
      }));
  }
}
