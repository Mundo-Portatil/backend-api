import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Min,
  ValidateNested,
} from 'class-validator';

export class CreateGiftKitItemHttpDto {
  @ApiProperty({ example: '99e45678-e89b-12d3-a456-426614174002' })
  @IsUUID('4', { message: 'El identificador del producto no es válido' })
  catalogId!: string;

  @ApiProperty({ example: 1, minimum: 1 })
  @Type(() => Number)
  @IsInt({ message: 'La cantidad debe ser un número entero' })
  @Min(1, { message: 'La cantidad mínima es 1' })
  quantity!: number;
}

export class CreateGiftKitHttpDto {
  @ApiProperty({ example: 'Kit Laptop Básico' })
  @IsString({ message: 'El nombre del kit debe ser texto' })
  @IsNotEmpty({ message: 'El nombre del kit es obligatorio' })
  name!: string;

  @ApiPropertyOptional({ example: 'Funda 15.6" + Mouse inalámbrico', nullable: true })
  @IsOptional()
  @IsString({ message: 'La descripción debe ser texto' })
  description?: string | null;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean({ message: 'El estado activo debe ser verdadero o falso' })
  active?: boolean;

  @ApiProperty({ type: [CreateGiftKitItemHttpDto], minItems: 1 })
  @IsArray({ message: 'Los productos del kit deben enviarse como una lista' })
  @ArrayMinSize(1, { message: 'El kit debe incluir al menos un producto' })
  @ValidateNested({ each: true })
  @Type(() => CreateGiftKitItemHttpDto)
  items!: CreateGiftKitItemHttpDto[];
}
