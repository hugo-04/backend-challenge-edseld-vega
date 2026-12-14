import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post } from '@nestjs/common';
import { CreatePromotionUseCase } from '../../../application/use-cases/promotions/create-promotion.use-case';
import { GetPromotionReportUseCase } from '../../../application/use-cases/promotions/get-promotion-report.use-case';
import { GetPromotionUseCase } from '../../../application/use-cases/promotions/get-promotion.use-case';
import { CreatePromotionRequest, PromotionReportResponse, PromotionResponse } from '../contract/api-types';
import { HttpMapper } from '../mappers/http.mapper';

@Controller('promotions')
export class PromotionsController {
  constructor(
    private readonly createPromotion: CreatePromotionUseCase,
    private readonly getPromotion: GetPromotionUseCase,
    private readonly getPromotionReport: GetPromotionReportUseCase,
    private readonly mapper: HttpMapper,
  ) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  async create(@Body() body: CreatePromotionRequest): Promise<PromotionResponse> {
    return this.mapper.toPromotionDto(await this.createPromotion.execute(this.mapper.toCreatePromotionCommand(body)));
  }

  @Get(':promotionId')
  async get(@Param('promotionId') promotionId: string): Promise<PromotionResponse> {
    return this.mapper.toPromotionDto(await this.getPromotion.execute(promotionId));
  }

  @Get(':promotionId/report')
  async report(@Param('promotionId') promotionId: string): Promise<PromotionReportResponse> {
    return this.mapper.toReportDto(await this.getPromotionReport.execute(promotionId));
  }
}
