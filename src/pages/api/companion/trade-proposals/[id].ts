import type { APIRoute } from 'astro';
import { z } from 'zod';

import { getCompanionRuntime } from '@/server/bootstrap/companion-runtime';
import { errorMessage, json, problem } from '@/server/http/responses';

const schema = z.object({ action: z.enum(['confirm', 'cancel']) }).strict();

export const POST: APIRoute = async ({ params, request }) => {
  try {
    if (!params.id) return problem('Trade proposal id is required.');
    const parsed = schema.safeParse(await request.json());
    if (!parsed.success) return problem('Action must be confirm or cancel.');
    return json(await getCompanionRuntime().resolveTradeProposal(params.id, parsed.data.action));
  } catch (error) {
    return problem(errorMessage(error), 409);
  }
};
