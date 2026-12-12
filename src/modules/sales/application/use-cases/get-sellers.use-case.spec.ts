import { jest } from '@jest/globals';
import { GetSellersUseCase } from './get-sellers.use-case';
import { UserEntity } from '../../../users/domain/entities/user.entity';

describe('GetSellersUseCase', () => {
  let useCase: GetSellersUseCase;
  let mockUserRepo: any;

  beforeEach(() => {
    mockUserRepo = {
      findAll: jest.fn<any>(),
    };
    useCase = new GetSellersUseCase(mockUserRepo);
  });

  it('retorna solo usuarios activos con rol VENDEDOR, ENCARGADO_ALMACEN o ADMIN ordenados alfabéticamente', async () => {
    mockUserRepo.findAll.mockResolvedValue([
      new UserEntity('u1', 't@mp.pe', 'Técnico Uno', 'h', 'TECNICO', true, new Date(), new Date(), 'loc-1', 'Puesto 102'),
      new UserEntity('u2', 'v2@mp.pe', 'Zulema Vendedora', 'h', 'VENDEDOR', true, new Date(), new Date(), 'loc-1', 'Puesto 102'),
      new UserEntity('u3', 'v1@mp.pe', 'Ana Vendedora', 'h', 'VENDEDOR', true, new Date(), new Date(), 'loc-2', 'Puesto 105'),
      new UserEntity('u4', 'e@mp.pe', 'Encargado Almacén', 'h', 'ENCARGADO_ALMACEN', true, new Date(), new Date(), 'loc-c', 'Almacén Central'),
      new UserEntity('u5', 'in@mp.pe', 'Inactivo Vendedor', 'h', 'VENDEDOR', false, new Date(), new Date(), 'loc-1', 'Puesto 102'),
    ]);

    const all = await useCase.execute();
    expect(all.map((u) => u.name)).toEqual([
      'Ana Vendedora',
      'Encargado Almacén',
      'Zulema Vendedora',
    ]);

    const byLocation = await useCase.execute('loc-1');
    expect(byLocation.map((u) => u.name)).toEqual(['Zulema Vendedora']);
  });
});
