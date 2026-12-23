import { useCallback, useEffect, useState } from 'react';
import type { TrustedContact } from '../core/types';
import { supabase } from '../core/supabase';
import { useAuth } from '../core/auth';
import { normalizePhPhone } from '../core/transitMath';
import { loadLocalTrustedContacts, saveLocalTrustedContacts } from '../core/transitStore';

export const MAX_TRUSTED_CONTACTS = 5;
const PH_MOBILE_REGEX = /^\+639\d{9}$/;

export function useTrustedContacts() {
  const { user } = useAuth();
  const [contacts, setContacts] = useState<TrustedContact[]>(() => loadLocalTrustedContacts());
  const [syncing, setSyncing] = useState(false);

  useEffect(() => {
    let active = true;
    if (!user?.id) {
      setContacts(loadLocalTrustedContacts());
      return;
    }

    async function syncFromCloud() {
      setSyncing(true);
      try {
        const { data, error } = await supabase
          .from('emergency_contacts')
          .select('id, contact_name, phone_number, preset_message')
          .eq('user_id', user!.id)
          .order('created_at', { ascending: true })
          .limit(MAX_TRUSTED_CONTACTS);

        if (!active) return;
        if (!error && Array.isArray(data)) {
          const cloud: TrustedContact[] = data.map((row) => ({
            id: row.id,
            contact_name: row.contact_name,
            phone_number: row.phone_number,
            preset_message: row.preset_message ?? undefined,
          }));
          if (cloud.length > 0) {
            setContacts(cloud);
            saveLocalTrustedContacts(cloud);
          } else {
            const local = loadLocalTrustedContacts();
            setContacts(local);
            if (local.length > 0) {
              await supabase.from('emergency_contacts').upsert(
                local.slice(0, MAX_TRUSTED_CONTACTS).map((c) => ({
                  user_id: user!.id,
                  contact_name: c.contact_name,
                  phone_number: c.phone_number,
                  preset_message: c.preset_message ?? 'EMERGENCY! I need help. Please check on me.',
                })),
                { onConflict: 'user_id,phone_number' },
              );
            }
          }
        }
      } finally {
        if (active) setSyncing(false);
      }
    }

    void syncFromCloud();
    return () => {
      active = false;
    };
  }, [user?.id]);

  const addContact = useCallback(
    async (nameRaw: string, phoneRaw: string): Promise<{ ok: boolean; error?: string }> => {
      const contactName = nameRaw.trim().slice(0, 80);
      const phone = normalizePhPhone(phoneRaw);
      if (!contactName) return { ok: false, error: 'Enter a contact name.' };
      if (!PH_MOBILE_REGEX.test(phone)) {
        return { ok: false, error: 'Enter a valid PH mobile number (e.g. 0917 123 4567).' };
      }

      const exists = contacts.some((c) => c.phone_number === phone);
      if (!exists && contacts.length >= MAX_TRUSTED_CONTACTS) {
        return { ok: false, error: 'Maximum of 5 trusted contacts reached.' };
      }

      const nextItem: TrustedContact = {
        contact_name: contactName,
        phone_number: phone,
        preset_message: 'EMERGENCY! I need help. Please check on me.',
      };
      const nextList = exists
        ? contacts.map((c) => (c.phone_number === phone ? { ...c, contact_name: contactName } : c))
        : [...contacts, nextItem];

      setContacts(nextList);
      saveLocalTrustedContacts(nextList);

      if (user?.id) {
        await supabase.from('emergency_contacts').upsert(
          {
            user_id: user.id,
            contact_name: nextItem.contact_name,
            phone_number: nextItem.phone_number,
            preset_message: nextItem.preset_message,
          },
          { onConflict: 'user_id,phone_number' },
        );
      }
      return { ok: true };
    },
    [contacts, user?.id],
  );

  const removeContact = useCallback(
    async (phoneNumber: string) => {
      const nextList = contacts.filter((c) => c.phone_number !== phoneNumber);
      setContacts(nextList);
      saveLocalTrustedContacts(nextList);
      if (user?.id) {
        await supabase
          .from('emergency_contacts')
          .delete()
          .eq('user_id', user.id)
          .eq('phone_number', phoneNumber);
      }
    },
    [contacts, user?.id],
  );

  return { contacts, syncing, addContact, removeContact };
}
