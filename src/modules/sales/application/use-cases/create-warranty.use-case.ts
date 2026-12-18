import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import {
  SALES_RULES_CONFIG,
  defaultSalesRulesConfig,
  type SalesRulesConfigPort,
} from '../../domain/config/sales-rules.config';
import {
  CreditNoteEntity,
  type CreditNoteReasonCodeValue,
} from '../../domain/entities/credit-note.entity';
import { WarrantyReturnEntity } from '../../domain/entities/warranty-return.entity';
import { WarrantyReturnItemEntity } from '../../domain/entities/warranty-return-item.entity';
import { CREDIT_NOTE_REPOSITORY } from '../../domain/ports/out/credit-note-repository.port';
import type { CreditNoteRepositoryPort } from '../../domain/ports/out/credit-note-repository.port';
import { SALE_REPOSITORY } from '../../domain/ports/out/sale-repository.port';
import type { SaleRepositoryPort } from '../../domain/ports/out/sale-repository.port';
import { WARRANTY_CODE_GENERATOR } from '../../domain/ports/out/warranty-code-generator.port';
import type { WarrantyCodeGeneratorPort } from '../../domain/ports/out/warranty-code-generator.port';
import { WARRANTY_REPOSITORY } from '../../domain/ports/out/warranty-repository.port';
import type { WarrantyRepositoryPort } from '../../domain/ports/out/warranty-repository.port';
import { buildSimulatedSunatHash } from '../../domain/services/sunat-payload.util';
import { HARDWARE_ITEM_REPOSITORY } from '../../../hardware-items/domain/ports/out/hardware-item-repository.port';
import type { HardwareItemRepositoryPort } from '../../../hardware-items/domain/ports/out/hardware-item-repository.port';
import { LOCATION_REPOSITORY } from '../../../locations/domain/ports/out/location-repository.port';
import type { LocationRepositoryPort } from '../../../locations/domain/ports/out/location-repository.port';
import { QUANTITY_STOCK_REPOSITORY } from '../../../quantity-stock/domain/ports/out/quantity-stock-repository.port';
import type { QuantityStockRepositoryPort } from '../../../quantity-stock/domain/ports/out/quantity-stock-repository.port';
import { AUDIT_LOG_PORT } from '../../../../shared/domain/ports/audit-log.port';
import type { AuditLogPort } from '../../../../shared/domain/ports/audit-log.port';
import { TRANSACTION_MANAGER_PORT } from '../../../../shared/domain/ports/transaction-manager.port';
import type { TransactionManagerPort } from '../../../../shared/domain/ports/transaction-manager.port';
import {
  toCreditNoteSummaryDto,
  type CreditNoteSummaryResponseDto,
} from '../dto/credit-note-response.dto';
import type { CreateWarrantyCommandDto } from '../dto/create-warranty-command.dto';
import {
  toSaleDetailDto,
  type SaleDetailResponseDto,
} from '../dto/sale-response.dto';
import {
  toWarrantyResponseDto,
  type WarrantyResponseDto,
} from '../dto/warranty-response.dto';
import { CreateSaleUseCase } from './create-sale.use-case';

@Injectable()
export class CreateWarrantyUseCase {
  constructor(
    @Inject(SALE_REPOSITORY)
    private readonly saleRepository: SaleRepositoryPort,
    @Inject(WARRANTY_REPOSITORY)
    private readonly warrantyRepository: WarrantyRepositoryPort,
    @Inject(CREDIT_NOTE_REPOSITORY)
    private readonly creditNoteRepository: CreditNoteRepositoryPort,
    @Inject(WARRANTY_CODE_GENERATOR)
    private readonly codeGenerator: WarrantyCodeGeneratorPort,
    @Inject(HARDWARE_ITEM_REPOSITORY)
    private readonly hardwareItemRepository: HardwareItemRepositoryPort,
    @Inject(QUANTITY_STOCK_REPOSITORY)
    private readonly quantityStockRepository: QuantityStockRepositoryPort,
    @Inject(LOCATION_REPOSITORY)
    private readonly locationRepository: LocationRepositoryPort,
    @Inject(TRANSACTION_MANAGER_PORT)
    private readonly transactionManager: TransactionManagerPort,
    @Inject(AUDIT_LOG_PORT)
    private readonly auditLogPort: AuditLogPort,
    private readonly createSaleUseCase: CreateSaleUseCase,
    @Optional()
    @Inject(SALES_RULES_CONFIG)
    private readonly salesRulesConfig: SalesRulesConfigPort = defaultSalesRulesConfig,
  ) {}

