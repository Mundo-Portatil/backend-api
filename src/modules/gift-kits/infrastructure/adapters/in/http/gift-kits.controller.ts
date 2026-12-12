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
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { CurrentUser } from '../../../../../auth/infrastructure/adapters/in/http/decorators/current-user.decorator';
import { Roles } from '../../../../../auth/infrastructure/adapters/in/http/decorators/roles.decorator';
import { JwtAuthGuard } from '../../../../../auth/infrastructure/adapters/in/http/guards/jwt-auth.guard';
import { RolesGuard } from '../../../../../auth/infrastructure/adapters/in/http/guards/roles.guard';
import { CreateGiftKitUseCase } from '../../../../application/use-cases/create-gift-kit.use-case';
import { GetGiftKitDetailUseCase } from '../../../../application/use-cases/get-gift-kit-detail.use-case';
import { GetGiftKitsUseCase } from '../../../../application/use-cases/get-gift-kits.use-case';
import { UpdateGiftKitUseCase } from '../../../../application/use-cases/update-gift-kit.use-case';
import { CreateGiftKitHttpDto } from './dto/create-gift-kit.http-dto';
import { QueryGiftKitsHttpDto } from './dto/query-gift-kits.http-dto';
import { UpdateGiftKitHttpDto } from './dto/update-gift-kit.http-dto';

@ApiTags('Gift Kits')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('gift-kits')
export class GiftKitsController {
  constructor(
    private readonly createGiftKitUseCase: CreateGiftKitUseCase,
    private readonly getGiftKitsUseCase: GetGiftKitsUseCase,
    private readonly getGiftKitDetailUseCase: GetGiftKitDetailUseCase,
    private readonly updateGiftKitUseCase: UpdateGiftKitUseCase,
  ) {}

  @Post()
  @Roles(Role.ADMIN, Role.ENCARGADO_ALMACEN)
  @ApiOperation({ summary: 'Crear nuevo kit de regalo (ADMIN o ENCARGADO_ALMACEN)' })
  @ApiResponse({ status: 201, description: 'Kit de regalo creado exitosamente' })
  @ApiResponse({ status: 400, description: 'Datos inválidos, catálogo inactivo o ítems duplicados' })
  @ApiResponse({ status: 404, description: 'Producto del catálogo no encontrado' })
  @ApiResponse({ status: 409, description: 'Ya existe un kit de regalo con ese nombre' })
  async create(
    @Body() dto: CreateGiftKitHttpDto,
    @CurrentUser() user: { id: string },
    @Ip() ipAddress: string,
  ) {
    return this.createGiftKitUseCase.execute(dto, user?.id, ipAddress);
  }

  @Get()
  @Roles(Role.ADMIN, Role.ENCARGADO_ALMACEN, Role.VENDEDOR, Role.TECNICO)
  @ApiOperation({ summary: 'Listar kits de regalo con sus productos incluidos' })
  @ApiQuery({ name: 'active', required: false, type: Boolean })
  @ApiQuery({ name: 'search', required: false, type: String })
  @ApiResponse({ status: 200, description: 'Listado de kits de regalo' })
  async findAll(@Query() query: QueryGiftKitsHttpDto) {
    return this.getGiftKitsUseCase.execute(query);
  }

  @Get(':id')
  @Roles(Role.ADMIN, Role.ENCARGADO_ALMACEN, Role.VENDEDOR, Role.TECNICO)
  @ApiOperation({ summary: 'Obtener detalle de un kit de regalo' })
  @ApiResponse({ status: 200, description: 'Detalle del kit de regalo' })
  @ApiResponse({ status: 404, description: 'Kit de regalo no encontrado' })
  async findOne(@Param('id', new ParseUUIDPipe({ version: '4' })) id: string) {
    return this.getGiftKitDetailUseCase.execute(id);
  }

  @Patch(':id')
  @Roles(Role.ADMIN, Role.ENCARGADO_ALMACEN)
  @ApiOperation({ summary: 'Actualizar kit de regalo o sus ítems (ADMIN o ENCARGADO_ALMACEN)' })
  @ApiResponse({ status: 200, description: 'Kit de regalo actualizado exitosamente' })
  @ApiResponse({ status: 400, description: 'Datos inválidos o producto inactivo' })
  @ApiResponse({ status: 404, description: 'Kit o producto del catálogo no encontrado' })
  @ApiResponse({ status: 409, description: 'Colisión de nombre con otro kit' })
  async update(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() dto: UpdateGiftKitHttpDto,
    @CurrentUser() user: { id: string },
    @Ip() ipAddress: string,
  ) {
    return this.updateGiftKitUseCase.execute(id, dto, user?.id, ipAddress);
  }
}
