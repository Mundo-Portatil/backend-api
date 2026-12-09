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
  IsNotEmpty,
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
  @IsUUID('4')
  @IsOptional()
  catalogId?: string;

  @ApiPropertyOptional({
    example: '10bd5ae0-ad2f-449a-93e3-69bd3f012724',
    description: 'Opcional para desambiguar empresa en productos cuantitativos',
  })
  @IsUUID('4')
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
}

export class CreateSaleHttpDto implements CreateSaleCommandDto {
  @ApiProperty({ enum: ReceiptType, example: 'BOLETA' })
  @IsEnum(ReceiptType)
  receiptType: ReceiptType;

  @ApiPropertyOptional({
    example: '10bd5ae0-ad2f-449a-93e3-69bd3f012724',
    description: 'Obligatorio si la venta solo contiene pases de terceros',
  })
  @IsUUID('4')
  @IsOptional()
  companyId?: string;

  @ApiProperty({ example: '9547ad29-dfdf-493b-a362-56e43835f9b3' })
  @IsUUID('4')
  locationId: string;

  @ApiProperty({ example: 'e7b2c9d0-1234-4a5b-8c9d-0123456789ab' })
  @IsUUID('4')
  sellerUserId: string;

  @ApiProperty({ enum: CustomerDocType, example: 'DNI' })
  @IsEnum(CustomerDocType)
  customerDocType: CustomerDocType;

  @ApiPropertyOptional({ example: '71234567' })
  @IsString()
  @IsOptional()
  customerDocNumber?: string;

  @ApiProperty({ example: 'Juan Pérez Quispe' })
  @IsString()
  @IsNotEmpty({ message: 'El nombre del cliente es obligatorio' })
  customerName: string;

  @ApiPropertyOptional({ example: 'Av. Coronel Mendoza 450, Tacna' })
  @IsString()
  @IsOptional()
  customerAddress?: string;

  @ApiProperty({ enum: PaymentMethod, example: 'EFECTIVO' })
  @IsEnum(PaymentMethod)
  paymentMethod: PaymentMethod;

  @ApiPropertyOptional({ type: [PaymentBreakdownHttpDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => PaymentBreakdownHttpDto)
  @IsOptional()
  paymentBreakdown?: PaymentBreakdownHttpDto[];

  @ApiPropertyOptional({
    example: 'Upgrade con SSD 1TB; RAM original 8GB retirada a almacén.',
  })
  @IsString()
  @IsOptional()
  observation?: string;

  @ApiProperty({ type: [CreateSaleItemHttpDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => CreateSaleItemHttpDto)
  items: CreateSaleItemHttpDto[];
}
