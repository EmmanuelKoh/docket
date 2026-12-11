'use client';

// Versions: the plate on a slip's page that lays out every version of
// what the slip prepared (slips.get lists them as choices), each as a
// small piece of paper with its name and status under it. A slip that
// keeps more than one set of them names each set ("Generate 3"), newest
// first. A version is also its own key: pressing it puts that version on show
// (POST /api/slips/choose), so the receipt above shows it and Print
// prints it. The version on show is the pressed one. Nothing here prints.

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Plate, PlateTitle } from '@/components/hardware/kit/body';
import { Note } from '@/components/hardware/kit/engraved';
import { Thumb } from '@/components/hardware/kit/slip';
import { cn } from '@/components/utils';

export type SlipVersion = {
  id: string;
  /** "Direction 2", "Revision 1" */
  label: string;
  /** "Chosen", "Kept" or nothing */
  status: string;
  /** The version as a data: URL */
  image: string;
  shown: boolean;
  /** Set when the slip keeps more than one set of versions: "Generate 3" */
  group?: string;
};

export function SlipVersions({
  id,
  items,
  note,
}: {
  id: string;
  items: SlipVersion[];
  note?: string;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState({ text: '', red: false });

  async function show(choice: string) {
    setBusy(true);
    setSaid({ text: 'Working.', red: false });
    try {
      const res = await fetch(
        `/api/slips/choose?id=${encodeURIComponent(id)}&choice=${encodeURIComponent(choice)}`,
        { method: 'POST' },
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setSaid({ text: data.error || 'Not shown. Try again.', red: true });
        return;
      }
      setSaid({ text: 'Shown. See the preview.', red: false });
      router.refresh();
    } catch {
      setSaid({ text: 'No connection. Try again.', red: true });
    } finally {
      setBusy(false);
    }
  }

  // The versions in their sets, in the order given (the newest set first).
  const groups: { name: string; items: SlipVersion[] }[] = [];
  for (const v of items) {
    const name = v.group ?? '';
    const last = groups.at(-1);
    if (last && last.name === name) last.items.push(v);
    else groups.push({ name, items: [v] });
  }

  return (
    <Plate seam as="section" aria-labelledby="slip-versions">
      <h2 id="slip-versions" className="sl-plate-name">
        <PlateTitle>
          <span className="pk-engr">Versions</span>
        </PlateTitle>
      </h2>
      {groups.map((group) => (
        <div key={group.name} className="sl-version-group">
          {group.name ? (
            <h3 className="pk-engr pk-engr--soft">{group.name}</h3>
          ) : null}
          <ul className="sl-versions">
            {group.items.map((v) => (
              <li key={v.id}>
                <button
                  type="button"
                  className="sl-version"
                  aria-pressed={v.shown}
                  disabled={busy}
                  onClick={() => {
                    if (!v.shown) void show(v.id);
                  }}
                >
                  <Thumb
                    src={v.image}
                    alt=""
                    imageWidth={124}
                    imageHeight={320}
                  />
                  <span className="pk-engr">{v.label}</span>
                  <span className="pk-note">
                    {[v.status, v.shown ? 'Shown' : '']
                      .filter(Boolean)
                      .join(', ')}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      ))}
      {note ? <Note>{note}</Note> : null}
      <span role="status" className={cn('pk-note', said.red && 'pk-note--red')}>
        {said.text}
      </span>
    </Plate>
  );
}
