import { Claim } from '../../domain/claim/claim';

export interface ReservationResult {
  claimId: string;
  /** false si la persona ya tenía un reclamo. */
  created: boolean;
}

export abstract class ClaimRepository {
  abstract findById(id: string): Promise<Claim | null>;

  abstract findByUser(promotionId: string, userId: string): Promise<Claim | null>;

  /** Crea el reclamo y reserva un cupo en la MISMA transacción; nunca reserva más que el total. */
  abstract createAndReserve(promotionId: string, userId: string): Promise<ReservationResult>;
}
