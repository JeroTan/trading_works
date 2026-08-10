export const json = (data: unknown, init: ResponseInit = {}) =>
  Response.json(data, {
    ...init,
    headers: {
      'Cache-Control': 'no-store',
      ...init.headers,
    },
  });

export const problem = (message: string, status = 400) => json({ error: message }, { status });

export const errorMessage = (error: unknown) => (error instanceof Error ? error.message : 'Unexpected server error.');
