import { useCallback, useEffect, useState } from 'react';

import { companionApi } from '../api/companion-api';
import type { CompanionStatus } from '../types';

export function useCompanionStatus(pollIntervalMs = 60_000) {
  const [status, setStatus] = useState<CompanionStatus | null>(null);

  const refresh = useCallback(async () => {
    try {
      setStatus(await companionApi.status());
    } catch {
      setStatus(null);
    }
  }, []);

  useEffect(() => {
    void refresh();
    const timer = window.setInterval(() => void refresh(), pollIntervalMs);
    return () => window.clearInterval(timer);
  }, [pollIntervalMs, refresh]);

  return { status, refresh };
}
