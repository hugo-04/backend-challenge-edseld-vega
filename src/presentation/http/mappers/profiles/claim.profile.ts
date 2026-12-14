import { createMap, forMember, mapFrom, MappingProfile } from '@automapper/core';
import { ClaimSnapshot } from '../../../../domain/claim/claim';
import { ClaimResponse } from '../../contract/api-types';
import { HttpModel } from '../http-models';

/** Solo lo que cambia: fechas a ISO y nulls explícitos. */
export const claimProfile: MappingProfile = (mapper) => {
  createMap<ClaimSnapshot, ClaimResponse>(
    mapper,
    HttpModel.ClaimSnapshot,
    HttpModel.ClaimDto,
    forMember((d) => d.failureReason, mapFrom((s) => s.failureReason ?? null)),
    forMember((d) => d.waitlistPosition, mapFrom((s) => s.waitlistPosition ?? null)),
    forMember((d) => d.createdAt, mapFrom((s) => s.createdAt.toISOString())),
    forMember((d) => d.updatedAt, mapFrom((s) => s.updatedAt.toISOString())),
  );
};
