'use client';

// Generate, in the key well of a slip that gets its print ready first
// (inside PrintTestButton, before Print). It saves the settings the page
// has not saved yet, then has the slip prepare what it prints next
// (components/slip-run.ts). While the slip answers that it has more to
// do, the receipt is refreshed and the slip's sentence about the step is
// shown. Each press makes a new one. A plain key, not red: it does not
// print.
//
// The work goes on when the owner opens another page of the dashboard. A
// slip page that is opened while its work runs shows the key busy and
// the step it is at, so a second press cannot start a second run.

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Key } from '@/components/hardware/kit/keys';
import { useSlipStatus } from '@/components/print-test-button';
import { useSlipDraft } from '@/components/slip-draft';
import { clearSlipRun, startSlipRun, useSlipRun } from '@/components/slip-run';

export function PrepareSlipButton({ id }: { id: string }) {
  const router = useRouter();
  const report = useSlipStatus();
  const { saveDraft } = useSlipDraft();
  const [saving, setSaving] = useState(false);
  const run = useSlipRun(id);

  // Each step of a Generate: its sentence on the status line and its
  // piece in the receipt. An ending is shown once, also when it came
  // while this page was closed. A Refine reports on its own plate.
  useEffect(() => {
    if (run?.kind !== 'generate') return;
    report(run.note, run.failed);
    router.refresh();
    if (run.over) clearSlipRun(id);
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
    void startSlipRun(id);
  }

  return (
    <Key
      legend="Generate"
      onClick={press}
      disabled={saving || (run !== undefined && !run.over)}
    />
  );
}
