'use client';

// Versions: the plate on a slip's page that lays out every version of
// what the slip prepared (slips.get lists them as choices), each as a
// small piece of paper with its name and status under it. A slip that
// keeps more than one set of them names each set ("Generate 3", "Heads"),
// newest first. A version is also its own key: pressing it puts that
// version on show (POST /api/slips/choose), so the receipt above shows it
// and Print prints it. The version on show is the pressed one. A version
// can carry a caption (a word or two, under its name) and remarks
// (sentences about it): the remarks of a set are listed under its
// pictures, each version's after its name.
//
// When the slip can refine parts of what is on show, the plate ends with
// a Note field and one key for each part ("Refine artwork"). A key has
// the slip make that part again, to the note when one is typed
// (components/slip-run.ts). The result is one more version, put on show.
// Nothing here prints.

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Plate, PlateTitle } from '@/components/hardware/kit/body';
import { Note } from '@/components/hardware/kit/engraved';
import { Field } from '@/components/hardware/kit/field';
import { Key, KeyWell } from '@/components/hardware/kit/keys';
import { Thumb } from '@/components/hardware/kit/slip';
import { clearSlipRun, startSlipRun, useSlipRun } from '@/components/slip-run';
import { cn } from '@/components/utils';

export type SlipVersion = {
  id: string;
  /** "Direction 2", "Revision 1", "Head 1" */
  label: string;
  /** "Chosen", "Kept" or nothing */
  status: string;
  /** The version as a data: URL */
  image: string;
  shown: boolean;
  /** Set when the slip keeps more than one set of versions: "Generate 3" */
  group?: string;
  /** The picture's rows of dots, when it is not the usual 640 */
  height?: number;
  /** A word or two about the version, under its name: "WATER" */
  caption?: string;
  /** Sentences about the version, listed under the pictures */
  remarks?: string[];
};

/** A part of what is on show that the slip can refine, and its key's legend. */
export type SlipRefine = { id: string; label: string };

export function SlipVersions({
  id,
  items,
  refine = [],
  note,
}: {
  id: string;
  items: SlipVersion[];
  refine?: SlipRefine[];
  note?: string;
}) {
  const router = useRouter();
  const [choosing, setChoosing] = useState(false);
  const [said, setSaid] = useState({ text: '', red: false });
  const [wish, setWish] = useState('');
  const run = useSlipRun(id);
  const busy = choosing || (run !== undefined && !run.over);

  // Each step of a Refine: its sentence on this plate's status line and
  // the new version in the receipt and among the tiles. An ending is
  // shown once, also when it came while this page was closed. A Generate
  // reports beside its own key and refreshes the page itself.
  useEffect(() => {
    if (run?.kind !== 'refine') return;
    setSaid({ text: run.note, red: run.failed });
    router.refresh();
    if (run.over) {
      if (!run.failed) setWish('');
      clearSlipRun(id);
    }
  }, [run, id, router]);

  async function show(choice: string) {
    setChoosing(true);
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
      setChoosing(false);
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
                    imageHeight={Math.round((v.height ?? 640) / 2)}
                  />
                  <span className="pk-engr">{v.label}</span>
                  {v.caption ? (
                    <span className="sl-version-word">{v.caption}</span>
                  ) : null}
                  <span className="pk-note">
                    {[v.status, v.shown ? 'Shown' : '']
                      .filter(Boolean)
                      .join(', ')}
                  </span>
                </button>
              </li>
            ))}
          </ul>
          {group.items.some((v) => v.remarks?.length) ? (
            <dl className="sl-remarks">
              {group.items
                .filter((v) => v.remarks?.length)
                .map((v) => (
                  <div key={v.id}>
                    <dt className="pk-engr pk-engr--soft">{v.label}</dt>
                    {v.remarks?.map((remark) => (
                      <dd key={remark} className="pk-note">
                        {remark}
                      </dd>
                    ))}
                  </div>
                ))}
            </dl>
          ) : null}
        </div>
      ))}
      {note ? <Note>{note}</Note> : null}
      {refine.length ? (
        <div className="sl-refine">
          <Field
            label="Note"
            hint="What to change in the version on show. You can leave it empty."
            value={wish}
            onChange={(e) => setWish(e.target.value)}
            maxLength={300}
            autoComplete="off"
            disabled={busy}
          />
          <div className="sl-act">
            <span
              role="status"
              className={cn('pk-note', said.red && 'pk-note--red')}
            >
              {said.text}
            </span>
            <KeyWell label="Refine">
              {refine.map((part) => (
                <Key
                  key={part.id}
                  legend={part.label}
                  width={part.label.length > 12 ? 164 : 144}
                  disabled={busy}
                  onClick={() => {
                    setSaid({ text: 'Working.', red: false });
                    void startSlipRun(id, { part: part.id, note: wish.trim() });
                  }}
                />
              ))}
            </KeyWell>
          </div>
        </div>
      ) : (
        <span
          role="status"
          className={cn('pk-note', said.red && 'pk-note--red')}
        >
          {said.text}
        </span>
      )}
    </Plate>
  );
}
