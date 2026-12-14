import { addProfile, createMapper, Mapper } from '@automapper/core';
import { pojos } from '@automapper/pojos';
import { Injectable } from '@nestjs/common';
import { CreatePromotionCommand } from '../../../application/use-cases/promotions/create-promotion.use-case';
import { PromotionReportView, PromotionView } from '../../../application/use-cases/promotions/promotion-view';
import { Claim, ClaimSnapshot } from '../../../domain/claim/claim';
import {
  ClaimResponse,
  CreatePromotionRequest,
  PromotionReportResponse,
  PromotionResponse,
} from '../contract/api-types';
import { HttpModel, PromotionReportSource, PromotionViewSource, registerHttpMetadata } from './http-models';
import { claimProfile } from './profiles/claim.profile';
import { promotionProfile } from './profiles/promotion.profile';

/** Equivalente a un @Mapper de MapStruct; los mapeos están en ./profiles. */
@Injectable()
export class HttpMapper {
  private readonly mapper: Mapper;

  constructor() {
    registerHttpMetadata();
    this.mapper = createMapper({ strategyInitializer: pojos() });
    addProfile(this.mapper, claimProfile);
    addProfile(this.mapper, promotionProfile);
  }

  toCreatePromotionCommand(body: CreatePromotionRequest): CreatePromotionCommand {
    return this.mapper.map<CreatePromotionRequest, CreatePromotionCommand>(
      body,
      HttpModel.CreatePromotionRequestDto,
      HttpModel.CreatePromotionCommand,
    );
  }

  toClaimDto(claim: Claim): ClaimResponse {
    return this.mapper.map<ClaimSnapshot, ClaimResponse>(claim.toSnapshot(), HttpModel.ClaimSnapshot, HttpModel.ClaimDto);
  }

  toPromotionDto(view: PromotionView): PromotionResponse {
    return this.mapper.map<PromotionViewSource, PromotionResponse>(
      toPromotionViewSource(view),
      HttpModel.PromotionViewSource,
      HttpModel.PromotionDto,
    );
  }

  toReportDto(view: PromotionReportView): PromotionReportResponse {
    const source: PromotionReportSource = {
      promotion: toPromotionViewSource(view.promotion),
      claims: view.claims,
      slots: view.slots,
    };
    return this.mapper.map<PromotionReportSource, PromotionReportResponse>(
      source,
      HttpModel.PromotionReportSource,
      HttpModel.PromotionReportDto,
    );
  }
}

/** Desde el snapshot: la entidad tiene getters y value objects. */
function toPromotionViewSource({ promotion, active }: PromotionView): PromotionViewSource {
  return { ...promotion.toSnapshot(), active };
}
