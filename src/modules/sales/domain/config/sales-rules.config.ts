export const SALES_RULES_CONFIG = Symbol('SALES_RULES_CONFIG');

export interface SalesRulesConfig {
  readonly strictSingleCompany: boolean;
}

export interface SalesRulesConfigPort {
  isStrictSingleCompany(): boolean;
  getConfig(): SalesRulesConfig;
}

export function resolveStrictSingleCompany(
  env: Record<string, string | undefined> = process.env,
): boolean {
  return env.SALES_STRICT_SINGLE_COMPANY === 'true';
}

export const defaultSalesRulesConfig: SalesRulesConfigPort = {
  isStrictSingleCompany: () => resolveStrictSingleCompany(process.env),
  getConfig: () => ({
    strictSingleCompany: resolveStrictSingleCompany(process.env),
  }),
};
