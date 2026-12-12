import type { CreateGiftKitItemCommandDto } from './create-gift-kit-command.dto';

export interface UpdateGiftKitCommandDto {
  name?: string;
  description?: string | null;
  active?: boolean;
  items?: CreateGiftKitItemCommandDto[];
}
