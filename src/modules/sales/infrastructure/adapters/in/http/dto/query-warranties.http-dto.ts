import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsDateString,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  Min,
} from 'class-validator';
import {
  ACTIVE_WARRANTY_TYPES,
  type WarrantyTypeValue,
} from '../../../../../domain/entities/warranty-return.entity';
import type { QueryWarrantiesDto } from '../../../../../application/dto/query-warranties.dto';

export class QueryWarrantiesHttpDto implements QueryWarrantiesDto {
  @ApiPropertyOptional({ enum: ACTIVE_WARRANTY_TYPES })
  @IsIn(ACTIVE_WARRANTY_TYPES)
  @IsOptional()
  type?: WarrantyTypeValue;

  @ApiPropertyOptional()
  @IsUUID('4')
  @IsOptional()
  locationId?: string;

  @ApiPropertyOptional({ description: 'Buscar por código GAR-..., comprobante o serie' })
  @IsString()
  @IsOptional()
  search?: string;

  @ApiPropertyOptional()
  @IsDateString()
  @IsOptional()
  startDate?: string;

  @ApiPropertyOptional()
  @IsDateString()
  @IsOptional()
  endDate?: string;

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
