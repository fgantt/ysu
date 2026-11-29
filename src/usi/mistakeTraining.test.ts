import { describe, expect, it, vi } from 'vitest';
import { InitialPositionSFEN, Position } from 'tsshogi';
import { MistakeTrainingSession, emptyTraining, type TrainingState } from './mistakeTraining';
import type { AnalysisTransport } from './analysisSession';
import type { EngineConfig } from '../types/engine';
import type { TrainingExercise } from '../utils/mistakeTraining';

const exercise: TrainingExercise = { id: 'test-exercise', label: 'Move 1', rootSfen: InitialPositionSFEN.STANDARD, bestLine: ['2g2f', '8c8d'], playedMove: '7g7f', source: { ply: 1, engineName: 'Saved engine', loss: 200 }, updatedAt: 1, attempts: 0, solved: 0 };
const engine: EngineConfig = { id: 'engine', name: 'Engine', display_name: 'Engine', path: '/engine', enabled: true, is_builtin: false, is_favorite: false, created_at: '' };
async function settle() { for (let index = 0; index < 120; index++) await Promise.resolve(); }
function setup(options: { loss?: number; bounded?: boolean; mate?: boolean; unsupported?: boolean; manual?: boolean; white?: boolean; invalidPv?: boolean } = {}) {
  let state = emptyTraining(); const states: TrainingState[] = []; const callbacks = new Map<string, (message: string) => void>();
  const saved = { EvalFile: '/original' };
  const transport: AnalysisTransport = {
    listen: vi.fn(async (id, callback) => { callbacks.set(id, callback); return () => callbacks.delete(id); }), options: vi.fn(async () => ({ ...saved })),
    spawn: vi.fn(async () => {}), terminate: vi.fn(async () => {}),
    send: vi.fn(async (id, command) => {
      if (!command.startsWith('go ') || options.manual) return;
      const forced = command.split(' searchmoves ')[1]; const move = forced ?? (options.white ? '8c8d' : '2g2f');
      callbacks.get(id)?.(`info depth 8 score ${options.mate ? 'mate 3' : `cp ${forced ? 100 - (options.loss ?? 20) : 100}`}${options.bounded ? ' lowerbound' : ''} pv ${move} ${options.invalidPv ? '9a9i' : options.white ? '2g2f' : '8c8d'}`);
      callbacks.get(id)?.(`bestmove ${options.unsupported && forced ? '2g2f' : move}`);
      saved.EvalFile = '/changed';
    }),
  };
  const session = new MistakeTrainingSession(transport, value => { state = value; states.push(value); });
  if (options.white) {
    const position = Position.newBySFEN(exercise.rootSfen)!; position.doMove(position.createMoveByUSI('7g7f')!);
    session.open({ ...exercise, rootSfen: position.sfen, bestLine: ['8c8d', '2g2f'], playedMove: '3c3d' });
  } else session.open(exercise);
  const submit = (move: string, engineId = engine.id) => session.act({ type: 'training-submit', key: state.key, move, engineId, seconds: 1 }, [engine]);
  return { session, transport, states, get state() { return state; }, submit, callbacks };
}

