import { createMap, forMember, mapFrom, mapWith, MappingProfile } from '@automapper/core';
import { CreatePromotionCommand } from '../../../../application/use-cases/promotions/create-promotion.use-case';
import { ClaimCounts, SlotCounts } from '../../../../domain/promotion/promotion-report';
import { CreatePromotionRequest, PromotionReportResponse, PromotionResponse } from '../../contract/api-types';
import { HttpModel, PromotionReportSource, PromotionViewSource } from '../http-models';

export const promotionProfile: MappingProfile = (mapper) => {
  createMap<CreatePromotionRequest, CreatePromotionCommand>(
    mapper,
    HttpModel.CreatePromotionRequestDto,
    HttpModel.CreatePromotionCommand,
    forMember((d) => d.startsAt, mapFrom((s) => (s.startsAt ? new Date(s.startsAt) : null))),
    forMember((d) => d.endsAt, mapFrom((s) => new Date(s.endsAt))),
  );

  createMap<PromotionViewSource, PromotionResponse>(
    mapper,
    HttpModel.PromotionViewSource,
    HttpModel.PromotionDto,
    forMember((d) => d.startsAt, mapFrom((s) => s.startsAt.toISOString())),
    forMember((d) => d.endsAt, mapFrom((s) => s.endsAt.toISOString())),
  );

  createMap<ClaimCounts, ClaimCounts>(mapper, HttpModel.ClaimCounts, HttpModel.ClaimCountsDto);
  createMap<SlotCounts, SlotCounts>(mapper, HttpModel.SlotCounts, HttpModel.SlotCountsDto);

  createMap<PromotionReportSource, PromotionReportResponse>(
    mapper,
    HttpModel.PromotionReportSource,
    HttpModel.PromotionReportDto,
    forMember((d) => d.promotion, mapWith(HttpModel.PromotionDto, HttpModel.PromotionViewSource, (s) => s.promotion)),
    forMember((d) => d.claims, mapWith(HttpModel.ClaimCountsDto, HttpModel.ClaimCounts, (s) => s.claims)),
    forMember((d) => d.slots, mapWith(HttpModel.SlotCountsDto, HttpModel.SlotCounts, (s) => s.slots)),
  );
};
