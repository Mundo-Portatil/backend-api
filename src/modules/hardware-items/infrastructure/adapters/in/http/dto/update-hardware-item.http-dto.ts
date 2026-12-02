import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsNumber, IsOptional, IsString, IsUUID, Min, ValidateIf } from 'class-validator';
import { ItemStatus } from '@prisma/client';
import type { UpdateHardwareItemCommandDto } from '../../../../../application/use-cases/update-hardware-item.use-case';
import type { ItemStatusType } from '../../../../../domain/entities/hardware-item.entity';

export class UpdateHardwareItemHttpDto implements UpdateHardwareItemCommandDto {
  @ApiPropertyOptional({ example: 'SN-ACER-99881-FIX', description: 'Número de serie corregido (único global)' })
  @IsString()
  @IsOptional()
  serialNumber?: string;

  @ApiPropertyOptional({ example: '10bd5ae0-ad2f-449a-93e3-69bd3f012724', description: 'UUID de la empresa facturadora' })
  @IsUUID('4')
  @IsOptional()
  companyId?: string;

  @ApiPropertyOptional({ example: '123e4567-e89b-12d3-a456-426614174000', description: 'Nueva ubicación física' })
  @IsUUID('4')
  @IsOptional()
  locationId?: string;

  @ApiPropertyOptional({ example: 'Plata', nullable: true, description: 'Color o variante estética (enviar null para limpiar)' })
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @IsOptional()
  color?: string | null;

  @ApiPropertyOptional({ example: 160.0, nullable: true, description: 'Costo actualizado' })
  @ValidateIf((_, value) => value !== null)
  @IsNumber()
  @Min(0)
  @IsOptional()
  costPrice?: number | null;

  @ApiPropertyOptional({ example: 240.0, nullable: true, description: 'Precio de venta al público' })
  @ValidateIf((_, value) => value !== null)
  @IsNumber()
  @Min(0)
  @IsOptional()
  salePrice?: number | null;

  @ApiPropertyOptional({ enum: ItemStatus, description: 'Nuevo estado operativo' })
  @IsEnum(ItemStatus)
  @IsOptional()
  status?: ItemStatusType;
}
