import React, { useEffect, useState } from 'react';
import { db } from '../../db/database';
import { getSettings, updateSettings } from '../../db/repositories/settingsRepo';
import { DEFAULT_APP_SETTINGS, type AppSettings, type RetentionPolicy } from '../../shared/types';

export default function SettingsView(): React.JSX.Element {
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_APP_SETTINGS);
  const [savedNotice, setSavedNotice] = useState(false);

  useEffect(() => {
    void getSettings(db).then(setSettings);
  }, []);

  async function patch(partial: Partial<AppSettings>) {
    const updated = await updateSettings(partial, db);
    setSettings(updated);
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 1500);
  }

  return (
    <div className="space-y-6 max-w-2xl">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-semibold tracking-tight">Settings</h2>
          <p className="text-sm text-[#9AA4B2] mt-1">
            Configure backup, memory extraction, retention, and secret redaction.
          </p>
        </div>
        {savedNotice && (
          <span className="text-xs px-2.5 py-1 rounded-full bg-[#42D4F5]/15 text-[#42D4F5]">
            Saved
          </span>
        )}
      </div>

      <div className="rounded-xl bg-[#12161C] border border-white/10 divide-y divide-white/10">
        <label className="p-4 flex items-center justify-between gap-4 cursor-pointer">
          <div>
            <p className="text-sm font-medium">Automatic Local Backup</p>
            <p className="text-xs text-[#9AA4B2]">
              Incrementally save newly rendered messages locally as they appear.
            </p>
          </div>
          <input
            type="checkbox"
            checked={settings.autoBackupEnabled}
            onChange={(e) => void patch({ autoBackupEnabled: e.target.checked })}
            className="w-4 h-4 accent-[#42D4F5]"
          />
        </label>

        <label className="p-4 flex items-center justify-between gap-4 cursor-pointer">
          <div>
            <p className="text-sm font-medium">Automatic Memory Summary</p>
            <p className="text-xs text-[#9AA4B2]">
              Automatically generate a structured local summary when conversations update.
            </p>
          </div>
          <input
            type="checkbox"
            checked={settings.autoSummaryEnabled}
            onChange={(e) => void patch({ autoSummaryEnabled: e.target.checked })}
            className="w-4 h-4 accent-[#42D4F5]"
          />
        </label>

        <label className="p-4 flex items-center justify-between gap-4 cursor-pointer">
          <div>
            <p className="text-sm font-medium">Redact Secrets Before Transfer</p>
            <p className="text-xs text-[#9AA4B2]">
              Strip likely API keys, bearer tokens, and private keys before creating Drop Memory
              packages.
            </p>
          </div>
          <input
            type="checkbox"
            checked={settings.redactSecretsOnTransfer}
            onChange={(e) => void patch({ redactSecretsOnTransfer: e.target.checked })}
            className="w-4 h-4 accent-[#42D4F5]"
          />
        </label>

        <div className="p-4 flex items-center justify-between gap-4">
          <div>
            <p className="text-sm font-medium">Retention Policy</p>
            <p className="text-xs text-[#9AA4B2]">
              Controls automatic cleanup eligibility (never deletes pinned memories when preserved).
            </p>
          </div>
          <select
            value={settings.retentionPolicy}
            onChange={(e) => void patch({ retentionPolicy: e.target.value as RetentionPolicy })}
            className="px-3 py-1.5 rounded-lg bg-[#0B0D10] border border-white/10 text-xs text-[#F4F7FA]"
          >
            <option value="keep_all">Keep Everything</option>
            <option value="30_days">Keep Last 30 Days</option>
            <option value="60_days">Keep Last 60 Days</option>
            <option value="90_days">Keep Last 90 Days</option>
            <option value="180_days">Keep Last 180 Days</option>
          </select>
        </div>
      </div>
    </div>
  );
}
