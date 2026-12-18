import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  CustomerDocType,
  PaymentMethod,
  ReceiptType,
} from '@prisma/client';
import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Min,
  ValidateNested,
} from 'class-validator';
import type { SinglePaymentMethodValue } from '../../../../../domain/entities/sale.entity';
import type {
  CreateSaleCommandDto,
  CreateSaleItemCommandDto,
} from '../../../../../application/dto/create-sale-command.dto';

export class PaymentBreakdownHttpDto {
  @ApiProperty({
    enum: ['EFECTIVO', 'TARJETA', 'TRANSFERENCIA', 'YAPE', 'PLIN'],
    example: 'YAPE',
  })
  @IsIn(['EFECTIVO', 'TARJETA', 'TRANSFERENCIA', 'YAPE', 'PLIN'])
  method: SinglePaymentMethodValue;

  @ApiProperty({ example: 1200.0 })
  @IsNumber()
  @Min(0.01)
  amount: number;
}

export class CreateSaleItemHttpDto implements CreateSaleItemCommandDto {
  @ApiPropertyOptional({
    example: false,
    description: 'true si es producto por pase de tienda vecina',
  })
  @IsBoolean()
  @IsOptional()
  isThirdPartyPass?: boolean;

  @ApiPropertyOptional({
    example: 'ed85bb8e-25e9-42d5-af3d-4b3f5d42e0b7',
    description: 'Ubicación física desde donde se descuenta este ítem propio',
  })
  @IsUUID('4')
  @IsOptional()
  sourceLocationId?: string;

  @ApiPropertyOptional({
    example: '110e8400-e29b-41d4-a716-446655440001',
    description: 'UUID del equipo serializado (para productos serializados propios)',
  })
  @IsUUID('4')
  @IsOptional()
  hardwareItemId?: string;

  @ApiPropertyOptional({
    example: '55e45678-e89b-12d3-a456-426614174005',
    description: 'UUID del catálogo (para productos cuantitativos propios)',
  })
  @IsUUID('4', { message: 'El producto seleccionado no es válido' })
  @IsOptional()
  catalogId?: string;

  @ApiPropertyOptional({
    example: '10bd5ae0-ad2f-449a-93e3-69bd3f012724',
    description: 'Opcional para desambiguar empresa en productos cuantitativos',
  })
  @IsUUID('4', { message: 'La empresa seleccionada no es válida' })
  @IsOptional()
  companyId?: string;

  @ApiPropertyOptional({ example: 'Puesto 115 - Galería Bolognesi' })
  @IsString()
  @IsOptional()
  passOriginStore?: string;

  @ApiPropertyOptional({ example: 'Lenovo' })
  @IsString()
  @IsOptional()
  passBrand?: string;

  @ApiPropertyOptional({ example: 'IdeaPad Slim 3 15IAH8' })
  @IsString()
  @IsOptional()
  passModel?: string;

  @ApiPropertyOptional({ example: 'SN-LEN-887766' })
  @IsString()
  @IsOptional()
  serialNumber?: string;

  @ApiPropertyOptional({ example: 1950.0 })
  @IsNumber()
  @Min(0)
  @IsOptional()
  passAgreedCost?: number;

  @ApiPropertyOptional({ example: 1, default: 1 })
  @IsInt()
  @Min(1)
  @IsOptional()
  quantity?: number;

  @ApiProperty({ example: 2450.0 })
  @IsNumber()
  @Min(0)
  unitPrice: number;

  @ApiPropertyOptional({ example: false, default: false })
  @IsBoolean()
  @IsOptional()
  isGift?: boolean;

  @ApiPropertyOptional({
    example: 45.0,
    description: 'Valor referencial unitario obligatorio (> 0) en transferencia gratuita',
  })
  @IsNumber()
  @Min(0)
  @IsOptional()
  referenceUnitValue?: number;
}

export class CreateSaleHttpDto implements CreateSaleCommandDto {
  @ApiProperty({ enum: ReceiptType, example: 'BOLETA' })
  @IsEnum(ReceiptType, { message: 'El tipo de comprobante no es válido' })
  receiptType: ReceiptType;

  @ApiPropertyOptional({
    example: '10bd5ae0-ad2f-449a-93e3-69bd3f012724',
    description: 'Empresa de facturación a nombre de la cual se emite el comprobante',
  })
  @IsUUID('4', { message: 'La empresa de facturación seleccionada no es válida' })
  @IsOptional()
  companyId?: string;

  @ApiProperty({ example: '9547ad29-dfdf-493b-a362-56e43835f9b3' })
  @IsUUID('4', { message: 'La sede seleccionada no es válida' })
  locationId: string;

  @ApiProperty({ example: 'e7b2c9d0-1234-4a5b-8c9d-0123456789ab' })
  @IsUUID('4', { message: 'El vendedor seleccionado no es válido' })
  sellerUserId: string;

  @ApiPropertyOptional({ enum: CustomerDocType, example: 'SIN_DOC', default: 'SIN_DOC' })
  @IsEnum(CustomerDocType, { message: 'El tipo de documento del cliente no es válido' })
  @IsOptional()
  customerDocType?: CustomerDocType;

  @ApiPropertyOptional({ example: '71234567' })
  @IsString({ message: 'El número de documento debe ser texto' })
  @IsOptional()
  customerDocNumber?: string;

  @ApiPropertyOptional({ example: 'Juan Pérez Quispe' })
  @IsString({ message: 'El nombre del cliente debe ser texto' })
  @IsOptional()
  customerName?: string;

  @ApiPropertyOptional({ example: 'Av. Coronel Mendoza 450, Tacna' })
  @IsString({ message: 'La dirección del cliente debe ser texto' })
  @IsOptional()
  customerAddress?: string;

  @ApiProperty({ enum: PaymentMethod, example: 'EFECTIVO' })
  @IsEnum(PaymentMethod, { message: 'El método de pago no es válido' })
  paymentMethod: PaymentMethod;

  @ApiPropertyOptional({ type: [PaymentBreakdownHttpDto] })
  @IsArray({ message: 'El desglose de pago debe ser una lista' })
  @ValidateNested({ each: true })
  @Type(() => PaymentBreakdownHttpDto)
  @IsOptional()
  paymentBreakdown?: PaymentBreakdownHttpDto[];

  @ApiPropertyOptional({
    example: 'Upgrade con SSD 1TB; RAM original 8GB retirada a almacén.',
  })
  @IsString({ message: 'La observación debe ser texto' })
  @IsOptional()
  observation?: string;

  @ApiPropertyOptional({
    example: false,
    description: 'true para comprobante de transferencia gratuita (S/ 0.00)',
  })
  @IsBoolean()
  @IsOptional()
  isFreeTransfer?: boolean;

  @ApiPropertyOptional({
    example:
      'TRANSFERENCIA GRATUITA DE UN BIEN Y/O SERVICIO PRESTADO GRATUITAMENTE',
  })
  @IsString()
  @IsOptional()
  freeTransferLegend?: string;

  @ApiPropertyOptional({
    example: '8c4e4f50-8fef-4b08-9590-59469407fe12',
    description: 'UUID del comprobante original referenciado en transferencia gratuita',
  })
  @IsUUID('4')
  @IsOptional()
  referenceSaleId?: string;

  @ApiProperty({ type: [CreateSaleItemHttpDto] })
  @IsArray({ message: 'Los productos de la venta deben enviarse como una lista' })
  @ArrayMinSize(1, { message: 'Agrega al menos un producto a la venta' })
  @ValidateNested({ each: true })
  @Type(() => CreateSaleItemHttpDto)
  items: CreateSaleItemHttpDto[];
}
