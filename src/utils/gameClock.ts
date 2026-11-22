/** One side's clock. During byoyomi `time` is what remains of the current period. */
export interface SideClock {
  time: number;
  inByoyomi: boolean;
}

/** Allowed beyond main time and byoyomi, for pipe and scheduling latency. */
export const CLOCK_GRACE_MS = 1000;

/** The clock after thinking for `elapsed` ms on one move, starting from `clock`. */
export function clockAfter(clock: SideClock, elapsed: number, byoyomi: number): SideClock & { expired: boolean } {
  const used = Math.max(0, Math.round(elapsed));
  const main = clock.inByoyomi ? 0 : clock.time;
  if (used < main) return { time: main - used, inByoyomi: false, expired: false };
  return {
    time: Math.max(0, main + byoyomi - used),
    inByoyomi: byoyomi > 0,
    expired: used > main + byoyomi + CLOCK_GRACE_MS,
  };
}

/** The clock a side starts its next move with. */
export function clockForNextMove(clock: SideClock, byoyomi: number): SideClock {
  return { time: clock.inByoyomi ? byoyomi : clock.time, inByoyomi: clock.inByoyomi };
}

/** USI sends byoyomi separately, so btime and wtime are main time only. */
export function mainTimeLeft(clock: SideClock): number {
  return clock.inByoyomi ? 0 : clock.time;
}
