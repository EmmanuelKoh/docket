// POST /api/slips/choose?id=X&choice=Y — put another version of what a
// slip prepared on show (slips.choose): its choose() with one of the
// versions its page lists. The slip may draw that version again, so it
// gets the long limit.

import { requestCaller } from '@/app/_lib/caller';
import { json } from '@/app/_lib/http';
import { slipsChoose } from '@/lib/ops/slips.js';

export const maxDuration = 60;

export async function POST(req: Request) {
  const caller = await requestCaller(req); // null -> the op answers 401 'sign in required'
  const params = new URL(req.url).searchParams;
  const id = params.get('id') ?? '';
  const choice = params.get('choice') ?? '';
  return json(() => slipsChoose(caller, { id, choice }));
}
