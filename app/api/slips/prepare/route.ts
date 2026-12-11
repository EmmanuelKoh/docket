// POST /api/slips/prepare?id=X — have a slip get ready what it prints next
// (slips.prepare): its prepare() with the owner's saved config and state.
// The Generate key of a slip that shows its print before it prints. A
// prepare may call the LLM, so it gets the long limit.

import { requestCaller } from '@/app/_lib/caller';
import { json } from '@/app/_lib/http';
import { slipsPrepare } from '@/lib/ops/slips.js';

export const maxDuration = 60;

export async function POST(req: Request) {
  const caller = await requestCaller(req); // null -> the op answers 401 'sign in required'
  const id = new URL(req.url).searchParams.get('id') ?? '';
  return json(() => slipsPrepare(caller, { id }));
}
