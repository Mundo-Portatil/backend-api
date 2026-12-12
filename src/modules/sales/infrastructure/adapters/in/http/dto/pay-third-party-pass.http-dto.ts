import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsNumber, IsOptional, IsString, Min } from 'class-validator';
import type { PayThirdPartyPassCommandDto } from '../../../../../application/dto/pay-third-party-pass-command.dto';

export class PayThirdPartyPassHttpDto implements PayThirdPartyPassCommandDto {
  @ApiPropertyOptional({
    example: 1950.0,
    description: 'Actualizar o confirmar el costo acordado pagado al puesto vecino',
  })
  @IsNumber()
  @Min(0)
  @IsOptional()
  passAgreedCost?: number;

  @ApiPropertyOptional({
    example: 'Pagado por Yape al dueño del Puesto 115',
  })
  @IsString()
  @IsOptional()
  passPaidNotes?: string;
}
