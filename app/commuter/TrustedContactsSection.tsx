import { useState } from 'react';
import { Phone, Plus, Trash2, UserCheck } from 'lucide-react';
import type { TrustedContact } from '../core/types';
import { useAuth } from '../core/auth';
import { useI18n } from '../core/i18n';
import { MAX_TRUSTED_CONTACTS } from './useTrustedContacts';

interface TrustedContactsSectionProps {
  contacts: TrustedContact[];
  syncing: boolean;
  onAdd: (name: string, phone: string) => Promise<{ ok: boolean; error?: string }>;
  onRemove: (phone: string) => Promise<void>;
}

export function TrustedContactsSection({
  contacts,
  syncing,
  onAdd,
  onRemove,
}: TrustedContactsSectionProps) {
  const { t } = useI18n();
  const { user } = useAuth();
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      const res = await onAdd(name, phone);
      if (!res.ok) {
        setError(res.error ?? t('Unable to save contact.', 'Hindi ma-save ang kontak.'));
      } else {
        setName('');
        setPhone('');
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="space-y-3" aria-label={t('Trusted Emergency Contacts', 'Mga Pinagkakatiwalaang Kontak')}>
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <UserCheck className="h-4 w-4 text-blue-600 dark:text-blue-400" aria-hidden="true" />
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            {t('Trusted SOS Contacts', 'Mga SOS Kontak')} ({contacts.length}/{MAX_TRUSTED_CONTACTS})
          </h3>
        </div>
        <span className="text-[11px] text-slate-500 dark:text-slate-400">
          {syncing
            ? t('Syncing…', 'Nagsi-sync…')
            : user
              ? t('Synced to account', 'Naka-sync sa account')
              : t('Saved on device', 'Naka-save sa device')}
        </span>
      </div>

      {contacts.length > 0 ? (
        <ul className="space-y-2">
          {contacts.map((c) => (
            <li
              key={c.phone_number}
              className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/80 px-3 py-2 dark:border-slate-800 dark:bg-slate-900/70"
            >
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">
                  {c.contact_name}
                </p>
                <p className="flex items-center gap-1 text-xs tabular-nums text-slate-500 dark:text-slate-400">
                  <Phone className="h-3 w-3 shrink-0" aria-hidden="true" />
                  {c.phone_number}
                </p>
              </div>
              <button
                type="button"
                onClick={() => void onRemove(c.phone_number)}
                aria-label={`${t('Remove', 'Alisin')} ${c.contact_name}`}
                className="rounded-lg p-2 text-slate-500 transition hover:bg-red-50 hover:text-red-600 dark:text-slate-400 dark:hover:bg-red-950/60 dark:hover:text-red-400"
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="rounded-xl border border-dashed border-slate-300 bg-slate-50/50 px-3 py-2.5 text-xs text-slate-600 dark:border-slate-700 dark:bg-slate-900/40 dark:text-slate-400">
          {t(
            'Add up to 5 Philippine mobile numbers to receive your cellular SOS alert with GPS & unit plate.',
            'Magdagdag ng hanggang 5 numero sa Pilipinas para makatanggap ng cellular SOS na may GPS at plaka.',
          )}
        </p>
      )}

      {contacts.length < MAX_TRUSTED_CONTACTS && (
        <form onSubmit={handleSubmit} className="space-y-2">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={t('Contact name', 'Pangalan')}
              maxLength={80}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-base text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            />
            <input
              type="tel"
              inputMode="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="0917 123 4567"
              maxLength={24}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-base tabular-nums text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            />
          </div>
          {error && <p className="text-xs font-medium text-red-600 dark:text-red-400">{error}</p>}
          <button
            type="submit"
            disabled={saving}
            className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-blue-600 px-3 py-2.5 text-sm font-semibold text-white transition active:scale-[0.98] hover:bg-blue-700 disabled:opacity-60"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            {t('Add Trusted Contact', 'Magdagdag ng Kontak')}
          </button>
        </form>
      )}
    </section>
  );
}
