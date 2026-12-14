import { Claim } from '../../../domain/claim/claim';
import { PromotionNotFoundError } from '../../../domain/promotion/promotion.errors';
import { ClaimRepository } from '../../ports/claim.repository';
import { Clock } from '../../ports/clock';
import { PromotionRepository } from '../../ports/promotion.repository';

export interface ClaimSlotCommand {
  promotionId: string;
  userId: string;
}

export interface ClaimSlotResult {
  claim: Claim;
  /** false = reclamo ya existente. */
  created: boolean;
}

/** Solo reserva en la base; el proveedor lo llama el worker (respuesta < 1 s). */
export class ClaimSlotUseCase {
  constructor(
    private readonly promotions: PromotionRepository,
    private readonly claims: ClaimRepository,
    private readonly clock: Clock,
  ) {}

  async execute({ promotionId, userId }: ClaimSlotCommand): Promise<ClaimSlotResult> {
    const promotion = await this.promotions.findById(promotionId);
    if (!promotion) throw new PromotionNotFoundError(promotionId);

    // Idempotente: un reclamo por persona, aun fuera de vigencia o FAILED.
    const existing = await this.claims.findByUser(promotionId, userId);
    if (existing) return { claim: existing, created: false };

    promotion.ensureAcceptsClaimsAt(await this.clock.now());

    const { claimId, created } = await this.claims.createAndReserve(promotionId, userId);
    const claim = await this.claims.findById(claimId);
    if (!claim) throw new Error(`El reclamo ${claimId} no se encontró tras crearlo`);
    return { claim, created };
  }
}
