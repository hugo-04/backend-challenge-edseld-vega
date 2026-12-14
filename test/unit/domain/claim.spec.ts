import { Claim, ClaimStatus, FailureReason, isFinalStatus } from '../../../src/domain/claim/claim';

const make = (status: ClaimStatus, failureReason: FailureReason | null = null) =>
  new Claim('c-1', 'p-1', 'u-1', status, false, failureReason, null, new Date(), new Date());

describe('Claim', () => {
  it.each([
    [ClaimStatus.PENDING, false],
    [ClaimStatus.WAITING, false],
    [ClaimStatus.CONFIRMED, true],
    [ClaimStatus.FAILED, true],
  ])('%s es final = %p', (status, final) => {
    expect(make(status).isFinal()).toBe(final);
    expect(isFinalStatus(status)).toBe(final);
  });

  it('el claim_ref enviado al proveedor es el id del reclamo', () => {
    expect(make(ClaimStatus.PENDING).claimRef).toBe('c-1');
  });
});
