import { ConfirmationProvider, ProviderOutcome } from '../../ports/confirmation-provider';
import { PendingConfirmation } from '../../ports/confirmation-queue';
import { OutcomeHandler } from './outcome-handlers';

/** claimRef = id del reclamo: reintentar nunca confirma dos veces (409). */
export class ConfirmClaimUseCase {
  private readonly handlers: ReadonlyMap<ProviderOutcome['kind'], OutcomeHandler>;

  constructor(
    private readonly provider: ConfirmationProvider,
    handlers: OutcomeHandler[],
  ) {
    this.handlers = new Map(handlers.map((h) => [h.kind, h]));
  }

  async execute(item: PendingConfirmation): Promise<ProviderOutcome> {
    const outcome = await this.provider.confirm({
      claimRef: item.claimId,
      userId: item.userId,
      promoId: item.promotionId,
    });
    const handler = this.handlers.get(outcome.kind);
    if (!handler) throw new Error(`No hay handler para el resultado ${outcome.kind}`);
    await handler.handle(item, outcome as never);
    return outcome;
  }
}
