import type { APIRoute } from 'astro';
import { z } from 'zod';

import { getCompanionRuntime } from '@/server/bootstrap/companion-runtime';
import { errorMessage, json, problem } from '@/server/http/responses';

const messageSchema = z.object({
  message: z.string().trim().min(1).max(1_000),
  history: z
    .array(z.object({ role: z.enum(['user', 'assistant']), content: z.string().trim().min(1).max(2_000) }))
    .max(12)
    .default([]),
});

export const POST: APIRoute = async ({ request }) => {
  try {
    const parsed = messageSchema.safeParse(await request.json());
    if (!parsed.success) return problem(parsed.error.issues[0]?.message ?? 'Invalid companion message.');
    const runtime = getCompanionRuntime();
    runtime.ensureStarted();
    return json(await runtime.ask(parsed.data));
  } catch (error) {
    return problem(errorMessage(error), 502);
  }
};
