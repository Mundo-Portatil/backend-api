import { ApiPropertyOptional } from '@nestjs/swagger';
import { CreditNoteReasonCode } from '@prisma/client';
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
import type { QueryCreditNotesDto } from '../../../../../application/dto/query-credit-notes.dto';

export class QueryCreditNotesHttpDto implements QueryCreditNotesDto {
  @ApiPropertyOptional({ description: 'Filtrar por empresa emisora' })
  @IsUUID('4')
  @IsOptional()
  companyId?: string;

  @ApiPropertyOptional({ description: 'Filtrar por comprobante original modificado' })
  @IsUUID('4')
  @IsOptional()
  originalSaleId?: string;

  @ApiPropertyOptional({ enum: CreditNoteReasonCode })
  @IsEnum(CreditNoteReasonCode)
  @IsOptional()
  reasonCode?: CreditNoteReasonCode;

  @ApiPropertyOptional({
    description: 'Buscar por BC01-/FC01-, comprobante original, cliente o código GAR-',
  })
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
