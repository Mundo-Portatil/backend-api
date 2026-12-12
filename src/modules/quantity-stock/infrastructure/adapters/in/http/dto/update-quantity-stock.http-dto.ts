import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsNumber, IsOptional, IsUUID, Min, ValidateIf } from 'class-validator';
import type { UpdateQuantityStockCommandDto } from '../../../../../application/dto/update-quantity-stock-command.dto';

export class UpdateQuantityStockHttpDto implements UpdateQuantityStockCommandDto {
  @ApiPropertyOptional({
    example: '10bd5ae0-ad2f-449a-93e3-69bd3f012724',
    description: 'Nuevo UUID de empresa facturadora (fusiona atómicamente si ya existe la tupla destino)',
  })
  @IsUUID('4')
  @IsOptional()
  companyId?: string;

  @ApiPropertyOptional({
    example: 25.5,
    nullable: true,
    description: 'Precio único de compra actualizado (enviar null para limpiar)',
  })
  @ValidateIf((_, value) => value !== null)
  @IsNumber()
  @Min(0)
  @IsOptional()
  purchasePrice?: number | null;
}
