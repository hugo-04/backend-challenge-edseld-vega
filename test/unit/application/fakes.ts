import { ClaimRepository, ReservationResult } from '../../../src/application/ports/claim.repository';
import { Clock } from '../../../src/application/ports/clock';
import {
  ConfirmationProvider,
  ConfirmationRequest,
  ProviderCircuitState,
  ProviderOutcome,
  RetryCause,
} from '../../../src/application/ports/confirmation-provider';
import { ConfirmationQueue, PendingConfirmation } from '../../../src/application/ports/confirmation-queue';
import { PromotionReportReader, PromotionRepository } from '../../../src/application/ports/promotion.repository';
import { QuarantineReleaseResult, SlotLifecycleRepository } from '../../../src/application/ports/slot-lifecycle.repository';
import { RetryPolicy } from '../../../src/application/policies/retry-policy';
import { Claim, ClaimStatus } from '../../../src/domain/claim/claim';
import { Promotion } from '../../../src/domain/promotion/promotion';
import { PromotionCounts } from '../../../src/domain/promotion/promotion-report';

export class FixedClock extends Clock {
  constructor(public current: Date) {
    super();
  }
  async now(): Promise<Date> {
    return this.current;
  }
}

export class InMemoryPromotionRepository extends PromotionRepository {
  readonly items = new Map<string, Promotion>();
  async save(promotion: Promotion): Promise<void> {
    this.items.set(promotion.id, promotion);
  }
  async findById(id: string): Promise<Promotion | null> {
    return this.items.get(id) ?? null;
  }
}

export class StubReportReader extends PromotionReportReader {
  constructor(public counts: PromotionCounts) {
    super();
  }
  readonly asked: string[] = [];
  async countsFor(promotionId: string): Promise<PromotionCounts> {
    this.asked.push(promotionId);
    return this.counts;
  }
}

export class InMemoryClaimRepository extends ClaimRepository {
  readonly claims = new Map<string, Claim>();
  createCalls = 0;
  constructor(public freeSlots = 1) {
    super();
  }
  async findById(id: string): Promise<Claim | null> {
    return this.claims.get(id) ?? null;
  }
  async findByUser(promotionId: string, userId: string): Promise<Claim | null> {
    return [...this.claims.values()].find((c) => c.promotionId === promotionId && c.userId === userId) ?? null;
  }
  async createAndReserve(promotionId: string, userId: string): Promise<ReservationResult> {
    this.createCalls++;
    const id = `c-${this.claims.size + 1}`;
    const pending = this.freeSlots > 0;
    if (pending) this.freeSlots--;
    const waiting = [...this.claims.values()].filter((c) => c.status === ClaimStatus.WAITING).length;
    const now = new Date();
    this.claims.set(
      id,
      new Claim(id, promotionId, userId, pending ? ClaimStatus.PENDING : ClaimStatus.WAITING, false, null, pending ? null : waiting + 1, now, now),
    );
    return { claimId: id, created: true };
  }
  seed(claim: Claim): void {
    this.claims.set(claim.id, claim);
  }
}

export class RecordingQueue extends ConfirmationQueue {
  readonly calls: Array<{ op: string; args: unknown[] }> = [];
  toLease: PendingConfirmation[] = [];
  async lease(limit: number, leaseMs: number): Promise<PendingConfirmation[]> {
    this.calls.push({ op: 'lease', args: [limit, leaseMs] });
    return this.toLease.slice(0, limit);
  }
  async markConfirmed(claimId: string): Promise<boolean> {
    this.calls.push({ op: 'markConfirmed', args: [claimId] });
    return true;
  }
  async markRejected(claimId: string, quarantineSeconds: number): Promise<boolean> {
    this.calls.push({ op: 'markRejected', args: [claimId, quarantineSeconds] });
    return true;
  }
  async scheduleRetry(claimId: string, delayMs: number, reason: string): Promise<void> {
    this.calls.push({ op: 'scheduleRetry', args: [claimId, delayMs, reason] });
  }
}

export class ScriptedProvider extends ConfirmationProvider {
  readonly requests: ConfirmationRequest[] = [];
  capacity = 10;
  constructor(public outcome: ProviderOutcome = { kind: 'CONFIRMED' }) {
    super();
  }
  async confirm(request: ConfirmationRequest): Promise<ProviderOutcome> {
    this.requests.push(request);
    return this.outcome;
  }
  availableCapacity(): number {
    return this.capacity;
  }
  circuitState(): ProviderCircuitState {
    return 'CLOSED';
  }
}

export class RecordingRetryPolicy extends RetryPolicy {
  readonly asked: Array<{ attempt: number; cause: RetryCause }> = [];
  constructor(private readonly delay = 1234) {
    super();
  }
  delayMs(attempt: number, cause: RetryCause): number {
    this.asked.push({ attempt, cause });
    return this.delay;
  }
}

export class ScriptedSlotLifecycle extends SlotLifecycleRepository {
  expireCalls = 0;
  releaseCalls = 0;
  assignCalls = 0;
  constructor(
    public expired: number,
    public releases: QuarantineReleaseResult[],
    public assigns: boolean[],
  ) {
    super();
  }
  async expireWaitingClaims(): Promise<number> {
    this.expireCalls++;
    return this.expired;
  }
  async releaseOneQuarantinedSlot(): Promise<QuarantineReleaseResult> {
    this.releaseCalls++;
    return this.releases.shift() ?? 'NONE';
  }
  async assignOneFreeSlotToWaiting(): Promise<boolean> {
    this.assignCalls++;
    return this.assigns.shift() ?? false;
  }
}
