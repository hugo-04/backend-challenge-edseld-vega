import { Logger } from '@nestjs/common';
import { ConfirmationRequest, ProviderOutcome } from '../../application/ports/confirmation-provider';
import { components } from './contract/provider-api.generated';
import { ProviderThrottledError, ProviderUnavailableError } from './provider.errors';

type ProviderRequestBody = components['schemas']['ConfirmationRequest'];
type ProviderConfirmation = components['schemas']['Confirmation'];

/** Traduce HTTP ⇄ dominio. 429 y 200 REJECTED no están en el contrato, pero el proveedor los devuelve. */
export class HttpConfirmationProvider {
  private readonly logger = new Logger(HttpConfirmationProvider.name);

  constructor(private readonly baseUrl: string) {}

  async confirm(request: ConfirmationRequest, signal?: AbortSignal): Promise<ProviderOutcome> {
    const body: ProviderRequestBody = {
      claim_ref: request.claimRef,
      user_id: request.userId,
      promo_id: request.promoId,
    };

    let res: Response;
    try {
      res = await fetch(`${this.baseUrl}/v1/confirmations`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal,
      });
    } catch (err) {
      throw new ProviderUnavailableError(`network: ${(err as Error).message}`);
    }

    const payload = (await res.json().catch(() => null)) as Partial<ProviderConfirmation> | null;
    const status = payload?.status;

    if (res.status === 200 && status === 'CONFIRMED') return { kind: 'CONFIRMED' };
    if (res.status === 200 && status === 'REJECTED') {
      // Observado en el real: manda el status del cuerpo (un 409 posterior lo confirma).
      this.logger.warn(`El proveedor respondió 200 con status REJECTED para ${request.claimRef}`);
      return { kind: 'REJECTED' };
    }
    if (res.status === 422) return { kind: 'REJECTED' };
    if (res.status === 409 && (status === 'CONFIRMED' || status === 'REJECTED')) return { kind: status };
    if (res.status === 429) throw new ProviderThrottledError();
    if (res.status >= 500) throw new ProviderUnavailableError(`http ${res.status}`);

    this.logger.error(
      `Respuesta fuera de contrato para ${request.claimRef}: ${res.status} ${JSON.stringify(payload)}`,
    );
    return { kind: 'RETRY', cause: 'UNEXPECTED', detail: `http ${res.status}` };
  }
}
