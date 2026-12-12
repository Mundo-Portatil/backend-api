export type ItemStatusType =
  | 'EN_STOCK'
  | 'VENDIDO'
  | 'SEGUNDA_MANO_PENDIENTE'
  | 'EN_GARANTIA'
  | 'DE_BAJA';

export class HardwareItemEntity {
  constructor(
    public readonly id: string,
    public readonly serialNumber: string,
    public readonly catalogId: string,
    public readonly locationId: string,
    public readonly companyId: string,
    public readonly status: ItemStatusType,
    public readonly color: string | null = null,
    public readonly parentChassisId: string | null = null,
    public readonly purchasePrice: number | null = null,
    public readonly createdAt: Date = new Date(),
    public readonly updatedAt: Date = new Date(),
    public readonly components: HardwareItemEntity[] = [],
    public readonly parentChassis: HardwareItemEntity | null = null,
    public readonly companyName: string | null = null,
    public readonly companyRuc: string | null = null,
  ) {}

  static create(props: {
    serialNumber: string;
    catalogId: string;
    locationId: string;
    companyId: string;
    color?: string | null;
    status?: ItemStatusType;
    parentChassisId?: string | null;
    purchasePrice?: number | null;
  }): HardwareItemEntity {
    const serial = props.serialNumber.trim().toUpperCase();
    if (!serial) {
      throw new Error('Serial number cannot be empty');
    }
    if (!props.companyId) {
      throw new Error('Company ID is required for hardware item');
    }
    const color = props.color?.trim() || null;
    const now = new Date();

    return new HardwareItemEntity(
      '',
      serial,
      props.catalogId,
      props.locationId,
      props.companyId,
      props.status ?? 'EN_STOCK',
      color,
      props.parentChassisId ?? null,
      props.purchasePrice ?? null,
      now,
      now,
      [],
      null,
    );
  }

  decommission(reason: string): HardwareItemEntity {
    if (this.status === 'VENDIDO') {
      throw new Error('Cannot decommission an item that has already been sold');
    }
    if (!reason || !reason.trim()) {
      throw new Error('A reason is mandatory for decommissioning an item');
    }

    return new HardwareItemEntity(
      this.id,
      this.serialNumber,
      this.catalogId,
      this.locationId,
      this.companyId,
      'DE_BAJA',
      this.color,
      this.parentChassisId,
      this.purchasePrice,
      this.createdAt,
      new Date(),
      this.components,
      this.parentChassis,
      this.companyName,
      this.companyRuc,
    );
  }

  updateDetails(props: {
    serialNumber?: string;
    locationId?: string;
    catalogId?: string;
    companyId?: string;
    color?: string | null;
    purchasePrice?: number | null;
    status?: ItemStatusType;
    parentChassisId?: string | null;
  }): HardwareItemEntity {
    const nextSerial =
      props.serialNumber !== undefined ? props.serialNumber.trim().toUpperCase() : this.serialNumber;
    if (!nextSerial) {
      throw new Error('Serial number cannot be empty');
    }

    const updatedColor = props.color !== undefined ? (props.color?.trim() || null) : this.color;
    return new HardwareItemEntity(
      this.id,
      nextSerial,
      props.catalogId !== undefined ? props.catalogId : this.catalogId,
      props.locationId !== undefined ? props.locationId : this.locationId,
      props.companyId !== undefined ? props.companyId : this.companyId,
      props.status !== undefined ? props.status : this.status,
      updatedColor,
      props.parentChassisId !== undefined ? props.parentChassisId : this.parentChassisId,
      props.purchasePrice !== undefined ? props.purchasePrice : this.purchasePrice,
      this.createdAt,
      new Date(),
      this.components,
      this.parentChassis,
      this.companyName,
      this.companyRuc,
    );
  }

  transferDirect(newLocationId: string): HardwareItemEntity {
    if (this.status !== 'EN_STOCK') {
      throw new Error(
        `El ítem con serie ${this.serialNumber} debe estar EN_STOCK para traslado directo (estado actual: ${this.status})`,
      );
    }
    return this.updateDetails({ locationId: newLocationId, status: 'EN_STOCK' });
  }

  markSold(): HardwareItemEntity {
    if (this.status !== 'EN_STOCK') {
      throw new Error(
        `El ítem con serie ${this.serialNumber} debe estar EN_STOCK para venderse (estado actual: ${this.status})`,
      );
    }
    return this.updateDetails({ status: 'VENDIDO' });
  }

  markInWarranty(locationId: string): HardwareItemEntity {
    if (this.status !== 'VENDIDO') {
      throw new Error(
        `El ítem con serie ${this.serialNumber} debe estar VENDIDO para ingresar a garantía (estado actual: ${this.status})`,
      );
    }
    return this.updateDetails({ locationId, status: 'EN_GARANTIA' });
  }

  returnToStockFromSale(locationId?: string): HardwareItemEntity {
    if (this.status !== 'VENDIDO') {
      throw new Error(
        `El ítem con serie ${this.serialNumber} debe estar VENDIDO para reingresar a stock (estado actual: ${this.status})`,
      );
    }
    return this.updateDetails({
      locationId: locationId ?? this.locationId,
      status: 'EN_STOCK',
    });
  }

  resolveWarranty(resolution: 'REINGRESO_STOCK' | 'DE_BAJA', locationId?: string): HardwareItemEntity {
    if (this.status !== 'EN_GARANTIA') {
      throw new Error(
        `El ítem con serie ${this.serialNumber} debe estar EN_GARANTIA para resolverse (estado actual: ${this.status})`,
      );
    }
    if (resolution === 'REINGRESO_STOCK') {
      if (!locationId) {
        throw new Error('La ubicación destino es obligatoria para reingresar a stock');
      }
      return this.updateDetails({ locationId, status: 'EN_STOCK' });
    }
    return this.updateDetails({ status: 'DE_BAJA' });
  }
}
