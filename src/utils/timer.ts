/** Largest delay a host timer accepts; larger values overflow a signed 32-bit integer and fire at once. */
export const MAX_TIMER_DELAY = 2_147_483_647;

/** `setTimeout` without the 32-bit limit. Returns a function that cancels the timer. */
export const startTimer = (callback: () => void, delay: number): (() => void) => {
  let remaining = delay;
  let timer: ReturnType<typeof setTimeout>;
  const next = (): void => {
    const step = Math.min(remaining, MAX_TIMER_DELAY);
    remaining -= step;
    timer = setTimeout(remaining > 0 ? next : callback, step);
  };
  next();
  return () => clearTimeout(timer);
};
