"use client";

import { useEffect, useState } from 'react';
import { scaleRangeError } from '@/lib/scaleSettings';

export default function ScaleSettingsForm() {
  const [range, setRange] = useState({ scale_min: '', scale_max: '' });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [message, setMessage] = useState<{ error: boolean; text: string } | null>(null);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const response = await fetch('/api/scale-settings');
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || 'Failed to load scale settings');
        if (active) setRange({
          scale_min: result.data.scale_min?.toString() ?? '',
          scale_max: result.data.scale_max?.toString() ?? '',
        });
      } catch (error) {
        if (active) {
          setLoadFailed(true);
          setMessage({ error: true, text: error instanceof Error ? error.message : 'Failed to load scale settings' });
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => { active = false; };
  }, []);

  async function save(event: React.FormEvent) {
    event.preventDefault();
    const body = {
      scale_min: range.scale_min === '' ? null : Number(range.scale_min),
      scale_max: range.scale_max === '' ? null : Number(range.scale_max),
    };
    const error = scaleRangeError(body);
    if (error) {
      setMessage({ error: true, text: error });
      return;
    }
    setSaving(true);
    setMessage(null);
    try {
      const response = await fetch('/api/scale-settings', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Failed to save scale settings');
      setMessage({ error: false, text: 'Scale settings saved. Existing readings are unchanged.' });
    } catch (error) {
      setMessage({ error: true, text: error instanceof Error ? error.message : 'Failed to save scale settings' });
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="mt-6 border-t border-gray-200 pt-6 dark:border-gray-700">
      <h3 className="mb-2 text-lg font-semibold text-gray-900 dark:text-white">Scale settings</h3>
      <p className="mb-4 text-sm text-gray-500 dark:text-gray-400">
        Optional proprietary visceral fat range (for example, 0 to 15). New readings use these bounds, not ranges supplied by an AI agent.
        Levels outside the range are capped. Leave both blank to store the reported level without a device range.
        Changing your scale does not change existing readings.
      </p>
      <form onSubmit={save} className="space-y-4">
        <fieldset disabled={loading || saving || loadFailed} className="grid grid-cols-2 gap-4">
          {(['scale_min', 'scale_max'] as const).map((field) => (
            <div key={field}>
              <label htmlFor={`settings-${field}`} className="mb-2 block text-sm text-gray-700 dark:text-gray-300">
                {field === 'scale_min' ? 'Minimum level' : 'Maximum level'}
              </label>
              <input id={`settings-${field}`} type="number" min="0" step="0.01"
                value={range[field]} onChange={(event) => setRange({ ...range, [field]: event.target.value })}
                placeholder={field === 'scale_min' ? '0' : '15'}
                className="w-full rounded-lg border border-gray-300 px-4 py-2 dark:border-gray-600 dark:bg-gray-700 dark:text-white" />
            </div>
          ))}
        </fieldset>
        <button type="submit" disabled={loading || saving || loadFailed}
          className="w-full rounded-lg bg-blue-600 px-6 py-3 font-semibold text-white hover:bg-blue-700 disabled:bg-gray-400">
          {loading ? 'Loading scale settings...' : saving ? 'Saving...' : 'Save Scale Settings'}
        </button>
        {message && <p role="status" className={message.error ? 'text-red-600 dark:text-red-400' : 'text-green-700 dark:text-green-400'}>{message.text}</p>}
      </form>
    </section>
  );
}
