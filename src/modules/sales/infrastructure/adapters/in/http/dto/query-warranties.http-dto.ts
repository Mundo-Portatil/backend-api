import { ApiPropertyOptional } from '@nestjs/swagger';
import { WarrantyType } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  IsDateString,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  Min,
} from 'class-validator';
import type { QueryWarrantiesDto } from '../../../../../application/dto/query-warranties.dto';

export class QueryWarrantiesHttpDto implements QueryWarrantiesDto {
  @ApiPropertyOptional({ enum: WarrantyType })
  @IsEnum(WarrantyType)
  @IsOptional()
  type?: WarrantyType;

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
