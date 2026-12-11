// POST /api/slips/run?id=X — run a slip once, now (slips.run): its run()
// with the owner's saved config and state. The Print key of a slip that
// prints on request. A run may call the LLM and render, so it gets the
// long limit.

import { requestCaller } from '@/app/_lib/caller';
import { json } from '@/app/_lib/http';
import { slipsRun } from '@/lib/ops/slips.js';

export const maxDuration = 60;

export async function POST(req: Request) {
  const caller = await requestCaller(req); // null -> the op answers 401 'sign in required'
  const id = new URL(req.url).searchParams.get('id') ?? '';
  return json(() => slipsRun(caller, { id }));
}
