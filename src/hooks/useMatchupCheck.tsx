import { useEffect, useRef, useState } from 'react';
import EngineMatchupCheck from '../components/EngineMatchupCheck';
import { isMatchupDismissed, type EngineMatchup } from '../utils/engineMatchup';

/** Main-window gate shared by navigation starts and New Game. Cleanup always settles pending starts. */
export function useMatchupCheck() {
  const [request, setRequest] = useState<EngineMatchup>();
  const pending = useRef<((value?: EngineMatchup) => void) | null>(null);
  const active = useRef(true);
  const cancel = () => { pending.current?.(); pending.current = null; };
  useEffect(() => { active.current = true; return () => { active.current = false; cancel(); }; }, []);
  const choose = (value?: EngineMatchup) => { const resolve = pending.current; pending.current = null; setRequest(undefined); resolve?.(value); };
  const check = async (value: EngineMatchup): Promise<EngineMatchup | undefined> => {
    cancel();
    if (!active.current) return undefined;
    if (isMatchupDismissed(value)) return { ...value, decision: 'dismissed' };
    return new Promise(resolve => { pending.current = resolve; setRequest(value); });
  };
  return { check, dialog: request ? <EngineMatchupCheck key={request.checkedAt} value={request} onChoose={choose} /> : null };
}
