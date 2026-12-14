import { components } from './cupos-api.generated';

/** Alias de los tipos generados desde el contrato. */
type Schemas = components['schemas'];

export type CreatePromotionRequest = Schemas['CreatePromotionRequest'];
export type PromotionResponse = Schemas['Promotion'];
export type PromotionReportResponse = Schemas['PromotionReport'];
export type CreateClaimRequest = Schemas['CreateClaimRequest'];
export type ClaimResponse = Schemas['Claim'];
export type HealthResponse = Schemas['Health'];
export type ErrorResponse = Schemas['Error'];
