'use client';

// Generate, in the key well of a slip that gets its print ready first
// (inside PrintTestButton, before Print). It saves the settings the page
// has not saved yet, then has the slip prepare what it prints next
// (POST /api/slips/prepare). While the slip answers that it has more to
// do, it calls again, refreshes the receipt and shows the slip's sentence
// about the step. Each press makes a new one. A plain key, not red: it
// does not print.
//
// A Generate can take minutes, so it does not belong to the key on screen:
// it runs in this module and goes on when the owner opens another page of
// the dashboard. A slip page that is opened while its Generate runs shows
// the key busy and the step it is at, so a second press cannot start a
// second run. Closing or reloading the tab stops it after the step in
// flight; the next press starts again.

import { useRouter } from 'next/navigation';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { Key } from '@/components/hardware/kit/keys';
import { useSlipStatus } from '@/components/print-test-button';
import { useSlipDraft } from '@/components/slip-draft';

// A slip that never stops asking for another step stops here.
const MAX_STEPS = 16;

// The Generate of each slip: where it stands, or how it ended.
type Run = { note: string; failed: boolean; over: boolean };
const runs = new Map<string, Run>();
const watchers = new Set<() => void>();
function watch(onChange: () => void) {
  watchers.add(onChange);
  return () => {
    watchers.delete(onChange);
  };
}

async function generate(id: string) {
  const say = (note: string, over = false, failed = false) => {
    runs.set(id, { note, failed, over });
    for (const tell of watchers) tell();
  };
  say('Working.');
  try {
    let note = '';
    let more = true;
    for (let step = 0; more && step < MAX_STEPS; step++) {
      const res = await fetch(
        `/api/slips/prepare?id=${encodeURIComponent(id)}${step ? '&resume=1' : ''}`,
        { method: 'POST' },
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        say(data.error || 'Not generated. Try again.', true, true);
        return;
      }
      note = typeof data.note === 'string' ? data.note : '';
      more = Boolean(data.more);
      if (more) say(note || 'Working.');
    }
    if (more) say('Not finished. Select Generate again.', true, true);
    else say(note || 'Ready. See the preview.', true);
  } catch {
    say('No connection. Try again.', true, true);
  }
}

export function PrepareSlipButton({ id }: { id: string }) {
  const router = useRouter();
  const report = useSlipStatus();
  const { saveDraft } = useSlipDraft();
  const [saving, setSaving] = useState(false);
  const run = useSyncExternalStore(
    watch,
    () => runs.get(id),
    () => undefined,
  );

  // Each step: its sentence on the status line and its piece in the
  // receipt. An ending is shown once, also when it came while this page
  // was closed.
  useEffect(() => {
    if (!run) return;
    report(run.note, run.failed);
    router.refresh();
    if (run.over) runs.delete(id);
  }, [run, id, report, router]);

  async function press() {
    setSaving(true);
    report('Working.');
    const saved = await saveDraft().catch(() => false);
    setSaving(false);
    if (!saved) {
      report('Settings not saved. Correct them first.', true);
      return;
    }
    void generate(id);
  }

  return (
    <Key
      legend="Generate"
      onClick={press}
      disabled={saving || (run !== undefined && !run.over)}
    />
  );
}
