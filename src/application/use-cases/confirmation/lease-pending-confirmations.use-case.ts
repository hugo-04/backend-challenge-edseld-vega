import { ConfirmationProvider } from '../../ports/confirmation-provider';
import { ConfirmationQueue, PendingConfirmation } from '../../ports/confirmation-queue';

/** Con capacidad 0 los reclamos siguen PENDING sin gastar intentos. */
export class LeasePendingConfirmationsUseCase {
  constructor(
    private readonly queue: ConfirmationQueue,
    private readonly provider: ConfirmationProvider,
    private readonly leaseMs: number,
  ) {}

  async execute(): Promise<PendingConfirmation[]> {
    const capacity = this.provider.availableCapacity();
    if (capacity <= 0) return [];
    return this.queue.lease(capacity, this.leaseMs);
  }
}
