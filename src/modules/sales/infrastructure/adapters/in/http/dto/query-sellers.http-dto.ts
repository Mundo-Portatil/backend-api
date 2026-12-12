import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsUUID } from 'class-validator';

export class QuerySellersHttpDto {
  @ApiPropertyOptional({
    description: 'Filtrar vendedores asignados a una ubicación específica',
  })
  @IsUUID('4')
  @IsOptional()
  locationId?: string;
}