describe('Mistake retry grading', () => {
  it('accepts the saved recommendation without an engine, keeps the solution hidden, and counts unassisted success', () => {
    const f = setup(); f.submit('2g2f', '');
    expect(f.state.result?.outcome).toBe('accepted'); expect(f.state.revealed).toBe(false);
    expect(f.state.exercise).toMatchObject({ attempts: 1, solved: 1 }); expect(f.transport.spawn).not.toHaveBeenCalled();
  });
  it('accepts a good alternative using equal-budget forced searches and a frozen settings snapshot', async () => {
    const f = setup({ loss: 50 }); f.submit('7g7f'); await settle();
    expect(f.state.result).toMatchObject({ outcome: 'accepted', loss: 50 });
    expect(f.transport.options).toHaveBeenCalledOnce();
    expect(vi.mocked(f.transport.spawn).mock.calls.map(call => call[2].EvalFile)).toEqual(['/original', '/original']);
    expect(vi.mocked(f.transport.send).mock.calls.filter(call => call[1].startsWith('go ')).map(call => call[1])).toEqual(['go movetime 1000', 'go movetime 1000 searchmoves 7g7f']);
    expect(f.state.result?.provenance?.options?.EvalFile).toBe('/original'); expect(f.callbacks.size).toBe(0);
  });
  it('retains a response to an inferior move for explanation and leaves the saved solution untouched', async () => {
    const f = setup({ loss: 200 }); f.submit('7g7f'); await settle();
    expect(f.state.result).toMatchObject({ outcome: 'retry', loss: 200, responseLine: ['7g7f', '8c8d'] });
    expect(f.state.exercise?.bestLine).toEqual(['2g2f', '8c8d']); expect(exercise.attempts).toBe(0);
  });
  it.each([{ bounded: true }, { mate: true }, { unsupported: true }, { invalidPv: true }])('leaves unreliable comparisons inconclusive: %j', async options => {
    const f = setup(options); f.submit('7g7f'); await settle();
    expect(f.state.result?.outcome).toBe('inconclusive'); expect(f.state.exercise?.solved).toBe(0);
  });
  it('grades Gote alternatives from the mover’s perspective', async () => {
    const f = setup({ white: true, loss: 80 }); f.submit('3c3d'); await settle();
    expect(f.state.result).toMatchObject({ outcome: 'retry', loss: 80, responseLine: ['3c3d', '2g2f'] });
  });
  it('keeps startup failures inconclusive without leaking listeners', async () => {
    const f = setup(); vi.mocked(f.transport.spawn).mockRejectedValueOnce(new Error('Engine failed to start'));
    f.submit('7g7f'); await settle();
    expect(f.state.result).toMatchObject({ outcome: 'inconclusive' });
    expect(f.state.result?.message).toContain('Engine failed to start'); expect(f.callbacks.size).toBe(0);
  });
  it('requires an engine only for alternatives and rejects illegal moves before spawning', async () => {
    const f = setup(); f.submit('7g7a'); await settle(); expect(f.state.error).toContain('legal move');
    f.submit('7g7f', 'missing'); await settle(); expect(f.state.error).toContain('enabled engine');
    expect(f.state.result).toBeUndefined(); expect(f.transport.spawn).not.toHaveBeenCalled();
  });
  it('marks revealed attempts assisted and rejects stale actions after resetting', () => {
    const f = setup(); const oldKey = f.state.key;
    f.session.act({ type: 'training-reveal', key: oldKey }, [engine]); f.submit('2g2f');
    expect(f.state.exercise).toMatchObject({ attempts: 1, solved: 0 });
    f.session.act({ type: 'training-reset', key: oldKey }, [engine]); expect(f.state.revealed).toBe(false);
    f.session.act({ type: 'training-submit', key: oldKey, move: '2g2f', engineId: '', seconds: 1 }, [engine]);
    expect(f.state.result).toBeUndefined();
  });
  it('stops a check without grading it and retires its owned engine and listeners', async () => {
    const f = setup({ manual: true }); f.submit('7g7f'); await settle(); expect(f.state.checking).toBe(true);
    expect(f.states.filter(state => state.checking).every(state => !state.result)).toBe(true);
    f.session.act({ type: 'training-stop', key: f.state.key }, [engine]); await settle();
    expect(f.state.result?.outcome).toBe('inconclusive'); expect(f.state.checking).toBe(false);
    expect(f.transport.terminate).toHaveBeenCalledOnce(); expect(f.callbacks.size).toBe(0);
  });
  it('releases an in-flight engine on unmount without publishing a late result', async () => {
    const f = setup({ manual: true }); f.submit('7g7f'); await settle(); const count = f.states.length;
    await f.session.dispose(); await settle();
    expect(f.states).toHaveLength(count); expect(f.callbacks.size).toBe(0); expect(f.transport.terminate).toHaveBeenCalledOnce();
  });
});
