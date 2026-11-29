import { describe, expect, it, vi } from 'vitest';
import { InitialPositionSFEN, Move, Record as ShogiRecord, exportKIF } from 'tsshogi';
import { ShogiController } from './controller';
import { gameDataFromRecord, generateGame, parseGame } from '../utils/gameFormats';

describe('Loading portable game records', () => {
  it('loads an entire annotated KIF tree and keeps it on re-export', () => {
    const record = ShogiRecord.newByUSI('position startpos moves 7g7f 3c3d') as ShogiRecord;
    record.current.setElapsedMs(7000);
    record.goto(1);
    record.append(record.position.createMoveByUSI('8c8d')!);
    record.current.comment = 'Alternative reply';
    record.current.setElapsedMs(12000);
    const parsed = parseGame(exportKIF(record), 'kif');
    expect(parsed.success, parsed.error).toBe(true);
    const controller = new ShogiController();
    const changed = vi.fn();
    controller.on('stateChanged', changed);
    controller.loadGame(parsed.data!);
    expect(changed).toHaveBeenCalledTimes(1);
    expect(controller.getRecord().moves.filter(node => node.move instanceof Move).map(node => (node.move as Move).usi)).toEqual(['7g7f', '3c3d']);
    const kif = generateGame(gameDataFromRecord(controller.getRecord()), 'kif');
    expect(kif).toContain('Alternative reply');
    expect(kif).toContain('( 0:12/');
    expect(kif).toContain('変化：2手');
    expect(controller.handleUserMove('2g2f')).toBe(true);
    expect(generateGame(gameDataFromRecord(controller.getRecord()), 'kif')).toContain('Alternative reply');
  });

  it('retains the selected path when saving a non-first branch as JSON', () => {
    const record = ShogiRecord.newByUSI('position startpos moves 7g7f 3c3d') as ShogiRecord;
    record.goto(1);
    record.append(record.position.createMoveByUSI('8c8d')!);
    const game = gameDataFromRecord(record);
    const controller = new ShogiController();
    const restored = parseGame(generateGame(game, 'json'), 'json');
    expect(restored.success, restored.error).toBe(true);
    controller.loadGame(restored.data!);
    expect(gameDataFromRecord(controller.getRecord()).moves).toEqual(['7g7f', '8c8d']);
  });

  it('rejects an illegal suffix without replacing or changing the live record', () => {
    const controller = new ShogiController();
    controller.handleUserMove('2g2f');
    const record = controller.getRecord();
    const before = controller.getPosition().sfen;
    expect(() => controller.loadGame({ position: InitialPositionSFEN.STANDARD, moves: ['7g7f', '1a1i'], metadata: {} })).toThrow(/Illegal move/);
    expect(controller.getRecord()).toBe(record);
    expect(controller.getPosition().sfen).toBe(before);
  });

  it.each(['1-0', '0-1', '1/2-1/2'] as const)('retains the completed state of result %s', result => {
    const controller = new ShogiController();
    controller.loadGame({ position: InitialPositionSFEN.STANDARD, moves: ['7g7f'], metadata: { result } });
    const before = controller.getPosition().sfen;
    expect(controller.getSessionSettings().gameOver).toBe(true);
    expect(controller.handleUserMove('3c3d')).toBe(false);
    expect(controller.getPosition().sfen).toBe(before);
  });
});
