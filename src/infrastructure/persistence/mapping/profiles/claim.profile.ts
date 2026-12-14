import { createMap, forMember, mapFrom, mapWithArguments, MappingProfile } from '@automapper/core';
import { ClaimSnapshot } from '../../../../domain/claim/claim';
import { ClaimOrmEntity } from '../../entities/claim.orm-entity';
import { PersistenceModels } from '../persistence-models';

// La posición en la espera no es columna: se calcula aparte y llega como argumento del mapeo.
export interface ClaimMappingArgs extends Record<string, unknown> {
  waitlistPosition: number | null;
}

// Los campos de la cola (attempts, locked_until, last_error...) no salen de persistencia.
export const claimProfile: MappingProfile = (mapper) => {
  createMap<ClaimOrmEntity, ClaimSnapshot>(
    mapper,
    PersistenceModels.ClaimOrm,
    PersistenceModels.ClaimSnapshot,
    forMember(
      (d) => d.failureReason,
      mapFrom((s) => s.failureReason ?? null),
    ),
    forMember(
      (d) => d.waitlistPosition,
      mapWithArguments<ClaimOrmEntity, ClaimSnapshot, number | null>(
        (_s, args) => (args as ClaimMappingArgs).waitlistPosition ?? null,
      ),
    ),
  );
};
