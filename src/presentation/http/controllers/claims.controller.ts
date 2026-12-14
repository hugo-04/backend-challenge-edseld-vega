import { Body, Controller, Get, HttpStatus, Logger, MessageEvent, Param, Post, Res, Sse } from '@nestjs/common';
import type { Response } from 'express';
import { EMPTY, Observable, catchError, distinctUntilChanged, from, map, switchMap, takeWhile, timer } from 'rxjs';
import { ClaimSlotUseCase } from '../../../application/use-cases/claims/claim-slot.use-case';
import { GetClaimUseCase } from '../../../application/use-cases/claims/get-claim.use-case';
import { ClaimResponse, CreateClaimRequest } from '../contract/api-types';
import { HttpMapper } from '../mappers/http.mapper';

const SSE_POLL_MS = 1000;

@Controller()
export class ClaimsController {
  private readonly logger = new Logger(ClaimsController.name);

  constructor(
    private readonly claimSlot: ClaimSlotUseCase,
    private readonly getClaim: GetClaimUseCase,
    private readonly mapper: HttpMapper,
  ) {}

  /** 201 nuevo, 200 existente. */
  @Post('promotions/:promotionId/claims')
  async create(
    @Param('promotionId') promotionId: string,
    @Body() body: CreateClaimRequest,
    @Res({ passthrough: true }) res: Response,
  ): Promise<ClaimResponse> {
    const { claim, created } = await this.claimSlot.execute({ promotionId, userId: body.userId });
    res.status(created ? HttpStatus.CREATED : HttpStatus.OK);
    return this.mapper.toClaimDto(claim);
  }

  @Get('claims/:claimId')
  async get(@Param('claimId') claimId: string): Promise<ClaimResponse> {
    return this.mapper.toClaimDto(await this.getClaim.execute(claimId));
  }

  /** SSE: valida que exista (404), emite solo cambios y cierra en estado final. */
  @Sse('claims/:claimId/events')
  async events(@Param('claimId') claimId: string): Promise<Observable<MessageEvent>> {
    await this.getClaim.execute(claimId);
    return timer(0, SSE_POLL_MS).pipe(
      switchMap(() => from(this.getClaim.execute(claimId))),
      distinctUntilChanged((a, b) => a.status === b.status && a.waitlistPosition === b.waitlistPosition),
      takeWhile((claim) => !claim.isFinal(), true),
      map((claim) => ({ data: this.mapper.toClaimDto(claim) })),
      // No exponer el error interno al navegador.
      catchError((err: Error) => {
        this.logger.error(`SSE del reclamo ${claimId}: ${err.message}`);
        return EMPTY;
      }),
    );
  }
}
