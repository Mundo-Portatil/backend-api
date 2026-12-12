import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsDateString,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  Min,
} from 'class-validator';
import type { QueryThirdPartyPassesDto } from '../../../../../application/dto/query-third-party-passes.dto';

export class QueryThirdPartyPassesHttpDto implements QueryThirdPartyPassesDto {
  @ApiPropertyOptional({ description: 'Filtrar por estado de pago (true/false)' })
  @IsBoolean()
  @IsOptional()
  @Transform(({ value }) => {
    if (value === 'true' || value === true) return true;
    if (value === 'false' || value === false) return false;
    return value;
  })
  paid?: boolean;

  @ApiPropertyOptional({ description: 'Filtrar por tienda o puesto de origen' })
  @IsString()
  @IsOptional()
  passOriginStore?: string;

  @ApiPropertyOptional({ description: 'Filtrar por UUID de empresa emisora' })
  @IsUUID('4')
  @IsOptional()
  companyId?: string;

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
