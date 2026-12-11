'use client';

// Generate, in the key well of a slip that gets its print ready first
// (inside PrintTestButton, before Print). It saves the settings the page
// has not saved yet, has the slip prepare what it prints next
// (POST /api/slips/prepare) and refreshes the page, so the receipt above
// shows it. Each press makes a new one. A plain key, not red: it does not
// print.

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Key } from '@/components/hardware/kit/keys';
import { useSlipStatus } from '@/components/print-test-button';
import { useSlipDraft } from '@/components/slip-draft';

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
      const res = await fetch(
        `/api/slips/prepare?id=${encodeURIComponent(id)}`,
        { method: 'POST' },
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        report(data.error || 'Not generated. Try again.', true);
        return;
      }
      report('Ready. See the preview.');
      router.refresh();
    } catch {
      report('No connection. Try again.', true);
    } finally {
      setBusy(false);
    }
  }

  return <Key legend="Generate" onClick={prepare} disabled={busy} />;
}
