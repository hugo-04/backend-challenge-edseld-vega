import { readFileSync } from 'node:fs';
import { parse } from 'yaml';
import { ClaimStatus, FailureReason } from '../../../src/domain/claim/claim';
import { HttpMapper } from '../../../src/presentation/http/mappers/http.mapper';
import { CUPOS_API_CONTRACT_PATH } from '../../../src/presentation/http/openapi/contract-location';
import { aClaim, aPromotion, aReport, CLAIM_ID, PROMO_ID } from './fixtures';

const schemas = parse(readFileSync(CUPOS_API_CONTRACT_PATH, 'utf8')).components.schemas;
const contractKeys = (schema: string): string[] => Object.keys(schemas[schema].properties).sort();

describe('HttpMapper (automapper, perfiles declarativos)', () => {
  const mapper = new HttpMapper();

  describe('CreatePromotionRequest → CreatePromotionCommand', () => {
    it('convierte las fechas ISO en Date y deja startsAt en null si no viene', () => {
      expect(mapper.toCreatePromotionCommand({ name: 'Navidad', totalSlots: 5, endsAt: '2026-12-24T17:00:00Z' })).toEqual({
        name: 'Navidad',
        totalSlots: 5,
        startsAt: null,
        endsAt: new Date('2026-12-24T17:00:00Z'),
      });
    });

    it('convierte startsAt cuando viene', () => {
      const command = mapper.toCreatePromotionCommand({
        name: 'N',
        totalSlots: 1,
        startsAt: '2026-12-24T15:00:00Z',
        endsAt: '2026-12-24T17:00:00Z',
      });
      expect(command.startsAt).toEqual(new Date('2026-12-24T15:00:00Z'));
    });
  });

  describe('Promotion → schema Promotion', () => {
    it('mapea con fechas ISO 8601', () => {
      expect(mapper.toPromotionDto({ promotion: aPromotion(), active: false })).toEqual({
        id: PROMO_ID,
        name: 'Navidad 2026',
        totalSlots: 500,
        startsAt: '2026-12-24T15:00:00.000Z',
        endsAt: '2026-12-24T17:00:00.000Z',
        active: false,
      });
    });

    it('tiene exactamente las propiedades del contrato (no se cuelan `window` ni getters del dominio)', () => {
      const dto = mapper.toPromotionDto({ promotion: aPromotion(), active: true });
      expect(Object.keys(dto).sort()).toEqual(contractKeys('Promotion'));
    });
  });

  describe('PromotionReportView → schema PromotionReport', () => {
    it('mapea la promoción y los conteos anidados', () => {
      const dto = mapper.toReportDto(aReport());
      expect(dto.promotion).toEqual(mapper.toPromotionDto(aReport().promotion));
      expect(dto.claims).toEqual({
        confirmed: 480,
        pending: 15,
        pendingReassigned: 3,
        waiting: 1200,
        failed: 7,
        failedRejectedByProvider: 7,
        failedPromotionExpired: 0,
      });
      expect(dto.slots).toEqual({ total: 500, free: 0, held: 15, confirmed: 480, quarantine: 5 });
    });

    it('cada nivel tiene exactamente las propiedades del contrato', () => {
      const dto = mapper.toReportDto(aReport());
      expect(Object.keys(dto).sort()).toEqual(contractKeys('PromotionReport'));
      expect(Object.keys(dto.promotion).sort()).toEqual(contractKeys('Promotion'));
      expect(Object.keys(dto.claims).sort()).toEqual(contractKeys('ClaimCounts'));
      expect(Object.keys(dto.slots).sort()).toEqual(contractKeys('SlotCounts'));
    });
  });

  describe('Claim → schema Claim', () => {
    it('mapea un reclamo en espera, con su posición', () => {
      expect(mapper.toClaimDto(aClaim({ status: ClaimStatus.WAITING, waitlistPosition: 3 }))).toEqual({
        id: CLAIM_ID,
        promotionId: PROMO_ID,
        userId: 'u-1029',
        status: 'WAITING',
        reassigned: false,
        failureReason: null,
        waitlistPosition: 3,
        createdAt: '2026-12-24T15:00:01.123Z',
        updatedAt: '2026-12-24T15:00:02.456Z',
      });
    });

    it('incluye el motivo de falla', () => {
      const dto = mapper.toClaimDto(aClaim({ status: ClaimStatus.FAILED, failureReason: FailureReason.REJECTED_BY_PROVIDER }));
      expect(dto).toMatchObject({ status: 'FAILED', failureReason: 'REJECTED_BY_PROVIDER', waitlistPosition: null });
    });

    it('los campos null salen como null (el contrato los exige), no se omiten', () => {
      const dto = mapper.toClaimDto(aClaim({ status: ClaimStatus.PENDING }));
      expect(dto).toHaveProperty('failureReason', null);
      expect(dto).toHaveProperty('waitlistPosition', null);
      expect(Object.keys(dto).sort()).toEqual(contractKeys('Claim'));
    });
  });
});
