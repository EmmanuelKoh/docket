'use client';

// The work a slip does before it prints (POST /api/slips/prepare): a
// Generate, or a Refine of one part of what was generated. The work can
// take minutes, so it does not belong to the key on screen: it runs in
// this module and goes on when the owner opens another page of the
// dashboard. A slip does one piece of work at a time. Its page shows the
// keys busy while the work runs, and the step it is at. Closing or
// reloading the tab stops the work after the step in flight.

import { useSyncExternalStore } from 'react';

// A slip that never stops asking for another step stops here.
const MAX_STEPS = 16;

/** What to refine: one of the parts the slip lists, and the owner's note. */
export type SlipRequest = { part: string; note: string };

/** The work of a slip: where it stands, or how it ended. */
export type SlipRun = {
  kind: 'generate' | 'refine';
  note: string;
  failed: boolean;
  over: boolean;
};

const runs = new Map<string, SlipRun>();
const watchers = new Set<() => void>();
function watch(onChange: () => void) {
  watchers.add(onChange);
  return () => {
    watchers.delete(onChange);
  };
}

/** Start a slip's work. Without a request it is a Generate. */
export async function startSlipRun(id: string, request?: SlipRequest) {
  const kind = request ? 'refine' : 'generate';
  const say = (note: string, over = false, failed = false) => {
    runs.set(id, { kind, note, failed, over });
    for (const tell of watchers) tell();
  };
  say('Working.');
  try {
    let note = '';
    let more = true;
    for (let step = 0; more && step < MAX_STEPS; step++) {
      const res = await fetch(
        `/api/slips/prepare?id=${encodeURIComponent(id)}${step ? '&resume=1' : ''}`,
        request && !step
          ? {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(request),
            }
          : { method: 'POST' },
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        say(
          data.error || `Not ${request ? 'refined' : 'generated'}. Try again.`,
          true,
          true,
        );
        return;
      }
      note = typeof data.note === 'string' ? data.note : '';
      more = Boolean(data.more);
      if (more) say(note || 'Working.');
    }
    if (more) {
      say(
        `Not finished. Select ${request ? 'the key' : 'Generate'} again.`,
        true,
        true,
      );
    }
    if (!more) say(note || 'Ready. See the preview.', true);
  } catch {
    say('No connection. Try again.', true, true);
  }
}

/** The slip's work, while it runs and until its ending is cleared. */
export function useSlipRun(id: string) {
  return useSyncExternalStore(
    watch,
    () => runs.get(id),
    () => undefined,
  );
}

/** Forget an ending that has been shown. */
export function clearSlipRun(id: string) {
  if (runs.get(id)?.over) runs.delete(id);
}
