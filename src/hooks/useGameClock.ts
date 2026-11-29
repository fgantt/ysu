import { useCallback, useEffect, useRef, useState } from 'react';
import type { Record as GameRecord } from 'tsshogi';
import type { ShogiController } from '../usi/controller';
import { CLOCK_GRACE_MS, clockAfter, clockForNextMove, mainTimeLeft, type SideClock } from '../utils/gameClock';

type Side = 'black' | 'white';

interface Turn {
  record: GameRecord;
  ply: number;
  side: Side;
  startedAt: number;
  engineId?: string;
  /** Thinking time, for charging the move the engine answered with. The turn runs until it is played. */
  measured?: number;
}

interface Options {
  controller: ShogiController;
  player1Type: 'human' | 'ai';
  player2Type: 'human' | 'ai';
  gameOver: boolean;
  onTimeout: (loser: Side) => void;
}

const TICK_MS = 250;
/**
 * An engine's bestmove can wait behind rendering, and is judged by the backend's measurement when
 * it arrives. An engine that stays silent this much longer than its time forfeits without one.
 */
const REPLY_WAIT_MS = 15000;

/**
 * The game clock. It measures elapsed time and never counts ticks, which fall behind in a busy
 * webview. An engine's clock runs from `go` to `bestmove`, as timed by the backend. A human's runs
 * from the start of the turn, except on the first move of the game.
 */
export function useGameClock({ controller, player1Type, player2Type, gameOver, onTimeout }: Options) {
  const committed = useRef({ black: { time: 0, inByoyomi: false }, white: { time: 0, inByoyomi: false }, byoyomi: 0 });
  const turn = useRef<Turn | null>(null);
  const searchTimes = useRef(new Map<string, number>());
  const timeoutHandler = useRef(onTimeout);
  timeoutHandler.current = onTimeout;

  const [black, setBlack] = useState<SideClock>(committed.current.black);
  const [white, setWhite] = useState<SideClock>(committed.current.white);
  const [byoyomi, setByoyomi] = useState(0);
  const [revision, setRevision] = useState(0);

  const show = useCallback((side: Side, next: SideClock) => {
    (side === 'black' ? setBlack : setWhite)(previous =>
      previous.time === next.time && previous.inByoyomi === next.inByoyomi ? previous : next);
  }, []);

  const expire = useCallback((side: Side) => {
    committed.current[side] = { time: 0, inByoyomi: committed.current.byoyomi > 0 };
    turn.current = null;
    show(side, committed.current[side]);
    timeoutHandler.current(side);
  }, [show]);

  const reset = useCallback((mainTime: number, byoyomiTime: number, snapshot?: {
    blackTime: number; whiteTime: number; isByoyomiBlack?: boolean; isByoyomiWhite?: boolean;
  }) => {
    const fresh = { time: mainTime, inByoyomi: false };
    const black = snapshot ? { time: snapshot.blackTime, inByoyomi: Boolean(snapshot.isByoyomiBlack) } : fresh;
    const white = snapshot ? { time: snapshot.whiteTime, inByoyomi: Boolean(snapshot.isByoyomiWhite) } : fresh;
    committed.current = { black, white, byoyomi: byoyomiTime };
    turn.current = null;
    searchTimes.current.clear();
    show('black', black);
    show('white', white);
    setByoyomi(byoyomiTime);
  }, [show]);

  const goCommand = useCallback(() => {
    const { black: sente, white: gote, byoyomi: period } = committed.current;
    return `go btime ${mainTimeLeft(sente)} wtime ${mainTimeLeft(gote)} byoyomi ${period}`;
  }, []);

  const startTurn = useCallback((engineId?: string) => {
    const record = controller.getRecord();
    if (engineId) searchTimes.current.delete(engineId);
    turn.current = { record, ply: record.current.ply, side: record.position.color, startedAt: performance.now(), engineId };
  }, [controller]);

  const recordSearchTime = useCallback((engineId: string, elapsed: number) => {
    searchTimes.current.set(engineId, elapsed);
  }, []);

  /** Whether the engine answered in time. If not, it has lost and its move must not be played. */
  const engineAnswered = useCallback((engineId: string) => {
    const current = turn.current;
    if (!current || current.engineId !== engineId) return true;
    const elapsed = searchTimes.current.get(engineId) ?? performance.now() - current.startedAt;
    searchTimes.current.delete(engineId);
    if (clockAfter(committed.current[current.side], elapsed, committed.current.byoyomi).expired) {
      expire(current.side);
      return false;
    }
    current.measured = elapsed;
    return true;
  }, [expire]);

  useEffect(() => {
    const onStateChanged = () => {
      setRevision(value => value + 1);
      const current = turn.current;
      if (!current) return;
      const record = controller.getRecord();
      const sameGame = record === current.record;
      if (sameGame && record.current.ply === current.ply) return;
      turn.current = null;
      if (sameGame && record.current.ply === current.ply + 1) {
        const period = committed.current.byoyomi;
        const elapsed = current.measured ?? performance.now() - current.startedAt;
        const after = clockAfter(committed.current[current.side], elapsed, period);
        if (after.expired) {
          expire(current.side);
          return;
        }
        committed.current[current.side] = clockForNextMove(after, period);
        record.current.setElapsedMs(elapsed);
      }
      show(current.side, committed.current[current.side]);
    };
    controller.on('stateChanged', onStateChanged);
    return () => { controller.off('stateChanged', onStateChanged); };
  }, [controller, expire, show]);

  useEffect(() => {
    if (gameOver || turn.current) return;
    const record = controller.getRecord();
    const type = record.position.color === 'black' ? player1Type : player2Type;
    if (type === 'human' && record.current.ply > 0) startTurn();
  }, [controller, revision, gameOver, player1Type, player2Type, startTurn]);

  useEffect(() => {
    if (gameOver) return;
    const timer = setInterval(() => {
      const current = turn.current;
      if (!current) return;
      const { byoyomi: period } = committed.current;
      const start = committed.current[current.side];
      const elapsed = performance.now() - current.startedAt;
      const wait = current.engineId ? REPLY_WAIT_MS : 0;
      if (elapsed > mainTimeLeft(start) + period + CLOCK_GRACE_MS + wait) {
        expire(current.side);
        return;
      }
      const now = clockAfter(start, elapsed, period);
      // Whole seconds, so that the page renders at most once a second.
      show(current.side, { time: Math.ceil(now.time / 1000) * 1000, inByoyomi: now.inByoyomi });
    }, TICK_MS);
    return () => clearInterval(timer);
  }, [gameOver, expire, show]);

  return {
    blackTime: black.time,
    whiteTime: white.time,
    isByoyomiBlack: black.inByoyomi,
    isByoyomiWhite: white.inByoyomi,
    byoyomi,
    reset,
    goCommand,
    startTurn,
    recordSearchTime,
    engineAnswered,
  };
}
