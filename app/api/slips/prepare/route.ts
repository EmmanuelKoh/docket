// POST /api/slips/prepare?id=X — have a slip get ready what it prints next
// (slips.prepare): its prepare() with the owner's saved config and state.
// The Generate key of a slip that shows its print before it prints. With
// resume=1 the slip improves what it prepared, one step a request. With a
// JSON body { part, note } the slip refines that part of what it prepared
// (the Refine keys). A prepare may call the LLM, so it gets the long limit.

import { requestCaller } from '@/app/_lib/caller';
import { json } from '@/app/_lib/http';
import { slipsPrepare } from '@/lib/ops/slips.js';

export const maxDuration = 60;

export async function POST(req: Request) {
  const caller = await requestCaller(req); // null -> the op answers 401 'sign in required'
  const params = new URL(req.url).searchParams;
  const id = params.get('id') ?? '';
  const resume = params.get('resume') === '1';
  // A body is sent only with a request to refine.
  const body = await req.json().catch(() => null);
  const request =
    body && typeof body.part === 'string'
      ? {
          part: body.part,
          note: typeof body.note === 'string' ? body.note : '',
        }
      : undefined;
  return json(() =>
    slipsPrepare(caller, { id, resume, ...(request ? { request } : {}) }),
  );
}
