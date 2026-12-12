import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsOptional,
  IsString,
  ValidateNested,
} from 'class-validator';
import { CreateGiftKitItemHttpDto } from './create-gift-kit.http-dto';

export class UpdateGiftKitHttpDto {
  @ApiPropertyOptional({ example: 'Kit Laptop Gamer' })
  @IsOptional()
  @IsString()
  name?: string;

  @ApiPropertyOptional({ example: 'Mochila + Mouse RGB', nullable: true })
  @IsOptional()
  @IsString()
  description?: string | null;

  @ApiPropertyOptional({ example: true })
  @IsOptional()
  @IsBoolean()
  active?: boolean;

  @ApiPropertyOptional({ type: [CreateGiftKitItemHttpDto], minItems: 1 })
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1, { message: 'El kit debe incluir al menos un producto' })
  @ValidateNested({ each: true })
  @Type(() => CreateGiftKitItemHttpDto)
  items?: CreateGiftKitItemHttpDto[];
}
