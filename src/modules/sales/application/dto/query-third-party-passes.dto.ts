export interface QueryThirdPartyPassesDto {
  paid?: boolean;
  passOriginStore?: string;
  companyId?: string;
  startDate?: string;
  endDate?: string;
  page?: number;
  limit?: number;
}
