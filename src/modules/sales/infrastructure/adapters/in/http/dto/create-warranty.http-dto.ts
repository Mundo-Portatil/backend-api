import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { WarrantyType } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  ValidateNested,
} from 'class-validator';
import type { CreateWarrantyCommandDto } from '../../../../../application/dto/create-warranty-command.dto';
import { CreateSaleHttpDto } from './create-sale.http-dto';

export class CreateWarrantyHttpDto implements CreateWarrantyCommandDto {
  @ApiProperty({ enum: WarrantyType, example: 'DEVOLUCION_DINERO' })
  @IsEnum(WarrantyType)
  type: WarrantyType;

  @ApiProperty({ example: '11111111-2222-4333-8444-555555555555' })
  @IsUUID('4')
  originalSaleId: string;

  @ApiProperty({ example: '110e8400-e29b-41d4-a716-446655440001' })
  @IsUUID('4')
  returnedHardwareItemId: string;

  @ApiProperty({ example: 'Falla en placa madre dentro de los primeros 7 días' })
  @IsString()
  @IsNotEmpty({ message: 'El motivo de la garantía es obligatorio' })
  reason: string;

  @ApiProperty({ example: 'ed85bb8e-25e9-42d5-af3d-4b3f5d42e0b7' })
  @IsUUID('4')
  locationId: string;

  @ApiPropertyOptional({
    type: [String],
    description: 'IDs de otras líneas propias de la boleta original que reingresan a stock',
  })
  @IsArray()
  @IsUUID('4', { each: true })
  @IsOptional()
  restockSaleItemIds?: string[];

  @ApiPropertyOptional({
    type: CreateSaleHttpDto,
    description: 'Obligatorio cuando type = CAMBIO_EQUIPO',
  })
  @ValidateNested()
  @Type(() => CreateSaleHttpDto)
  @IsOptional()
  replacementSale?: CreateSaleHttpDto;
}
