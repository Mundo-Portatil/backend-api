export interface CreateGiftKitItemCommandDto {
  catalogId: string;
  quantity: number;
}

export interface CreateGiftKitCommandDto {
  name: string;
  description?: string | null;
  active?: boolean;
  items: CreateGiftKitItemCommandDto[];
}
