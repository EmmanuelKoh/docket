'use client';

// Generate, in the key well of a slip that gets its print ready first
// (inside PrintTestButton, before Print). It saves the settings the page
// has not saved yet, has the slip prepare what it prints next
// (POST /api/slips/prepare) and refreshes the page, so the receipt above
// shows it. While the slip answers that it has more to do, the key calls
// again, refreshes the receipt and shows the slip's sentence about the
// step. Each press makes a new one. A plain key, not red: it does not
// print.

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Key } from '@/components/hardware/kit/keys';
import { useSlipStatus } from '@/components/print-test-button';
import { useSlipDraft } from '@/components/slip-draft';

// A slip that never stops asking for another step stops here.
const MAX_STEPS = 16;

export function PrepareSlipButton({ id }: { id: string }) {
  const router = useRouter();
  const report = useSlipStatus();
  const { saveDraft } = useSlipDraft();
  const [busy, setBusy] = useState(false);

  async function prepare() {
    setBusy(true);
    report('Working.');
    try {
      if (!(await saveDraft())) {
        report('Settings not saved. Correct them first.', true);
        return;
      }
      let note = '';
      let more = true;
      for (let step = 0; more && step < MAX_STEPS; step++) {
        const res = await fetch(
          `/api/slips/prepare?id=${encodeURIComponent(id)}${step ? '&resume=1' : ''}`,
          { method: 'POST' },
        );
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          report(data.error || 'Not generated. Try again.', true);
          return;
        }
        note = typeof data.note === 'string' ? data.note : '';
        more = Boolean(data.more);
        router.refresh();
        if (more) report(note || 'Working.');
      }
      if (more) report('Not finished. Select Generate again.', true);
      else report(note || 'Ready. See the preview.');
    } catch {
      report('No connection. Try again.', true);
    } finally {
      setBusy(false);
    }
  }

  return <Key legend="Generate" onClick={prepare} disabled={busy} />;
}
