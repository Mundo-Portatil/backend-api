import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  Min,
} from 'class-validator';
import type { QueryPendingWarrantyItemsDto } from '../../../../../application/dto/query-pending-warranty-items.dto';

export class QueryPendingWarrantyItemsHttpDto
  implements QueryPendingWarrantyItemsDto
{
  @ApiPropertyOptional({
    enum: ['PENDIENTE', 'REINGRESO_STOCK', 'DE_BAJA'],
    default: 'PENDIENTE',
  })
  @IsIn(['PENDIENTE', 'REINGRESO_STOCK', 'DE_BAJA'])
  @IsOptional()
  resolutionStatus?: 'PENDIENTE' | 'REINGRESO_STOCK' | 'DE_BAJA';

  @ApiPropertyOptional({ description: 'Filtrar por sede actual o de resolución' })
  @IsUUID('4')
  @IsOptional()
  locationId?: string;

  @ApiPropertyOptional({ description: 'Filtrar por empresa' })
  @IsUUID('4')
  @IsOptional()
  companyId?: string;

  @ApiPropertyOptional({
    description: 'Buscar por código GAR-..., comprobante, serie, marca o modelo',
  })
  @IsString()
  @IsOptional()
  search?: string;

  @ApiPropertyOptional({ default: 1 })
  @IsInt()
  @Min(1)
  @IsOptional()
  @Type(() => Number)
  page?: number;

  @ApiPropertyOptional({ default: 20 })
  @IsInt()
  @Min(1)
  @Max(100)
  @IsOptional()
  @Type(() => Number)
  limit?: number;
}
