import { db, type MemoraDatabase } from '../database';
import { DEFAULT_APP_SETTINGS, type AppSettings } from '../../shared/types';

const SETTINGS_KEY = 'app_settings';

export async function getSettings(database: MemoraDatabase = db): Promise<AppSettings> {
  const row = await database.settings.get(SETTINGS_KEY);
  if (row) {
    return { ...DEFAULT_APP_SETTINGS, ...row.value };
  }

  // Fallback to chrome.storage.local if available
  if (typeof chrome !== 'undefined' && chrome.storage?.local) {
    try {
      const stored = await chrome.storage.local.get(SETTINGS_KEY);
      const val = stored[SETTINGS_KEY] as Partial<AppSettings> | undefined;
      if (val) {
        return { ...DEFAULT_APP_SETTINGS, ...val };
      }
    } catch {
      // Ignore storage fallback error and return defaults
    }
  }

  return { ...DEFAULT_APP_SETTINGS };
}

export async function updateSettings(
  patch: Partial<AppSettings>,
  database: MemoraDatabase = db
): Promise<AppSettings> {
  const current = await getSettings(database);
  const next: AppSettings = { ...current, ...patch };
  const now = Date.now();

  await database.settings.put({
    key: SETTINGS_KEY,
    value: next,
    updatedAt: now,
  });

  if (typeof chrome !== 'undefined' && chrome.storage?.local) {
    try {
      await chrome.storage.local.set({ [SETTINGS_KEY]: next });
    } catch {
      // Non-fatal if chrome.storage is unavailable in unit test environment
    }
  }

  return next;
}
