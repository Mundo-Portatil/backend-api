import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsUUID } from 'class-validator';

export class QuerySaleDetailHttpDto {
  @ApiPropertyOptional({
    description:
      'UUID opcional de la empresa emisora para desambiguar cuando se consulta por receiptNumber',
  })
  @IsUUID('4')
  @IsOptional()
  companyId?: string;
}
