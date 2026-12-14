import { InvalidPromotionWindowError } from './promotion.errors';

/** Value object: [startsAt, endsAt). */
export class PromotionWindow {
  private constructor(
    readonly startsAt: Date,
    readonly endsAt: Date,
  ) {}

  static create(startsAt: Date | null, endsAt: Date, now: Date): PromotionWindow {
    const start = startsAt ?? now;
    if (endsAt.getTime() <= start.getTime()) throw new InvalidPromotionWindowError();
    return new PromotionWindow(start, endsAt);
  }

  /** No revalida contra `now`. */
  static restore(startsAt: Date, endsAt: Date): PromotionWindow {
    return new PromotionWindow(startsAt, endsAt);
  }

  hasStartedAt(now: Date): boolean {
    return this.startsAt.getTime() <= now.getTime();
  }

  hasEndedAt(now: Date): boolean {
    return this.endsAt.getTime() <= now.getTime();
  }

  containsInstant(now: Date): boolean {
    return this.hasStartedAt(now) && !this.hasEndedAt(now);
  }
}
