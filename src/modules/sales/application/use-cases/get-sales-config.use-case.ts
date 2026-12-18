import { Inject, Injectable, Optional } from '@nestjs/common';
import {
  SALES_RULES_CONFIG,
  defaultSalesRulesConfig,
  type SalesRulesConfig,
  type SalesRulesConfigPort,
} from '../../domain/config/sales-rules.config';

@Injectable()
export class GetSalesConfigUseCase {
  constructor(
    @Optional()
    @Inject(SALES_RULES_CONFIG)
    private readonly salesRulesConfig: SalesRulesConfigPort = defaultSalesRulesConfig,
  ) {}

  execute(): SalesRulesConfig {
    return this.salesRulesConfig.getConfig();
  }
}
