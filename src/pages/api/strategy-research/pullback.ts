import type { APIRoute } from 'astro';
import { z } from 'zod';

import type { PullbackResearchResponse } from '@/contracts/strategy-research';
import { getTradingRuntime } from '@/server/bootstrap/trading-runtime';
import { json, problem } from '@/server/http/responses';

const updateSchema = z.object({ enabled: z.boolean() }).strict();

export const GET: APIRoute = async () => {
  try {
    return json(getTradingRuntime().pullbackResearch.snapshot() satisfies PullbackResearchResponse);
  } catch {
    return problem('Strategy test could not load. Real trading was not changed. Try again.', 500);
  }
};

export const PATCH: APIRoute = async ({ request }) => {
  try {
    const parsed = updateSchema.safeParse(await request.json());
    if (!parsed.success) return problem('Choose whether the strategy test is On or Off. Real trading was not changed.');
    return json(
      getTradingRuntime().pullbackResearch.setEnabled(parsed.data.enabled) satisfies PullbackResearchResponse,
    );
  } catch {
    return problem('Strategy test setting could not be saved. Real trading was not changed. Try again.', 500);
  }
};
