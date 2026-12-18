import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { WarrantyItemDisposition } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsEnum,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Min,
  ValidateNested,
} from 'class-validator';
import {
  ACTIVE_WARRANTY_TYPES,
  type WarrantyTypeValue,
} from '../../../../../domain/entities/warranty-return.entity';
import type {
  CreateWarrantyCommandDto,
  CreateWarrantyItemCommandDto,
} from '../../../../../application/dto/create-warranty-command.dto';
import { CreateSaleHttpDto } from './create-sale.http-dto';

export class CreateWarrantyItemHttpDto implements CreateWarrantyItemCommandDto {
  @ApiProperty({
    example: '2ebb1af7-04e5-49ca-ac99-219fa5ef78e9',
    description: 'UUID del SaleItem del comprobante original',
  })
  @IsUUID('4', { message: 'El producto seleccionado del comprobante no es válido' })
  saleItemId: string;

  @ApiProperty({ example: 1, default: 1 })
  @IsInt({ message: 'La cantidad a devolver debe ser un número entero' })
  @Min(1, { message: 'La cantidad mínima a devolver es 1' })
  quantity: number;

  @ApiProperty({
    enum: WarrantyItemDisposition,
    example: 'EN_GARANTIA',
    description: 'EN_GARANTIA (producto con falla) o REINGRESO_STOCK (producto sano)',
  })
  @IsEnum(WarrantyItemDisposition, {
    message: 'El destino del producto devuelto no es válido',
  })
  disposition: WarrantyItemDisposition;

  @ApiPropertyOptional({
    example: '110e8400-e29b-41d4-a716-446655440009',
    description:
      'UUID de la unidad serializada de reemplazo (obligatorio en CAMBIO_MISMO_MODELO si es serializado)',
  })
  @IsUUID('4', { message: 'La serie de reemplazo seleccionada no es válida' })
  @IsOptional()
  replacementHardwareItemId?: string;

  @ApiPropertyOptional({
    example: 'ed85bb8e-25e9-42d5-af3d-4b3f5d42e0b7',
    description: 'Sede desde donde sale el producto de reemplazo en CAMBIO_MISMO_MODELO',
  })
  @IsUUID('4', { message: 'La sede de reemplazo seleccionada no es válida' })
  @IsOptional()
  replacementLocationId?: string;

  @ApiPropertyOptional({
    example: '10bd5ae0-ad2f-449a-93e3-69bd3f012724',
    description: 'Empresa del stock de reemplazo en CAMBIO_MISMO_MODELO',
  })
  @IsUUID('4', { message: 'La empresa de reemplazo seleccionada no es válida' })
  @IsOptional()
  replacementCompanyId?: string;
}

export class CreateWarrantyHttpDto implements CreateWarrantyCommandDto {
  @ApiProperty({
    enum: ACTIVE_WARRANTY_TYPES,
    example: 'DEVOLUCION_DINERO',
    description: 'DEVOLUCION_DINERO | CAMBIO_MISMO_MODELO | CAMBIO_OTRO_MODELO',
  })
  @IsIn(ACTIVE_WARRANTY_TYPES, { message: 'La modalidad de garantía no es válida' })
  type: WarrantyTypeValue;

  @ApiProperty({ example: '11111111-2222-4333-8444-555555555555' })
  @IsUUID('4', { message: 'El comprobante original seleccionado no es válido' })
  originalSaleId: string;

  @ApiProperty({ example: 'Falla de encendido dentro del periodo de garantía' })
  @IsString()
  @IsNotEmpty({ message: 'El motivo de la garantía es obligatorio' })
  reason: string;

  @ApiProperty({
    example: 'ed85bb8e-25e9-42d5-af3d-4b3f5d42e0b7',
    description: 'Sede donde se reciben físicamente los productos devueltos',
  })
  @IsUUID('4', { message: 'La sede de recepción seleccionada no es válida' })
  locationId: string;

  @ApiProperty({ type: [CreateWarrantyItemHttpDto] })
  @IsArray({ message: 'Debe enviar la lista de productos a gestionar en garantía' })
  @ArrayMinSize(1, {
    message: 'Seleccione al menos un producto del comprobante para continuar',
  })
  @ValidateNested({ each: true })
  @Type(() => CreateWarrantyItemHttpDto)
  items: CreateWarrantyItemHttpDto[];

  @ApiPropertyOptional({
    type: CreateSaleHttpDto,
    description: 'Obligatorio cuando type = CAMBIO_OTRO_MODELO',
  })
  @ValidateNested()
  @Type(() => CreateSaleHttpDto)
  @IsOptional()
  replacementSale?: CreateSaleHttpDto;
}
