'use client';

// Generate, in the key well of a slip that gets its print ready first
// (inside PrintTestButton, before Print). It saves the settings the page
// has not saved yet, has the slip prepare what it prints next
// (POST /api/slips/prepare) and refreshes the page, so the receipt above
// shows it. While the slip answers that it can improve what it prepared,
// the key calls again and refreshes after each step. Each press makes a
// new one. A plain key, not red: it does not print.

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Key } from '@/components/hardware/kit/keys';
import { useSlipStatus } from '@/components/print-test-button';
import { useSlipDraft } from '@/components/slip-draft';

// A slip that never stops asking for another step stops here.
const MAX_STEPS = 6;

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
      for (let step = 0; step < MAX_STEPS; step++) {
        const res = await fetch(
          `/api/slips/prepare?id=${encodeURIComponent(id)}${step ? '&resume=1' : ''}`,
          { method: 'POST' },
        );
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          // A later step failed: the first result is still on show.
          if (step) break;
          report(data.error || 'Not generated. Try again.', true);
          return;
        }
        if (typeof data.note === 'string') note = data.note;
        router.refresh();
        if (!data.more) break;
        report('Checking.');
      }
      report(note || 'Ready. See the preview.');
    } catch {
      report('No connection. Try again.', true);
    } finally {
      setBusy(false);
    }
  }

  return <Key legend="Generate" onClick={prepare} disabled={busy} />;
}
