import type { APIRoute } from 'astro';

import { getCompanionRuntime } from '@/server/bootstrap/companion-runtime';
import { errorMessage, json, problem } from '@/server/http/responses';

export const GET: APIRoute = () => {
  try {
    const runtime = getCompanionRuntime();
    runtime.ensureStarted();
    return json(runtime.status());
  } catch (error) {
    return problem(errorMessage(error), 500);
  }
};
