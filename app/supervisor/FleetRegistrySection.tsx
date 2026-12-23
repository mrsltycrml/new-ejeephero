import { useCallback, useEffect, useState } from 'react';
import { Plus, Pencil, Trash2, Check, X } from 'lucide-react';
import { supabase } from '../core/supabase';
import { useI18n } from '../core/i18n';
import { ROUTE1_DEFAULT_NAME, type FleetRegistryUnitRow } from './supervisorConstants';
import { Button, Card, EmptyState, errorText, inputClass, tdClass, thClass } from './ui';

interface FleetRegistrySectionProps {
  onNotice: (notice: { tone: 'green' | 'red'; text: string } | null) => void;
}

const EMPTY_FORM = {
  body_number: '',
  plate_number: '',
  route_name: ROUTE1_DEFAULT_NAME,
  assigned_driver: '',
  notes: '',
};

export function FleetRegistrySection({ onNotice }: FleetRegistrySectionProps) {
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
      onNotice({ tone: 'red', text: t('Body number is required.', 'Kinakailangan ang body number.') });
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
      onNotice({ tone: 'green', text: editingId ? t('Fleet unit updated.', 'Na-update ang yunit.') : t('Fleet unit added.', 'Naidagdag ang yunit.') });
      await loadUnits();
    } catch (err) {
      onNotice({ tone: 'red', text: errorText(err, t('Unable to save fleet unit.', 'Hindi nai-save ang yunit.')) });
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
      onNotice({ tone: 'green', text: t(`Archived unit ${unit.body_number}.`, `Na-archive ang yunit ${unit.body_number}.`) });
      await loadUnits();
    } catch (err) {
      onNotice({ tone: 'red', text: errorText(err, t('Could not archive unit.', 'Hindi ma-archive ang yunit.')) });
    }
  };

  return (
    <Card
      title={t('Fleet Registry Units', 'Talaan ng Mga E-Jeep')}
      actions={
        <Button variant="primary" size="sm" onClick={openAdd}>
          <Plus className="h-3.5 w-3.5" />
          <span>{t('Add Unit', 'Magdagdag ng Yunit')}</span>
        </Button>
      }
    >
      {formOpen && (
        <form onSubmit={handleSave} className="mb-5 grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-700 dark:bg-slate-800/50 md:grid-cols-2 lg:grid-cols-3">
          <input value={form.body_number} onChange={e => setForm(f => ({ ...f, body_number: e.target.value }))} placeholder={t('Body Number (e.g. EJEEP-01)', 'Body Number')} required className={inputClass} />
          <input value={form.plate_number} onChange={e => setForm(f => ({ ...f, plate_number: e.target.value }))} placeholder={t('Plate Number (e.g. NBO-4821)', 'Plaka')} className={inputClass} />
          <input value={form.route_name} onChange={e => setForm(f => ({ ...f, route_name: e.target.value }))} placeholder={t('Route Name', 'Ruta')} className={inputClass} />
          <input value={form.assigned_driver} onChange={e => setForm(f => ({ ...f, assigned_driver: e.target.value }))} placeholder={t('Assigned Driver (optional)', 'Nakatalagang Drayber')} className={inputClass} />
          <input value={form.notes} onChange={e => setForm(f => ({ ...f, notes: e.target.value }))} placeholder={t('Notes (optional)', 'Tala')} className={inputClass} />
          <div className="flex items-center gap-2">
            <Button type="submit" variant="primary" size="sm" disabled={saving}>
              <Check className="h-3.5 w-3.5" />
              <span>{saving ? t('Saving…', 'Sine-save…') : editingId ? t('Update', 'I-update') : t('Save Unit', 'I-save')}</span>
            </Button>
            <Button variant="ghost" size="sm" onClick={() => setFormOpen(false)}>
              <X className="h-3.5 w-3.5" />
              <span>{t('Cancel', 'Kanselahin')}</span>
            </Button>
          </div>
        </form>
      )}

      {loading ? (
        <EmptyState>{t('Loading registered fleet units…', 'Kinukuha ang talaan ng yunit…')}</EmptyState>
      ) : units.length === 0 ? (
        <EmptyState>{t('No active fleet registry units yet.', 'Wala pang nakarehistrong yunit.')}</EmptyState>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse">
            <thead className="border-b border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-950/50">
              <tr>
                <th className={thClass}>{t('Body #', 'Body #')}</th>
                <th className={thClass}>{t('Plate #', 'Plaka')}</th>
                <th className={thClass}>{t('Route', 'Ruta')}</th>
                <th className={thClass}>{t('Assigned Driver', 'Drayber')}</th>
                <th className={thClass}>{t('Notes', 'Tala')}</th>
                <th className={thClass}>{t('Actions', 'Aksyon')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {units.map(u => (
                <tr key={u.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                  <td className={`${tdClass} font-bold text-slate-900 dark:text-slate-50`}>{u.body_number}</td>
                  <td className={`${tdClass} font-mono text-xs`}>{u.plate_number || '—'}</td>
                  <td className={tdClass}>{u.route_name}</td>
                  <td className={tdClass}>{u.assigned_driver || '—'}</td>
                  <td className={`${tdClass} text-xs text-slate-500`}>{u.notes || '—'}</td>
                  <td className={tdClass}>
                    <div className="flex gap-1.5">
                      <Button variant="secondary" size="sm" onClick={() => openEdit(u)}>
                        <Pencil className="h-3.5 w-3.5" />
                        <span>{t('Edit', 'I-edit')}</span>
                      </Button>
                      <Button variant="ghost" size="sm" onClick={() => void handleArchive(u)} className="text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-500/10">
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>{t('Archive', 'Tanggalin')}</span>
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
