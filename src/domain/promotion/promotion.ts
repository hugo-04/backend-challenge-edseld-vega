import { randomUUID } from 'node:crypto';
import { InvalidTotalSlotsError, PromotionEndedError, PromotionNotStartedError } from './promotion.errors';
import { PromotionWindow } from './promotion-window';

export const MAX_SLOTS_PER_PROMOTION = 100_000;

export interface NewPromotion {
  name: string;
  totalSlots: number;
  startsAt: Date | null;
  endsAt: Date;
}

export interface PromotionSnapshot {
  id: string;
  name: string;
  totalSlots: number;
  startsAt: Date;
  endsAt: Date;
}

export class Promotion {
  private constructor(
    readonly id: string,
    readonly name: string,
    readonly totalSlots: number,
    readonly window: PromotionWindow,
  ) {}

  static create(data: NewPromotion, now: Date): Promotion {
    if (!Number.isInteger(data.totalSlots) || data.totalSlots < 1 || data.totalSlots > MAX_SLOTS_PER_PROMOTION) {
      throw new InvalidTotalSlotsError(MAX_SLOTS_PER_PROMOTION);
    }
    return new Promotion(randomUUID(), data.name, data.totalSlots, PromotionWindow.create(data.startsAt, data.endsAt, now));
  }

  static restore(s: PromotionSnapshot): Promotion {
    return new Promotion(s.id, s.name, s.totalSlots, PromotionWindow.restore(s.startsAt, s.endsAt));
  }

  get startsAt(): Date {
    return this.window.startsAt;
  }

  get endsAt(): Date {
    return this.window.endsAt;
  }

  isActiveAt(now: Date): boolean {
    return this.window.containsInstant(now);
  }

  ensureAcceptsClaimsAt(now: Date): void {
    if (!this.window.hasStartedAt(now)) throw new PromotionNotStartedError(this.id);
    if (this.window.hasEndedAt(now)) throw new PromotionEndedError(this.id);
  }

  toSnapshot(): PromotionSnapshot {
    return { id: this.id, name: this.name, totalSlots: this.totalSlots, startsAt: this.startsAt, endsAt: this.endsAt };
  }
}
