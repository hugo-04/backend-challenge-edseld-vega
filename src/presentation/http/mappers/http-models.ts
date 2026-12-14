import { PojosMetadataMap } from '@automapper/pojos';
import { CreatePromotionCommand } from '../../../application/use-cases/promotions/create-promotion.use-case';
import { ClaimSnapshot } from '../../../domain/claim/claim';
import { ClaimCounts, SlotCounts } from '../../../domain/promotion/promotion-report';
import { PromotionSnapshot } from '../../../domain/promotion/promotion';
import {
  ClaimResponse,
  CreatePromotionRequest,
  PromotionReportResponse,
  PromotionResponse,
} from '../contract/api-types';

/** Solo se escriben las propiedades declaradas aquí: nada del dominio se cuela. */
export const HttpModel = {
  ClaimSnapshot: 'ClaimSnapshot',
  PromotionViewSource: 'PromotionViewSource',
  PromotionReportSource: 'PromotionReportSource',
  ClaimCounts: 'ClaimCounts',
  SlotCounts: 'SlotCounts',
  CreatePromotionCommand: 'CreatePromotionCommand',
  ClaimDto: 'ClaimDto',
  PromotionDto: 'PromotionDto',
  PromotionReportDto: 'PromotionReportDto',
  ClaimCountsDto: 'ClaimCountsDto',
  SlotCountsDto: 'SlotCountsDto',
  CreatePromotionRequestDto: 'CreatePromotionRequestDto',
} as const;

export interface PromotionViewSource extends PromotionSnapshot {
  active: boolean;
}

export interface PromotionReportSource {
  promotion: PromotionViewSource;
  claims: ClaimCounts;
  slots: SlotCounts;
}

const CLAIM_COUNT_FIELDS = {
  confirmed: Number,
  pending: Number,
  pendingReassigned: Number,
  waiting: Number,
  failed: Number,
  failedRejectedByProvider: Number,
  failedPromotionExpired: Number,
} as const;

const SLOT_COUNT_FIELDS = { total: Number, free: Number, held: Number, confirmed: Number, quarantine: Number } as const;

let registered = false;

// PojosMetadataMap es global: registrar una sola vez.
export function registerHttpMetadata(): void {
  if (registered) return;
  registered = true;

  PojosMetadataMap.create<ClaimSnapshot>(HttpModel.ClaimSnapshot, {
    id: String,
    promotionId: String,
    userId: String,
    status: String,
    reassigned: Boolean,
    failureReason: String,
    waitlistPosition: Number,
    createdAt: Date,
    updatedAt: Date,
  });
  PojosMetadataMap.create<ClaimResponse>(HttpModel.ClaimDto, {
    id: String,
    promotionId: String,
    userId: String,
    status: String,
    reassigned: Boolean,
    failureReason: String,
    waitlistPosition: Number,
    createdAt: String,
    updatedAt: String,
  });

  PojosMetadataMap.create<PromotionViewSource>(HttpModel.PromotionViewSource, {
    id: String,
    name: String,
    totalSlots: Number,
    startsAt: Date,
    endsAt: Date,
    active: Boolean,
  });
  PojosMetadataMap.create<PromotionResponse>(HttpModel.PromotionDto, {
    id: String,
    name: String,
    totalSlots: Number,
    startsAt: String,
    endsAt: String,
    active: Boolean,
  });

  PojosMetadataMap.create<ClaimCounts>(HttpModel.ClaimCounts, CLAIM_COUNT_FIELDS);
  PojosMetadataMap.create<ClaimCounts>(HttpModel.ClaimCountsDto, CLAIM_COUNT_FIELDS);
  PojosMetadataMap.create<SlotCounts>(HttpModel.SlotCounts, SLOT_COUNT_FIELDS);
  PojosMetadataMap.create<SlotCounts>(HttpModel.SlotCountsDto, SLOT_COUNT_FIELDS);

  PojosMetadataMap.create<PromotionReportSource>(HttpModel.PromotionReportSource, {
    promotion: HttpModel.PromotionViewSource,
    claims: HttpModel.ClaimCounts,
    slots: HttpModel.SlotCounts,
  });
  PojosMetadataMap.create<PromotionReportResponse>(HttpModel.PromotionReportDto, {
    promotion: HttpModel.PromotionDto,
    claims: HttpModel.ClaimCountsDto,
    slots: HttpModel.SlotCountsDto,
  });

  PojosMetadataMap.create<CreatePromotionRequest>(HttpModel.CreatePromotionRequestDto, {
    name: String,
    totalSlots: Number,
    startsAt: String,
    endsAt: String,
  });
  PojosMetadataMap.create<CreatePromotionCommand>(HttpModel.CreatePromotionCommand, {
    name: String,
    totalSlots: Number,
    startsAt: Date,
    endsAt: Date,
  });
}
