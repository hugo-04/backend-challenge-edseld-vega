import { RunSlotMaintenanceUseCase } from '../../../src/application/use-cases/maintenance/run-slot-maintenance.use-case';
import { ScriptedSlotLifecycle } from './fakes';

describe('RunSlotMaintenanceUseCase', () => {
  it('vence la espera, libera/reasigna cuarentenas hasta NONE y luego rebalancea', async () => {
    const slots = new ScriptedSlotLifecycle(4, ['REASSIGNED', 'FREED', 'REASSIGNED', 'NONE', 'REASSIGNED'], [true, true, false]);
    expect(await new RunSlotMaintenanceUseCase(slots).execute()).toEqual({ expired: 4, reassigned: 2, freed: 1, rebalanced: 2 });
    expect(slots.releaseCalls).toBe(4); // cortó en NONE
    expect(slots.assignCalls).toBe(3);
  });

  it('corta en BUSY (otra instancia mueve cupos)', async () => {
    const slots = new ScriptedSlotLifecycle(0, ['BUSY', 'REASSIGNED'], []);
    expect(await new RunSlotMaintenanceUseCase(slots).execute()).toEqual({ expired: 0, reassigned: 0, freed: 0, rebalanced: 0 });
    expect(slots.releaseCalls).toBe(1);
  });

  it('respeta el tope por vuelta', async () => {
    const slots = new ScriptedSlotLifecycle(0, Array(10).fill('FREED'), Array(10).fill(true));
    expect(await new RunSlotMaintenanceUseCase(slots, 3).execute()).toEqual({ expired: 0, reassigned: 0, freed: 3, rebalanced: 3 });
  });
});
