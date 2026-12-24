import { useCallback, useEffect, useState } from 'react';
import { Plus, Pencil, Trash2, Check, X } from 'lucide-react';
import { supabase } from '../core/supabase';
import { useI18n } from '../core/i18n';
import type { RouteRecord } from '../core/types';
import { ROUTE1_DEFAULT_NAME, type FleetRegistryUnitRow } from './supervisorConstants';
import { Button, Card, EmptyState, errorText, inputClass, tdClass, thClass } from './ui';

interface FleetRegistrySectionProps {
  routes?: RouteRecord[];
  onNotice: (notice: { tone: 'green' | 'red'; text: string } | null) => void;
}

const EMPTY_FORM = {
  body_number: '',
  plate_number: '',
  route_name: ROUTE1_DEFAULT_NAME,
  assigned_driver: '',
  notes: '',
};

export function FleetRegistrySection({ routes = [], onNotice }: FleetRegistrySectionProps) {
  const { t } = useI18n();
  const [units, setUnits] = useState<FleetRegistryUnitRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);

  const loadUnits = useCallback(async () => {
    setLoading(true);
    const { data, error } = await supabase
      .from('fleet_registry_units')
      .select('id,body_number,plate_number,route_name,assigned_driver,notes,created_at,updated_at,deleted_at')
      .is('deleted_at', null)
      .order('body_number', { ascending: true });
    if (!error && Array.isArray(data)) {
      setUnits(data as FleetRegistryUnitRow[]);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void loadUnits();
  }, [loadUnits]);

  const openAdd = () => {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setFormOpen(true);
  };

  const openEdit = (unit: FleetRegistryUnitRow) => {
    setEditingId(unit.id);
    setForm({
      body_number: unit.body_number,
      plate_number: unit.plate_number ?? '',
      route_name: unit.route_name || ROUTE1_DEFAULT_NAME,
      assigned_driver: unit.assigned_driver ?? '',
      notes: unit.notes ?? '',
    });
    setFormOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.body_number.trim()) {
      onNotice({ tone: 'red', text: t('Body # required.', 'Kinakailangan ang body #.') });
      return;
    }
    setSaving(true);
    onNotice(null);
    const payload = {
      body_number: form.body_number.trim(),
      plate_number: form.plate_number.trim() || null,
      route_name: form.route_name.trim() || ROUTE1_DEFAULT_NAME,
      assigned_driver: form.assigned_driver.trim() || null,
      notes: form.notes.trim() || null,
    };
    try {
      const res = editingId
        ? await supabase.from('fleet_registry_units').update(payload).eq('id', editingId)
        : await supabase.from('fleet_registry_units').insert(payload);
      if (res.error) throw res.error;
      setFormOpen(false);
      setEditingId(null);
      setForm(EMPTY_FORM);
      onNotice({ tone: 'green', text: editingId ? t('Unit updated.', 'Na-update ang yunit.') : t('Unit added.', 'Naidagdag ang yunit.') });
      await loadUnits();
    } catch (err) {
      onNotice({ tone: 'red', text: errorText(err, t('Save failed.', 'Hindi nai-save.')) });
    } finally {
      setSaving(false);
    }
  };

  const handleArchive = async (unit: FleetRegistryUnitRow) => {
    onNotice(null);
    try {
      const { error } = await supabase
        .from('fleet_registry_units')
        .update({ deleted_at: new Date().toISOString() })
        .eq('id', unit.id);
      if (error) throw error;
      onNotice({ tone: 'green', text: t(`Archived ${unit.body_number}.`, `Na-archive: ${unit.body_number}.`) });
      await loadUnits();
    } catch (err) {
      onNotice({ tone: 'red', text: errorText(err, t('Archive failed.', 'Hindi ma-archive.')) });
    }
  };

  return (
    <Card
      title={t('Fleet Units', 'Mga Yunit')}
      className="overflow-hidden [&>div:last-child]:p-0"
      actions={
        <Button variant="primary" size="sm" onClick={openAdd} className="apple-press min-h-10 touch-manipulation duration-100 active:scale-[0.97]">
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{t('Add Unit', 'Dagdag')}</span>
        </Button>
      }
    >
      {formOpen && (
        <div className="border-b border-[#0A2540]/10 p-4 dark:border-[#1E3A5F]">
          <form onSubmit={handleSave} className="grid grid-cols-1 gap-3 rounded-xl border border-[#0A2540]/12 bg-[#F4F7FC] p-3.5 dark:border-[#1E3A5F] dark:bg-[#081529] md:grid-cols-2 lg:grid-cols-3">
            <input
              aria-label={t('Body number', 'Body number')}
              value={form.body_number}
              onChange={e => setForm(f => ({ ...f, body_number: e.target.value }))}
              placeholder={t('Body #', 'Body #')}
              required
              className={`${inputClass} min-h-10`}
            />
            <input
              aria-label={t('Plate number', 'Plaka')}
              value={form.plate_number}
              onChange={e => setForm(f => ({ ...f, plate_number: e.target.value }))}
              placeholder={t('Plate #', 'Plaka')}
              className={`${inputClass} min-h-10 font-mono`}
            />
            <div>
              <input
                list="fleet-registry-route-options"
                aria-label={t('Route name', 'Ruta')}
                value={form.route_name}
                onChange={e => setForm(f => ({ ...f, route_name: e.target.value }))}
                placeholder={t('Route', 'Ruta')}
                className={`${inputClass} min-h-10`}
              />
              {routes.length > 0 && (
                <datalist id="fleet-registry-route-options">
                  {routes.map((r) => (
                    <option key={r.id} value={r.name} />
                  ))}
                </datalist>
              )}
            </div>
            <input
              aria-label={t('Assigned driver', 'Drayber')}
              value={form.assigned_driver}
              onChange={e => setForm(f => ({ ...f, assigned_driver: e.target.value }))}
              placeholder={t('Driver', 'Drayber')}
              className={`${inputClass} min-h-10`}
            />
            <input
              aria-label={t('Notes', 'Tala')}
              value={form.notes}
              onChange={e => setForm(f => ({ ...f, notes: e.target.value }))}
              placeholder={t('Notes', 'Tala')}
              className={`${inputClass} min-h-10`}
            />
            <div className="flex items-center gap-2">
              <Button type="submit" variant="primary" size="sm" disabled={saving} className="apple-press min-h-10 touch-manipulation duration-100 active:scale-[0.97]">
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{saving ? t('Saving…', 'Saving…') : editingId ? t('Update', 'Update') : t('Save', 'I-save')}</span>
              </Button>
              <Button variant="ghost" size="sm" onClick={() => setFormOpen(false)} className="apple-press min-h-10 touch-manipulation duration-100 active:scale-[0.97]">
                <X className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t('Cancel', 'Kansela')}</span>
              </Button>
            </div>
          </form>
        </div>
      )}

      {loading ? (
        <EmptyState>{t('Loading…', 'Kinukuha…')}</EmptyState>
      ) : units.length === 0 ? (
        <EmptyState>{t('No units', 'Walang yunit')}</EmptyState>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse">
            <thead className="border-b border-[#0A2540]/12 bg-[#F4F7FC] dark:border-[#1E3A5F] dark:bg-[#081529]">
              <tr>
                <th className={thClass}>{t('Body #', 'Body #')}</th>
                <th className={thClass}>{t('Plate #', 'Plaka')}</th>
                <th className={thClass}>{t('Route', 'Ruta')}</th>
                <th className={thClass}>{t('Driver', 'Drayber')}</th>
                <th className={thClass}>{t('Notes', 'Tala')}</th>
                <th className={thClass}>{t('Action', 'Aksyon')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#0A2540]/10 dark:divide-[#1E3A5F]/70">
              {units.map(u => (
                <tr key={u.id} className="hover:bg-[#EBF2FF]/50 dark:hover:bg-[#102647]/45">
                  <td className={`${tdClass} font-bold tabular-nums text-[#0A2540] dark:text-slate-50`}>{u.body_number}</td>
                  <td className={`${tdClass} font-mono text-xs tabular-nums text-slate-600 dark:text-blue-200/80`}>{u.plate_number || '—'}</td>
                  <td className={tdClass}>{u.route_name}</td>
                  <td className={tdClass}>{u.assigned_driver || '—'}</td>
                  <td className={`${tdClass} text-xs text-slate-500 dark:text-blue-200/70`}>{u.notes || '—'}</td>
                  <td className={tdClass}>
                    <div className="flex gap-1.5">
                      <Button variant="secondary" size="sm" onClick={() => openEdit(u)} className="apple-press min-h-10 touch-manipulation duration-100 active:scale-[0.97]">
                        <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{t('Edit', 'I-edit')}</span>
                      </Button>
                      <Button variant="ghost" size="sm" onClick={() => void handleArchive(u)} className="apple-press min-h-10 touch-manipulation text-red-600 duration-100 hover:bg-red-50 active:scale-[0.97] dark:text-red-400 dark:hover:bg-red-500/15">
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{t('Archive', 'I-archive')}</span>
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}
