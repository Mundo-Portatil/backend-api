import {
  Body,
  Controller,
  Get,
  Ip,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiParam,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { CurrentUser } from '../../../../../auth/infrastructure/adapters/in/http/decorators/current-user.decorator';
import { Roles } from '../../../../../auth/infrastructure/adapters/in/http/decorators/roles.decorator';
import { JwtAuthGuard } from '../../../../../auth/infrastructure/adapters/in/http/guards/jwt-auth.guard';
import { RolesGuard } from '../../../../../auth/infrastructure/adapters/in/http/guards/roles.guard';
import { CreateSaleUseCase } from '../../../../application/use-cases/create-sale.use-case';
import { GetSalesUseCase } from '../../../../application/use-cases/get-sales.use-case';
import { GetSaleDetailUseCase } from '../../../../application/use-cases/get-sale-detail.use-case';
import { GetSaleReceiptUseCase } from '../../../../application/use-cases/get-sale-receipt.use-case';
import { GetThirdPartyPassesUseCase } from '../../../../application/use-cases/get-third-party-passes.use-case';
import { PayThirdPartyPassUseCase } from '../../../../application/use-cases/pay-third-party-pass.use-case';
import { CreateWarrantyUseCase } from '../../../../application/use-cases/create-warranty.use-case';
import { GetWarrantiesUseCase } from '../../../../application/use-cases/get-warranties.use-case';
import { GetWarrantyActUseCase } from '../../../../application/use-cases/get-warranty-act.use-case';
import { GetPendingWarrantyItemsUseCase } from '../../../../application/use-cases/get-pending-warranty-items.use-case';
import { ResolveWarrantyItemUseCase } from '../../../../application/use-cases/resolve-warranty-item.use-case';
import { ResolveDirectWarrantyItemUseCase } from '../../../../application/use-cases/resolve-direct-warranty-item.use-case';
import { GetCreditNotesUseCase } from '../../../../application/use-cases/get-credit-notes.use-case';
import { GetCreditNoteReceiptUseCase } from '../../../../application/use-cases/get-credit-note-receipt.use-case';
import { GetSellersUseCase } from '../../../../application/use-cases/get-sellers.use-case';
import { GetSalesConfigUseCase } from '../../../../application/use-cases/get-sales-config.use-case';
import { CreateSaleHttpDto } from './dto/create-sale.http-dto';
import { QuerySalesHttpDto } from './dto/query-sales.http-dto';
import { QuerySaleDetailHttpDto } from './dto/query-sale-detail.http-dto';
import { QueryThirdPartyPassesHttpDto } from './dto/query-third-party-passes.http-dto';
import { PayThirdPartyPassHttpDto } from './dto/pay-third-party-pass.http-dto';
import { CreateWarrantyHttpDto } from './dto/create-warranty.http-dto';
import { QueryWarrantiesHttpDto } from './dto/query-warranties.http-dto';
import { QueryPendingWarrantyItemsHttpDto } from './dto/query-pending-warranty-items.http-dto';
import { ResolveWarrantyItemHttpDto } from './dto/resolve-warranty-item.http-dto';
import { QueryCreditNotesHttpDto } from './dto/query-credit-notes.http-dto';
import { QuerySellersHttpDto } from './dto/query-sellers.http-dto';

@ApiTags('Sales')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('sales')
export class SalesController {
  constructor(
    private readonly createSaleUseCase: CreateSaleUseCase,
    private readonly getSalesUseCase: GetSalesUseCase,
    private readonly getSaleDetailUseCase: GetSaleDetailUseCase,
    private readonly getSaleReceiptUseCase: GetSaleReceiptUseCase,
    private readonly getThirdPartyPassesUseCase: GetThirdPartyPassesUseCase,
    private readonly payThirdPartyPassUseCase: PayThirdPartyPassUseCase,
    private readonly createWarrantyUseCase: CreateWarrantyUseCase,
    private readonly getWarrantiesUseCase: GetWarrantiesUseCase,
    private readonly getWarrantyActUseCase: GetWarrantyActUseCase,
    private readonly getPendingWarrantyItemsUseCase: GetPendingWarrantyItemsUseCase,
    private readonly resolveWarrantyItemUseCase: ResolveWarrantyItemUseCase,
    private readonly resolveDirectWarrantyItemUseCase: ResolveDirectWarrantyItemUseCase,
    private readonly getCreditNotesUseCase: GetCreditNotesUseCase,
    private readonly getCreditNoteReceiptUseCase: GetCreditNoteReceiptUseCase,
    private readonly getSellersUseCase: GetSellersUseCase,
    private readonly getSalesConfigUseCase: GetSalesConfigUseCase,
  ) {}

  @Post()
  @Roles(Role.ADMIN, Role.ENCARGADO_ALMACEN)
  @ApiOperation({
    summary: 'Registrar venta presencial multi-ubicación o transferencia gratuita (ADMIN o ENCARGADO_ALMACEN)',
  })
  @ApiResponse({ status: 201, description: 'Venta registrada y stock descontado atómicamente' })
  @ApiResponse({
    status: 400,
    description: 'Mezcla de empresas sin especificar, stock insuficiente, documento inválido o pago mixto incorrecto',
  })
  @ApiResponse({ status: 403, description: 'Rol sin permiso para emitir ventas' })
  async create(
    @Body() dto: CreateSaleHttpDto,
    @CurrentUser() user: { id: string; role: Role },
    @Ip() ipAddress: string,
  ) {
    return this.createSaleUseCase.execute(dto, user, ipAddress);
  }

  @Get()
  @Roles(Role.ADMIN, Role.ENCARGADO_ALMACEN, Role.VENDEDOR, Role.TECNICO)
  @ApiOperation({
    summary: 'Listar ventas con búsqueda por comprobante, serie o cliente y paginación',
  })
  @ApiResponse({ status: 200, description: 'Lista paginada de ventas' })
  async findAll(
    @Query() query: QuerySalesHttpDto,
    @CurrentUser() user: { id: string; role: Role; locationId: string | null },
  ) {
    return this.getSalesUseCase.execute(query, user);
  }

  @Get('config')
  @Roles(Role.ADMIN, Role.ENCARGADO_ALMACEN, Role.VENDEDOR, Role.TECNICO)
  @ApiOperation({
    summary: 'Obtener banderas activas de reglas de ventas y garantías (ej. strictSingleCompany)',
  })
  @ApiResponse({ status: 200, description: 'Configuración de reglas del módulo de ventas' })
  getConfig() {
    return this.getSalesConfigUseCase.execute();
  }

  @Get('sellers')
  @Roles(Role.ADMIN, Role.ENCARGADO_ALMACEN)
  @ApiOperation({
    summary: 'Listar colaboradores activos elegibles como vendedores en POS (ADMIN o ENCARGADO_ALMACEN)',
  })
  @ApiResponse({ status: 200, description: 'Lista de vendedores activos' })
  async findSellers(@Query() query: QuerySellersHttpDto) {
    return this.getSellersUseCase.execute(query.locationId);
  }

  @Get('third-party-passes')
  @Roles(Role.ADMIN, Role.ENCARGADO_ALMACEN)
  @ApiOperation({
    summary: 'Bandeja de pases de terceros por pagar (ADMIN o ENCARGADO_ALMACEN)',
  })
  @ApiResponse({ status: 200, description: 'Listado paginado de pases de terceros' })
  async findThirdPartyPasses(@Query() query: QueryThirdPartyPassesHttpDto) {
    return this.getThirdPartyPassesUseCase.execute(query);
  }

  @Patch('third-party-passes/:saleItemId/pay')
  @Roles(Role.ADMIN, Role.ENCARGADO_ALMACEN)
  @ApiOperation({
    summary: 'Marcar pase de tercero como pagado (ADMIN o ENCARGADO_ALMACEN)',
  })
  @ApiResponse({ status: 200, description: 'Pase liquidado exitosamente' })
  @ApiResponse({ status: 400, description: 'Línea no es pase o venta anulada' })
  @ApiResponse({ status: 404, description: 'Línea de venta no encontrada' })
  @ApiResponse({ status: 409, description: 'El pase ya fue pagado previamente' })
  async payThirdPartyPass(
    @Param('saleItemId', new ParseUUIDPipe({ version: '4' })) saleItemId: string,
    @Body() dto: PayThirdPartyPassHttpDto,
    @CurrentUser() user: { id: string },
    @Ip() ipAddress: string,
  ) {
    return this.payThirdPartyPassUseCase.execute(
      saleItemId,
      dto,
      user?.id,
      ipAddress,
    );
  }

  @Post('warranties')
  @Roles(Role.ADMIN, Role.ENCARGADO_ALMACEN)
  @ApiOperation({
    summary:
      'Registrar garantía atómica SUNAT-ready (DEVOLUCION_DINERO, CAMBIO_MISMO_MODELO o CAMBIO_OTRO_MODELO)',
  })
  @ApiResponse({ status: 201, description: 'Garantía procesada exitosamente' })
  @ApiResponse({ status: 400, description: 'Validación de negocio inválida' })
  @ApiResponse({ status: 404, description: 'Venta o producto no encontrado' })
  async createWarranty(
    @Body() dto: CreateWarrantyHttpDto,
    @CurrentUser() user: { id: string; role: Role },
    @Ip() ipAddress: string,
  ) {
    return this.createWarrantyUseCase.execute(dto, user, ipAddress);
  }

  @Get('warranties')
  @Roles(Role.ADMIN, Role.ENCARGADO_ALMACEN, Role.VENDEDOR, Role.TECNICO)
  @ApiOperation({ summary: 'Listar garantías registradas con detalle de productos y documentos asociados' })
  @ApiResponse({ status: 200, description: 'Lista paginada de garantías' })
  async findWarranties(
    @Query() query: QueryWarrantiesHttpDto,
    @CurrentUser() user: { id: string; role: Role; locationId: string | null },
  ) {
    return this.getWarrantiesUseCase.execute(query, user);
  }

  @Get('warranties/pending-items')
  @Roles(Role.ADMIN, Role.ENCARGADO_ALMACEN)
  @ApiOperation({
    summary:
      'Bandeja unificada de productos en garantía (serializados por venta, cuantitativos por venta e ingresos directos sin venta)',
  })
  @ApiResponse({ status: 200, description: 'Listado paginado unificado de productos en garantía' })
  async findPendingWarrantyItems(
    @Query() query: QueryPendingWarrantyItemsHttpDto,
    @CurrentUser() user: { id: string; role: Role },
  ) {
    return this.getPendingWarrantyItemsUseCase.execute(query, user);
  }

  @Patch('warranties/pending-items/:warrantyReturnItemId/resolve')
  @Roles(Role.ADMIN, Role.ENCARGADO_ALMACEN)
  @ApiOperation({
    summary: 'Resolver ítem en garantía proveniente de venta (REINGRESO_STOCK o DE_BAJA)',
  })
  @ApiParam({
    name: 'warrantyReturnItemId',
    description: 'UUID de la línea WarrantyReturnItem en estado PENDIENTE',
  })
  @ApiResponse({ status: 200, description: 'Ítem de garantía resuelto exitosamente' })
  @ApiResponse({ status: 400, description: 'Ítem no está PENDIENTE o falta sede destino' })
  @ApiResponse({ status: 404, description: 'Ítem de garantía no encontrado' })
  async resolveWarrantyItem(
    @Param('warrantyReturnItemId', new ParseUUIDPipe({ version: '4' }))
    warrantyReturnItemId: string,
    @Body() dto: ResolveWarrantyItemHttpDto,
    @CurrentUser() user: { id: string; role: Role },
    @Ip() ipAddress: string,
  ) {
    return this.resolveWarrantyItemUseCase.execute(
      warrantyReturnItemId,
      dto,
      user,
      ipAddress,
    );
  }

  @Patch('warranties/direct-items/:hardwareItemId/resolve')
  @Roles(Role.ADMIN, Role.ENCARGADO_ALMACEN)
  @ApiOperation({
    summary:
      'Resolver equipo serializado puesto manualmente en EN_GARANTIA sin garantía de venta pendiente (REINGRESO_STOCK o DE_BAJA)',
  })
  @ApiParam({
    name: 'hardwareItemId',
    description: 'UUID del HardwareItem directo en estado EN_GARANTIA',
  })
  @ApiResponse({ status: 200, description: 'Equipo directo en garantía resuelto exitosamente' })
  @ApiResponse({ status: 400, description: 'Equipo no está EN_GARANTIA o falta sede destino' })
  @ApiResponse({ status: 404, description: 'Equipo serializado no encontrado' })
  @ApiResponse({
    status: 409,
    description: 'El equipo posee un WarrantyReturnItem pendiente que debe resolverse por garantía de venta',
  })
  async resolveDirectWarrantyItem(
    @Param('hardwareItemId', new ParseUUIDPipe({ version: '4' }))
    hardwareItemId: string,
    @Body() dto: ResolveWarrantyItemHttpDto,
    @CurrentUser() user: { id: string; role: Role },
    @Ip() ipAddress: string,
  ) {
    return this.resolveDirectWarrantyItemUseCase.execute(
      hardwareItemId,
      dto,
      user,
      ipAddress,
    );
  }

  @Get('warranties/:id/act')
  @Roles(Role.ADMIN, Role.ENCARGADO_ALMACEN, Role.VENDEDOR, Role.TECNICO)
  @ApiOperation({
    summary: 'Obtener estructura imprimible del Acta de Garantía / Canje (GAR-XXXXXX)',
  })
  @ApiParam({ name: 'id', description: 'UUID de la garantía' })
  @ApiResponse({ status: 200, description: 'Acta de garantía estructurada para impresión' })
  @ApiResponse({ status: 403, description: 'Sin permiso para consultar otro puesto' })
  @ApiResponse({ status: 404, description: 'Garantía no encontrada' })
  async getWarrantyAct(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @CurrentUser() user: { id: string; role: Role; locationId: string | null },
  ) {
    return this.getWarrantyActUseCase.execute(id, user);
  }

  @Get('credit-notes')
  @Roles(Role.ADMIN, Role.ENCARGADO_ALMACEN, Role.VENDEDOR, Role.TECNICO)
  @ApiOperation({
    summary: 'Listar Notas de Crédito Electrónicas (BC01 / FC01) emitidas por garantías',
  })
  @ApiResponse({ status: 200, description: 'Listado paginado de Notas de Crédito' })
  async findCreditNotes(
    @Query() query: QueryCreditNotesHttpDto,
    @CurrentUser() user: { id: string; role: Role; locationId: string | null },
  ) {
    return this.getCreditNotesUseCase.execute(query, user);
  }

  @Get('credit-notes/:id/receipt')
  @Roles(Role.ADMIN, Role.ENCARGADO_ALMACEN, Role.VENDEDOR, Role.TECNICO)
  @ApiOperation({
    summary: 'Obtener estructura SUNAT-ready para impresión térmica de Nota de Crédito',
  })
  @ApiParam({ name: 'id', description: 'UUID de la Nota de Crédito' })
  @ApiResponse({ status: 200, description: 'Nota de Crédito estructurada para impresión térmica' })
  @ApiResponse({ status: 403, description: 'Sin acceso a Nota de Crédito de otro puesto' })
  @ApiResponse({ status: 404, description: 'Nota de Crédito no encontrada' })
  async getCreditNoteReceipt(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @CurrentUser() user: { id: string; role: Role; locationId: string | null },
  ) {
    return this.getCreditNoteReceiptUseCase.execute(id, user);
  }

  @Get(':id/receipt')
  @Roles(Role.ADMIN, Role.ENCARGADO_ALMACEN, Role.VENDEDOR, Role.TECNICO)
  @ApiOperation({
    summary: 'Obtener estructura SUNAT-ready para impresión térmica de comprobante (incluye Transferencia Gratuita)',
  })
  @ApiParam({
    name: 'id',
    description: 'UUID de la venta o número de comprobante (ej. B001-00000001)',
  })
  @ApiResponse({ status: 200, description: 'Comprobante estructurado SUNAT-ready' })
  @ApiResponse({ status: 403, description: 'Sin acceso al comprobante de otro puesto' })
  @ApiResponse({ status: 404, description: 'Comprobante no encontrado' })
  async getReceipt(
    @Param('id') id: string,
    @Query() query: QuerySaleDetailHttpDto,
    @CurrentUser() user: { id: string; role: Role; locationId: string | null },
  ) {
    return this.getSaleReceiptUseCase.execute(id, user, query.companyId);
  }

  @Get(':id')
  @Roles(Role.ADMIN, Role.ENCARGADO_ALMACEN, Role.VENDEDOR, Role.TECNICO)
  @ApiOperation({
    summary: 'Obtener detalle de venta por UUID o receiptNumber (con returnedQuantity y remainingQuantity por ítem)',
  })
  @ApiParam({
    name: 'id',
    description: 'UUID de la venta o número de comprobante (ej. B001-00000001)',
  })
  @ApiResponse({ status: 200, description: 'Detalle completo de la venta' })
  @ApiResponse({ status: 403, description: 'Sin acceso al comprobante de otro puesto' })
  @ApiResponse({ status: 404, description: 'Venta no encontrada' })
  async findOne(
    @Param('id') id: string,
    @Query() query: QuerySaleDetailHttpDto,
    @CurrentUser() user: { id: string; role: Role; locationId: string | null },
  ) {
    return this.getSaleDetailUseCase.execute(id, user, query.companyId);
  }
}
