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
    <section className="space-y-3" aria-label={t('SOS Contacts', 'SOS Kontak')}>
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <UserCheck className="h-4 w-4 text-[#0A2540] dark:text-[#FACC15]" aria-hidden="true" />
          <h3 className="text-xs font-bold text-slate-600 dark:text-blue-200/80">
            {t('SOS Contacts', 'SOS Kontak')}
          </h3>
          <span className="rounded-full bg-[#EBF2FF] px-2 py-0.5 text-[11px] font-bold tabular-nums text-[#0A2540] dark:bg-[#102647] dark:text-[#FACC15]">
            {contacts.length}/{MAX_TRUSTED_CONTACTS}
          </span>
        </div>
        <span className="text-[11px] font-semibold text-slate-500 dark:text-blue-200/70">
          {syncing
            ? t('Syncing…', 'Syncing…')
            : user
              ? t('Synced', 'Synced')
              : t('Device', 'Device')}
        </span>
      </div>

      {contacts.length > 0 ? (
        <ul className="space-y-2">
          {contacts.map((c) => (
            <li
              key={c.phone_number}
              className="flex items-center justify-between gap-2 rounded-xl border border-[#0A2540]/12 bg-white/90 py-1 pl-3 pr-1 dark:border-[#1E3A5F] dark:bg-[#081529]"
            >
              <div className="min-w-0 py-1">
                <p className="truncate text-sm font-semibold text-[#0A2540] dark:text-slate-100">
                  {c.contact_name}
                </p>
                <p className="flex items-center gap-1 text-xs tabular-nums text-slate-500 dark:text-blue-200/70">
                  <Phone className="h-3 w-3 shrink-0" aria-hidden="true" />
                  {c.phone_number}
                </p>
              </div>
              <button
                type="button"
                onClick={() => void onRemove(c.phone_number)}
                aria-label={`${t('Remove', 'Alisin')} ${c.contact_name}`}
                className="apple-press inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-red-50 hover:text-red-600 dark:text-blue-200/70 dark:hover:bg-red-950/60 dark:hover:text-red-400"
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="rounded-xl border border-dashed border-[#0A2540]/20 bg-white/60 px-3 py-2 text-xs font-medium text-slate-500 dark:border-[#1E3A5F] dark:bg-[#081529]/70 dark:text-blue-200/70">
          {t('Up to 5 PH numbers', 'Hanggang 5 numero')}
        </p>
      )}

      {contacts.length < MAX_TRUSTED_CONTACTS && (
        <form onSubmit={handleSubmit} className="space-y-2">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={t('Name', 'Pangalan')}
              maxLength={80}
              className="min-h-11 w-full rounded-xl border border-[#0A2540]/18 bg-white px-3 text-base text-[#0A2540] placeholder:text-slate-400 focus:border-[#0A2540] focus:outline-none focus:ring-2 focus:ring-[#0A2540]/15 dark:border-[#1E3A5F] dark:bg-[#081529] dark:text-slate-100 dark:focus:border-[#FACC15]"
            />
            <input
              type="tel"
              inputMode="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="0917 123 4567"
              maxLength={24}
              className="min-h-11 w-full rounded-xl border border-[#0A2540]/18 bg-white px-3 text-base tabular-nums text-[#0A2540] placeholder:text-slate-400 focus:border-[#0A2540] focus:outline-none focus:ring-2 focus:ring-[#0A2540]/15 dark:border-[#1E3A5F] dark:bg-[#081529] dark:text-slate-100 dark:focus:border-[#FACC15]"
            />
          </div>
          {error && <p className="text-xs font-semibold text-red-600 dark:text-red-400">{error}</p>}
          <button
            type="submit"
            disabled={saving}
            className="apple-press inline-flex min-h-11 w-full items-center justify-center gap-1.5 rounded-xl bg-[#0A2540] px-3 text-sm font-bold text-white hover:bg-[#103466] disabled:opacity-60 dark:bg-[#FACC15] dark:text-[#0A2540] dark:hover:bg-[#FDE047]"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            {t('Add Contact', 'Magdagdag')}
          </button>
        </form>
      )}
    </section>
  );
}
