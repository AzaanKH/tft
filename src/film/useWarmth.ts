import { useLayoutEffect } from 'react';
import type { RoundReading } from '../capture/api';

/** Your health after a round or, when it was not on screen then, the last time it was. */
export const lastHealth = (rounds: RoundReading[], index: number) => rounds.slice(0, index + 1).findLast((r) => r.hpEnd !== undefined)?.hpEnd;

/**
 * Warms the whole app by the health you have lost: violet at 100, ember at 0.
 * `still` skips the fade, for while the player drags through the game.
 */
export function useWarmth(health = 100, still = false) {
  const heat = 100 - Math.max(0, Math.min(100, health));
  useLayoutEffect(() => {
    const root = document.documentElement;
    root.style.setProperty('--heat', `${heat}%`);
    root.toggleAttribute('data-still', still);
  }, [heat, still]);
  useLayoutEffect(() => () => {
    document.documentElement.style.removeProperty('--heat');
    document.documentElement.removeAttribute('data-still');
  }, []);
}
