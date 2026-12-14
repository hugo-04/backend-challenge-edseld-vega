import { Claim } from '../../../domain/claim/claim';
import { ClaimNotFoundError } from '../../../domain/claim/claim.errors';
import { ClaimRepository } from '../../ports/claim.repository';

export class GetClaimUseCase {
  constructor(private readonly claims: ClaimRepository) {}

  async execute(claimId: string): Promise<Claim> {
    const claim = await this.claims.findById(claimId);
    if (!claim) throw new ClaimNotFoundError(claimId);
    return claim;
  }
}
