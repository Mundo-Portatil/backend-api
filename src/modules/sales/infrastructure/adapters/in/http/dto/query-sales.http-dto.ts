import { ApiPropertyOptional } from '@nestjs/swagger';
import { ReceiptType, SaleStatus } from '@prisma/client';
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
import type { QuerySalesDto } from '../../../../../application/dto/query-sales.dto';

export class QuerySalesHttpDto implements QuerySalesDto {
  @ApiPropertyOptional({
    description: 'Buscar por comprobante (B001-...), N/S de equipo o documento/nombre del cliente',
  })
  @IsString()
  @IsOptional()
  search?: string;

  @ApiPropertyOptional({ description: 'Filtrar por empresa emisora' })
  @IsUUID('4')
  @IsOptional()
  companyId?: string;

  @ApiPropertyOptional({ description: 'Filtrar por ubicación de venta' })
  @IsUUID('4')
  @IsOptional()
  locationId?: string;

  @ApiPropertyOptional({ description: 'Filtrar por vendedor' })
  @IsUUID('4')
  @IsOptional()
  sellerUserId?: string;

  @ApiPropertyOptional({ enum: ReceiptType })
  @IsEnum(ReceiptType)
  @IsOptional()
  receiptType?: ReceiptType;

  @ApiPropertyOptional({ enum: SaleStatus })
  @IsEnum(SaleStatus)
  @IsOptional()
  status?: SaleStatus;

  @ApiPropertyOptional({ example: '2026-12-01T00:00:00.000Z' })
  @IsDateString()
  @IsOptional()
  startDate?: string;

  @ApiPropertyOptional({ example: '2026-12-31T23:59:59.999Z' })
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
