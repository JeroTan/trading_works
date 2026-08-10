export const AUTOMATION_PREFERENCE_STORAGE = 'trading-works.automation';
export const AUTOMATION_PREFERENCE_TTL_MS = 24 * 60 * 60 * 1_000;

interface AutomationPreference {
  enabled: boolean;
  updatedAt: number;
}

export function readAutomationPreference(now = Date.now()): AutomationPreference | null {
  try {
    const raw = localStorage.getItem(AUTOMATION_PREFERENCE_STORAGE);
    if (!raw) return null;

    const value = JSON.parse(raw) as Partial<AutomationPreference>;
    if (typeof value.enabled !== 'boolean' || !Number.isFinite(value.updatedAt)) {
      localStorage.removeItem(AUTOMATION_PREFERENCE_STORAGE);
      return null;
    }
    if (now - Number(value.updatedAt) >= AUTOMATION_PREFERENCE_TTL_MS) {
      localStorage.removeItem(AUTOMATION_PREFERENCE_STORAGE);
      return null;
    }

    return { enabled: value.enabled, updatedAt: Number(value.updatedAt) };
  } catch {
    return null;
  }
}

export function writeAutomationPreference(enabled: boolean, updatedAt = Date.now()) {
  try {
    localStorage.setItem(AUTOMATION_PREFERENCE_STORAGE, JSON.stringify({ enabled, updatedAt }));
  } catch {
    // Runtime state remains authoritative when browser storage is unavailable.
  }
}
