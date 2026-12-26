import { useState } from 'react';

/** An error whose message is written for the person using the app. */
export class PlainError extends Error {}

/** Runs something slow, and holds whether it is still going and what went wrong. */
export function useAction() {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const fail = (error: unknown) => {
    setProblem(error instanceof PlainError ? error.message : 'That didn’t work. Check your connection and try again.');
    return null;
  };
  const run = async (act: () => Promise<unknown>) => {
    setBusy(true);
    setProblem(null);
    await act().catch(fail);
    setBusy(false);
  };
  return { busy, problem, run, fail };
}
