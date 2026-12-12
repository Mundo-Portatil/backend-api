import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsNotEmpty, IsOptional, IsString, IsUUID } from 'class-validator';
import type { ResolveWarrantyItemCommandDto } from '../../../../../application/dto/resolve-warranty-item-command.dto';

export class ResolveWarrantyItemHttpDto implements ResolveWarrantyItemCommandDto {
  @ApiProperty({ enum: ['REINGRESO_STOCK', 'DE_BAJA'], example: 'REINGRESO_STOCK' })
  @IsIn(['REINGRESO_STOCK', 'DE_BAJA'])
  resolution: 'REINGRESO_STOCK' | 'DE_BAJA';

  @ApiPropertyOptional({
    example: 'ed85bb8e-25e9-42d5-af3d-4b3f5d42e0b7',
    description: 'Obligatorio cuando resolution = REINGRESO_STOCK',
  })
  @IsUUID('4')
  @IsOptional()
  locationId?: string;

  @ApiProperty({
    example: 'Equipo reparado y probado por proveedor, listo para venta',
  })
  @IsString()
  @IsNotEmpty({ message: 'Las notas de resolución son obligatorias' })
  notes: string;
}