  async execute(
    dto: CreateWarrantyCommandDto,
    user: { id: string; role: string },
    ipAddress?: string,
  ): Promise<WarrantyResponseDto> {
    if (user.role !== 'ADMIN' && user.role !== 'ENCARGADO_ALMACEN') {
      throw new ForbiddenException(
        'Solo ADMIN y ENCARGADO_ALMACEN pueden procesar garantías',
      );
    }

    if (!dto.reason || !dto.reason.trim()) {
      throw new BadRequestException('El motivo de la garantía es obligatorio');
    }

    if (!dto.items || dto.items.length === 0) {
      throw new BadRequestException(
        'Debe seleccionar al menos un producto del comprobante para registrar la garantía',
      );
    }

    const seenSaleItemIds = new Set<string>();
    const locationIdsToCheck = new Set<string>([dto.locationId]);

    for (const item of dto.items) {
      if (seenSaleItemIds.has(item.saleItemId)) {
        throw new BadRequestException(
          `El producto "${item.saleItemId}" está duplicado en la solicitud de garantía`,
        );
      }
      seenSaleItemIds.add(item.saleItemId);

      if (!Number.isInteger(item.quantity) || item.quantity <= 0) {
        throw new BadRequestException(
          'La cantidad devuelta de cada producto debe ser un número entero mayor a 0',
        );
      }
      if (item.replacementLocationId) {
        locationIdsToCheck.add(item.replacementLocationId);
      }
    }

    switch (dto.type) {
      case 'DEVOLUCION_DINERO':
        if (dto.replacementSale) {
          throw new BadRequestException(
            'La devolución de dinero no debe incluir venta de reemplazo',
          );
        }
        break;
      case 'CAMBIO_MISMO_MODELO':
        if (dto.replacementSale) {
          throw new BadRequestException(
            'El cambio por el mismo modelo no emite nueva venta',
          );
        }
        if (dto.items.some((i) => i.disposition !== 'EN_GARANTIA')) {
          throw new BadRequestException(
            'En el cambio por el mismo modelo, los productos devueltos deben ingresar en garantía',
          );
        }
        break;
      case 'CAMBIO_OTRO_MODELO':
        if (!dto.replacementSale) {
          throw new BadRequestException(
            'El cambio por otro modelo requiere los datos de la nueva venta de reemplazo',
          );
        }
        break;
      default:
        throw new BadRequestException('La modalidad de garantía no es válida');
    }

    const locationIdArray = Array.from(locationIdsToCheck);
    const [checkedLocations, code, replacementPrefetched] = await Promise.all([
      Promise.all(locationIdArray.map((id) => this.locationRepository.findById(id))),
      this.generateUniqueCode(),
      dto.type === 'CAMBIO_OTRO_MODELO' && dto.replacementSale
        ? this.createSaleUseCase.validateAndPrefetchContext(dto.replacementSale)
        : Promise.resolve(undefined),
    ]);

    const locationsMap = new Map<string, { id: string; name: string; active: boolean }>();
    locationIdArray.forEach((id, idx) => {
      const loc = checkedLocations[idx];
      if (!loc || !loc.active) {
        throw new BadRequestException(
          id === dto.locationId
            ? 'La sede de recepción de garantía no existe o está inactiva'
            : `La sede de reemplazo "${id}" no existe o está inactiva`,
        );
      }
      locationsMap.set(id, loc);
    });
    const warrantyLocation = locationsMap.get(dto.locationId)!;

    const affectedHardwareIds: string[] = [];
    const affectedSerials: string[] = [];

    const strictSingleCompany = this.salesRulesConfig.isStrictSingleCompany();

    const txOutcome = await this.transactionManager.runInTransaction(async (tx) => {
      let txCreditNoteDto: CreditNoteSummaryResponseDto | null = null;
      let txReplacementSaleDto: SaleDetailResponseDto | null = null;
      const [originalSale, previousWarranties] = await Promise.all([
        this.saleRepository.findById(dto.originalSaleId, tx),
        this.warrantyRepository.findAllByOriginalSaleId(dto.originalSaleId, tx),
      ]);

      if (!originalSale) {
        throw new NotFoundException(
          `Comprobante original con ID "${dto.originalSaleId}" no encontrado`,
        );
      }
      if (originalSale.status === 'ANULADA') {
        throw new BadRequestException(
          `El comprobante ${originalSale.receiptNumber} ya se encuentra anulado`,
        );
      }

      // Ajuste obligatorio #3: separar returnedQtyMap (todas las garantías previas)
      // de creditedQtyMap (solo garantías que acreditaron valor: DEVOLUCION_DINERO y CAMBIO_OTRO_MODELO)
      const returnedQtyMap = new Map<string, number>();
      const creditedQtyMap = new Map<string, number>();

      for (const prev of previousWarranties) {
        const isCreditingModality =
          prev.type === 'DEVOLUCION_DINERO' || prev.type === 'CAMBIO_OTRO_MODELO';

        if (prev.items.length > 0) {
          for (const prevItem of prev.items) {
            returnedQtyMap.set(
              prevItem.saleItemId,
              (returnedQtyMap.get(prevItem.saleItemId) ?? 0) + prevItem.quantity,
            );
            if (isCreditingModality) {
              creditedQtyMap.set(
                prevItem.saleItemId,
                (creditedQtyMap.get(prevItem.saleItemId) ?? 0) + prevItem.quantity,
              );
            }
          }
        } else if (prev.returnedHardwareItemId) {
          const legacyLine = originalSale.items.find(
            (i) => i.itemId === prev.returnedHardwareItemId,
          );
          if (legacyLine) {
            returnedQtyMap.set(
              legacyLine.id,
              (returnedQtyMap.get(legacyLine.id) ?? 0) + 1,
            );
            if (isCreditingModality) {
              creditedQtyMap.set(
                legacyLine.id,
                (creditedQtyMap.get(legacyLine.id) ?? 0) + 1,
              );
            }
          }
        }
      }

      const selectedLines = dto.items.map((reqItem) => {
        const saleItem = originalSale.items.find((i) => i.id === reqItem.saleItemId);
        if (!saleItem) {
          throw new BadRequestException(
            `El producto "${reqItem.saleItemId}" no pertenece al comprobante ${originalSale.receiptNumber}`,
          );
        }

        const alreadyReturned = returnedQtyMap.get(saleItem.id) ?? 0;
        const remainingQuantity = Math.max(0, saleItem.quantity - alreadyReturned);
        if (remainingQuantity === 0) {
          throw new BadRequestException(
            `El producto "${saleItem.descriptionSnapshot}" ya no tiene unidades disponibles para garantía`,
          );
        }
        if (reqItem.quantity > remainingQuantity) {
          throw new BadRequestException(
            `La cantidad solicitada (${reqItem.quantity}) supera las unidades disponibles (${remainingQuantity}) de "${saleItem.descriptionSnapshot}"`,
          );
        }
        if (saleItem.itemId && reqItem.quantity !== 1) {
          throw new BadRequestException(
            `El equipo serializado "${saleItem.descriptionSnapshot}" solo puede procesarse con cantidad igual a 1`,
          );
        }
        if (saleItem.isThirdPartyPass && reqItem.disposition === 'REINGRESO_STOCK') {
          throw new BadRequestException(
            `El producto "${saleItem.descriptionSnapshot}" es un pase de tercero y no puede reingresar a stock propio`,
          );
        }
        if (dto.type === 'CAMBIO_MISMO_MODELO' && saleItem.isThirdPartyPass) {
          throw new BadRequestException(
            `No se puede realizar cambio por el mismo modelo sobre el pase de tercero "${saleItem.descriptionSnapshot}"`,
          );
        }

        return { reqItem, saleItem };
      });

      const isCreditingWarranty =
        dto.type === 'DEVOLUCION_DINERO' || dto.type === 'CAMBIO_OTRO_MODELO';

      let returnedPaidAmount = 0;
      if (isCreditingWarranty) {
        const hasPaidItem = selectedLines.some(({ saleItem }) => !saleItem.isGift);
        if (!hasPaidItem) {
          throw new BadRequestException(
            'Debe seleccionar al menos un producto pagado (no regalo) para esta modalidad',
          );
        }
        returnedPaidAmount = Number(
          selectedLines
            .reduce(
              (sum, { reqItem, saleItem }) =>
                saleItem.isGift
                  ? sum
                  : sum + reqItem.quantity * saleItem.unitPrice,
              0,
            )
            .toFixed(2),
        );
        if (returnedPaidAmount <= 0) {
          throw new BadRequestException(
            'El importe pagado de los productos seleccionados debe ser mayor a 0',
          );
        }
      }

      // Calcular Total (06 + ANULADA) vs Parcial (07 + DEVUELTA_PARCIAL) usando solo creditedQtyMap
      let nextSaleStatus: 'DEVUELTA_PARCIAL' | 'ANULADA' | null = null;
      let creditNoteReasonCode: CreditNoteReasonCodeValue | null = null;

      if (isCreditingWarranty) {
        const selectedQtyBySaleItemId = new Map<string, number>();
        for (const { reqItem } of selectedLines) {
          selectedQtyBySaleItemId.set(reqItem.saleItemId, reqItem.quantity);
        }

        let remainingPaidAfter = 0;
        for (const line of originalSale.items) {
          if (line.isGift) continue;
          const prevCredited = creditedQtyMap.get(line.id) ?? 0;
          const currentCredited = selectedQtyBySaleItemId.get(line.id) ?? 0;
          remainingPaidAfter += Math.max(
            0,
            line.quantity - prevCredited - currentCredited,
          );
        }

        if (remainingPaidAfter === 0) {
          nextSaleStatus = 'ANULADA';
          creditNoteReasonCode = 'DEVOLUCION_TOTAL';
        } else {
          nextSaleStatus = 'DEVUELTA_PARCIAL';
          creditNoteReasonCode = 'DEVOLUCION_POR_ITEM';
        }
      }

      // Movimientos físicos de productos recibidos y reemplazos (CAMBIO_MISMO_MODELO)
      const warrantyItems: WarrantyReturnItemEntity[] = [];
      const seenReplacementHwIds = new Set<string>();
      const sameModelStockDemand = new Map<string, number>();

      for (const { reqItem, saleItem } of selectedLines) {
        let itemCompanyId: string | null = originalSale.companyId;

        if (saleItem.itemId) {
          const hw = await this.hardwareItemRepository.findById(
            saleItem.itemId,
            undefined,
            tx,
          );
          if (!hw) {
            throw new NotFoundException(
              `Equipo serializado con ID "${saleItem.itemId}" no encontrado`,
            );
          }
          if (hw.status !== 'VENDIDO') {
            throw new BadRequestException(
              `El equipo con serie ${hw.serialNumber} debe estar en estado VENDIDO (actual: ${hw.status})`,
            );
          }
          itemCompanyId = hw.companyId;

          if (reqItem.disposition === 'EN_GARANTIA') {
            const inWarrantyHw = hw.markInWarranty(warrantyLocation.id);
            await this.hardwareItemRepository.update(inWarrantyHw, tx);
          } else {
            const restockedHw = hw.returnToStockFromSale(warrantyLocation.id);
            await this.hardwareItemRepository.update(restockedHw, tx);
            const existingQs =
              await this.quantityStockRepository.findByCatalogLocationAndCompany?.(
                hw.catalogId,
                warrantyLocation.id,
                hw.companyId,
                tx,
              );
            const priceToKeep =
              existingQs && existingQs.purchasePrice !== null
                ? undefined
                : (hw.purchasePrice ?? undefined);
            await this.quantityStockRepository.upsert(
              hw.catalogId,
              warrantyLocation.id,
              hw.companyId,
              1,
              priceToKeep,
              tx,
            );
          }

          affectedHardwareIds.push(hw.id);
          affectedSerials.push(hw.serialNumber);
        } else if (!saleItem.isThirdPartyPass) {
          if (!saleItem.catalogId) {
            throw new BadRequestException(
              `El producto "${saleItem.descriptionSnapshot}" no posee catálogo asociado`,
            );
          }
          if (saleItem.quantityStockId && this.quantityStockRepository.findById) {
            const origQs = await this.quantityStockRepository.findById(
              saleItem.quantityStockId,
              tx,
            );
            if (origQs?.companyId) {
              itemCompanyId = origQs.companyId;
            }
          }

          if (reqItem.disposition === 'REINGRESO_STOCK') {
            await this.quantityStockRepository.upsert(
              saleItem.catalogId,
              warrantyLocation.id,
              itemCompanyId,
              reqItem.quantity,
              undefined,
              tx,
            );
          }
        } else {
          itemCompanyId = null;
        }

        // Reemplazo directo si es CAMBIO_MISMO_MODELO (Ajuste obligatorio #4: misma empresa de originalSale)
        let replacementHardwareItemId: string | null = null;
        let replacementSerialSnapshot: string | null = null;
        let replacementLocationId: string | null = null;
        let replacementCompanyId: string | null = null;

        if (dto.type === 'CAMBIO_MISMO_MODELO') {
          if (saleItem.itemId) {
            if (!reqItem.replacementHardwareItemId) {
              throw new BadRequestException(
                `Debe seleccionar la nueva serie de reemplazo para "${saleItem.descriptionSnapshot}"`,
              );
            }
            if (reqItem.replacementHardwareItemId === saleItem.itemId) {
              throw new BadRequestException(
                'La unidad de reemplazo no puede ser la misma serie devuelta con falla',
              );
            }
            if (seenReplacementHwIds.has(reqItem.replacementHardwareItemId)) {
              throw new BadRequestException(
                'La misma serie de reemplazo no puede asignarse a dos líneas distintas',
              );
            }
            seenReplacementHwIds.add(reqItem.replacementHardwareItemId);

            const repHw = await this.hardwareItemRepository.findById(
              reqItem.replacementHardwareItemId,
              undefined,
              tx,
            );
            if (!repHw) {
              throw new NotFoundException(
                `Equipo de reemplazo con ID "${reqItem.replacementHardwareItemId}" no encontrado`,
              );
            }
            if (repHw.status !== 'EN_STOCK') {
              throw new BadRequestException(
                `El equipo de reemplazo ${repHw.serialNumber} no se encuentra EN_STOCK (estado actual: ${repHw.status})`,
              );
            }
            if (repHw.catalogId !== saleItem.catalogId) {
              throw new BadRequestException(
                `El equipo de reemplazo ${repHw.serialNumber} no corresponde al mismo modelo del producto devuelto`,
              );
            }
            if (strictSingleCompany && repHw.companyId !== originalSale.companyId) {
              throw new BadRequestException(
                `El equipo de reemplazo ${repHw.serialNumber} debe pertenecer a la misma empresa del comprobante original`,
              );
            }
            if (
              reqItem.replacementLocationId &&
              repHw.locationId !== reqItem.replacementLocationId
            ) {
              throw new BadRequestException(
                `El equipo de reemplazo ${repHw.serialNumber} no se encuentra en la sede de despacho seleccionada`,
              );
            }

            await this.hardwareItemRepository.update(repHw.markSold(), tx);
            await this.quantityStockRepository.upsert(
              repHw.catalogId,
              repHw.locationId,
              repHw.companyId,
              -1,
              undefined,
              tx,
            );

            replacementHardwareItemId = repHw.id;
            replacementSerialSnapshot = repHw.serialNumber;
            replacementLocationId = repHw.locationId;
            replacementCompanyId = repHw.companyId;
            affectedHardwareIds.push(repHw.id);
            affectedSerials.push(repHw.serialNumber);
          } else {
            const targetRepLocationId =
              reqItem.replacementLocationId ?? warrantyLocation.id;
            let targetRepCompanyId: string;

            if (strictSingleCompany) {
              if (
                reqItem.replacementCompanyId &&
                reqItem.replacementCompanyId !== originalSale.companyId
              ) {
                throw new BadRequestException(
                  `El stock de reemplazo para "${saleItem.descriptionSnapshot}" debe pertenecer a la misma empresa del comprobante original`,
                );
              }
              targetRepCompanyId = originalSale.companyId;
            } else if (reqItem.replacementCompanyId?.trim()) {
              targetRepCompanyId = reqItem.replacementCompanyId.trim();
            } else if (this.quantityStockRepository.findAll) {
              const candidates = await this.quantityStockRepository.findAll({
                catalogItemId: saleItem.catalogId!,
                locationId: targetRepLocationId,
                limit: 20,
              });
              if (!candidates) {
                targetRepCompanyId = itemCompanyId ?? originalSale.companyId;
              } else {
                const positive = (candidates.items ?? []).filter(
                  (c) => c.stock.quantity > 0,
                );
                if (positive.length === 0) {
                  throw new BadRequestException(
                    `Stock insuficiente de reemplazo para "${saleItem.descriptionSnapshot}" en la sede seleccionada`,
                  );
                }
                if (positive.length === 1) {
                  targetRepCompanyId = positive[0].companyId;
                } else {
                  throw new BadRequestException(
                    `Existen lotes de distintas empresas con stock de "${saleItem.descriptionSnapshot}" en la sede seleccionada; seleccione la empresa del stock a descontar`,
                  );
                }
              }
            } else {
              targetRepCompanyId = itemCompanyId ?? originalSale.companyId;
            }

            if (this.quantityStockRepository.findByCatalogLocationAndCompany) {
              const repStock =
                await this.quantityStockRepository.findByCatalogLocationAndCompany(
                  saleItem.catalogId!,
                  targetRepLocationId,
                  targetRepCompanyId,
                  tx,
                );
              const demandKey = `${saleItem.catalogId}|${targetRepLocationId}|${targetRepCompanyId}`;
              const nextDemand =
                (sameModelStockDemand.get(demandKey) ?? 0) + reqItem.quantity;
              if (!repStock || repStock.quantity < nextDemand) {
                throw new BadRequestException(
                  `Stock insuficiente de reemplazo para "${saleItem.descriptionSnapshot}" en la sede y empresa seleccionadas`,
                );
              }
              sameModelStockDemand.set(demandKey, nextDemand);
            }

            await this.quantityStockRepository.upsert(
              saleItem.catalogId!,
              targetRepLocationId,
              targetRepCompanyId,
              -reqItem.quantity,
              undefined,
              tx,
            );

            replacementLocationId = targetRepLocationId;
            replacementCompanyId = targetRepCompanyId;
          }
        }

        warrantyItems.push(
          WarrantyReturnItemEntity.create({
            saleItemId: saleItem.id,
            hardwareItemId: saleItem.itemId,
            catalogId: saleItem.catalogId,
            companyId: itemCompanyId,
            descriptionSnapshot: saleItem.descriptionSnapshot,
            serialNumberSnapshot: saleItem.serialNumberSnapshot,
            quantity: reqItem.quantity,
            unitPriceSnapshot: saleItem.unitPrice,
            isGift: saleItem.isGift,
            isThirdPartyPass: saleItem.isThirdPartyPass,
            disposition: reqItem.disposition,
            replacementHardwareItemId,
            replacementSerialSnapshot,
            replacementLocationId,
            replacementCompanyId,
          }),
        );
      }

      // Actualizar estado de la venta original y emitir Nota de Crédito si aplica
      let creditNoteId: string | null = null;
      if (isCreditingWarranty && nextSaleStatus && creditNoteReasonCode) {
        const updatedOriginalSale = originalSale.applyReturnStatus(
          nextSaleStatus,
          `Garantía ${code} (${dto.type}): ${dto.reason.trim()}`,
          user.id,
        );
        await this.saleRepository.updateReturnStatus(updatedOriginalSale, tx);

        if (originalSale.receiptType !== 'NOTA_VENTA') {
          const cnSeries = CreditNoteEntity.resolveSeries(originalSale.receiptType);
          const cnCorrelative = await this.creditNoteRepository.findNextCorrelative(
            originalSale.companyId,
            cnSeries,
            tx,
          );
          const cnHash = buildSimulatedSunatHash({
            companyRuc: originalSale.companyRuc ?? '',
            series: cnSeries,
            correlative: cnCorrelative,
            totalAmount: returnedPaidAmount,
            issuedAt: new Date(),
          });

          const cnEntity = CreditNoteEntity.create({
            originalReceiptType: originalSale.receiptType,
            correlative: cnCorrelative,
            companyId: originalSale.companyId,
            originalSaleId: originalSale.id,
            reasonCode: creditNoteReasonCode,
            reasonDescription: dto.reason.trim(),
            totalAmount: returnedPaidAmount,
            sunatHash: cnHash,
            issuedByUserId: user.id,
          });

          const savedCn = await this.creditNoteRepository.create(cnEntity, tx);
          creditNoteId = savedCn.id;
          txCreditNoteDto = toCreditNoteSummaryDto(savedCn);
        }
      }

      // Emitir nueva venta pagada si es CAMBIO_OTRO_MODELO
      let replacementSaleId: string | null = null;
      let replacementTotalAmount: number | null = null;

      if (dto.type === 'CAMBIO_OTRO_MODELO' && dto.replacementSale) {
        const replacementResult =
          await this.createSaleUseCase.executeWithinTransaction(
            tx,
            dto.replacementSale,
            user.id,
            originalSale.id,
            replacementPrefetched,
          );
        replacementSaleId = replacementResult.sale.id;
        replacementTotalAmount = replacementResult.sale.totalAmount;
        txReplacementSaleDto = toSaleDetailDto(replacementResult.sale);
        affectedHardwareIds.push(...replacementResult.hardwareItemIds);
        affectedSerials.push(...replacementResult.serials);
      }

      const warrantyEntity = WarrantyReturnEntity.create({
        code,
        type: dto.type,
        originalSaleId: originalSale.id,
        replacementSaleId,
        replacementTotalAmount,
        creditNoteId,
        freeTransferSaleId: null,
        returnedHardwareItemId: null,
        reason: dto.reason,
        processedByUserId: user.id,
        locationId: warrantyLocation.id,
        items: warrantyItems,
      });

      const createdWarranty = await this.warrantyRepository.create(
        warrantyEntity,
        tx,
      );

      return {
        savedWarranty: createdWarranty,
        creditNoteDto: txCreditNoteDto,
        replacementSaleDto: txReplacementSaleDto,
      };
    });

    const { savedWarranty, replacementSaleDto } = txOutcome;
    const creditNoteDto: CreditNoteSummaryResponseDto | null =
      txOutcome.creditNoteDto
        ? {
            ...txOutcome.creditNoteDto,
            warrantyId: savedWarranty.id,
            warrantyCode: savedWarranty.code,
          }
        : null;

    await this.auditLogPort.record({
      userId: user.id,
      action: 'WARRANTY_RETURN_CREATED',
      module: 'sales',
      payload: {
        warrantyId: savedWarranty.id,
        code: savedWarranty.code,
        type: savedWarranty.type,
        originalSaleId: savedWarranty.originalSaleId,
        originalReceiptNumber: savedWarranty.originalReceiptNumber,
        creditNoteId: savedWarranty.creditNoteId,
        creditNoteNumber:
          savedWarranty.creditNoteNumber ?? creditNoteDto?.creditNoteNumber ?? null,
        replacementSaleId: savedWarranty.replacementSaleId,
        replacementReceiptNumber: savedWarranty.replacementReceiptNumber,
        itemsCount: savedWarranty.items.length,
        hardwareItemIds: affectedHardwareIds,
        serials: affectedSerials,
        refundAmount: savedWarranty.refundAmount,
        extraChargedAmount: savedWarranty.extraChargedAmount,
        reason: savedWarranty.reason,
      },
      ipAddress,
    });

    return toWarrantyResponseDto(savedWarranty, {
      creditNote: creditNoteDto,
      replacementSale: replacementSaleDto,
    });
  }

  private async generateUniqueCode(): Promise<string> {
    for (let i = 0; i < 5; i++) {
      const candidate = await this.codeGenerator.generateCode();
      const exists = await this.warrantyRepository.existsByCode(candidate);
      if (!exists) {
        return candidate;
      }
    }
    return this.codeGenerator.generateCode();
  }
}
