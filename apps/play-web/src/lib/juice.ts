// Loads components/Juice.tsx on its own, after the first paint (player-ux-hooked). Not React.lazy:
// a failed lazy chunk throws to the error screen (and lazyWithRetry reloads the game), far too much
// for a badge. Here a failure just means the extras are not there.
import { useEffect, useState } from 'react';

type Juice = typeof import('../components/Juice');

let loaded: Juice | null = null;

export function loadJuice(): Promise<Juice | null> {
  return import('../components/Juice').then((m) => (loaded = m)).catch(() => null);
}

export function useJuice(): Juice | null {
  const [juice, setJuice] = useState(loaded);
  useEffect(() => {
    if (juice) return undefined;
    let alive = true;
    void loadJuice().then((m) => { if (alive && m) setJuice(() => m); });
    return () => { alive = false; };
  }, [juice]);
  return juice;
}
