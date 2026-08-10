// @vitest-environment jsdom

import { beforeEach, describe, expect, it } from 'vitest';

import {
  AUTOMATION_PREFERENCE_STORAGE,
  AUTOMATION_PREFERENCE_TTL_MS,
  readAutomationPreference,
  writeAutomationPreference,
} from './automation-preference';

beforeEach(() => localStorage.clear());

describe('automation preference', () => {
  it('defaults to stopped when no cached preference exists', () => {
    expect(readAutomationPreference(1_000)).toBeNull();
  });

  it('restores toggle state during its 24-hour activity window', () => {
    writeAutomationPreference(true, 1_000);

    expect(readAutomationPreference(1_000 + AUTOMATION_PREFERENCE_TTL_MS - 1)).toEqual({
      enabled: true,
      updatedAt: 1_000,
    });
  });

  it('expires an inactive preference after 24 hours', () => {
    writeAutomationPreference(true, 1_000);

    expect(readAutomationPreference(1_000 + AUTOMATION_PREFERENCE_TTL_MS)).toBeNull();
    expect(localStorage.getItem(AUTOMATION_PREFERENCE_STORAGE)).toBeNull();
  });

  it('discards malformed cache data safely', () => {
    localStorage.setItem(AUTOMATION_PREFERENCE_STORAGE, '{bad json');

    expect(readAutomationPreference(1_000)).toBeNull();
  });
});
