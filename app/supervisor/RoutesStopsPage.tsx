import { useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowLeftRight,
  ArrowUp,
  Check,
  ChevronDown,
  ChevronUp,
  MapPinPlus,
  Plus,
  Spline,
  Trash2,
  Undo2,
  Upload,
  X,
} from 'lucide-react';
import { ROUTE1_FALLBACK_COORDS } from '../commuter/commuterHelpers';
import { normalizeDisplayStopNumber } from '../core/liveTracking';
import { ROUTE1_IDS, shortRouteLabel } from '../core/routeVisuals';
import { useI18n } from '../core/i18n';
import type { GeoPoint, RouteRecord, StopRecord } from '../core/types';
import { RouteEditorMapCanvas, type RouteEditorMode } from './RouteEditorMapCanvas';
import {
  DEFAULT_CATALOG_SOURCE_URL,
  ROUTE_COLOR_PRESETS,
  computePolylineLengthKm,
  parseRouteLineInput,
  publishSupervisorRouteLine,
  reorderSupervisorStop,
  retireSupervisorRoute,
  retireSupervisorStop,
  saveSupervisorRoute,
  saveSupervisorStop,
} from './routeCatalogService';
import { Badge, Button, Card, EmptyState, Notice, PageHeader, cx, errorText, inputClass } from './ui';

interface RoutesStopsPageProps {
  routes: RouteRecord[];
  stops: StopRecord[];
  onCatalogChanged: () => Promise<void>;
}

type InspectorTab = 'stops' | 'line' | 'route';

const GEOFENCE_PRESETS = [35, 45, 60, 80] as const;

export function RoutesStopsPage({ routes, stops, onCatalogChanged }: RoutesStopsPageProps) {
  const { t } = useI18n();
  const [selectedRouteId, setSelectedRouteId] = useState<string>(() => routes[0]?.id ?? '');
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>('stops');
  const [mapMode, setMapMode] = useState<RouteEditorMode>('view');
  const [fitSignal, setFitSignal] = useState(0);
  const [focusStopSignal, setFocusStopSignal] = useState(0);
  const [notice, setNotice] = useState<{ tone: 'green' | 'red'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  // New Route inline form
  const [newRouteOpen, setNewRouteOpen] = useState(false);
  const [newRouteName, setNewRouteName] = useState('');
  const [newRouteHours, setNewRouteHours] = useState('5:00 AM – 10:00 PM');
  const [newRouteColor, setNewRouteColor] = useState<string>(ROUTE_COLOR_PRESETS[0]);
  const [newRouteDraft, setNewRouteDraft] = useState(false);
  const [newRouteDesc, setNewRouteDesc] = useState('');

  // Selected stop edit state
  const [selectedStopId, setSelectedStopId] = useState<string | null>(null);
  const [editStopName, setEditStopName] = useState('');
  const [editStopSeq, setEditStopSeq] = useState(1);
  const [editStopRadius, setEditStopRadius] = useState(45);
  const [editStopUse, setEditStopUse] = useState<'none' | 'board' | 'alight' | 'both'>('none');
  const [editStopLat, setEditStopLat] = useState('');
  const [editStopLng, setEditStopLng] = useState('');
  const [editStopLandmark, setEditStopLandmark] = useState('');
  const [editStopSourceUrl, setEditStopSourceUrl] = useState(DEFAULT_CATALOG_SOURCE_URL);
  const [editStopDetailsOpen, setEditStopDetailsOpen] = useState(false);
  const [confirmDeleteStopId, setConfirmDeleteStopId] = useState<string | null>(null);

  // New stop draft state
  const [pendingNewStop, setPendingNewStop] = useState<GeoPoint | null>(null);
  const [newStopFormOpen, setNewStopFormOpen] = useState(false);
  const [newStopName, setNewStopName] = useState('');
  const [newStopSeq, setNewStopSeq] = useState(1);
  const [newStopRadius, setNewStopRadius] = useState(45);
  const [newStopUse, setNewStopUse] = useState<'none' | 'board' | 'alight' | 'both'>('none');
  const [newStopLat, setNewStopLat] = useState('14.5655');
  const [newStopLng, setNewStopLng] = useState('121.0266');
  const [newStopLandmark, setNewStopLandmark] = useState('');
  const [newStopSourceUrl, setNewStopSourceUrl] = useState(DEFAULT_CATALOG_SOURCE_URL);
  const [newStopDetailsOpen, setNewStopDetailsOpen] = useState(false);

  // Draft route line editor state
  const [linePoints, setLinePoints] = useState<GeoPoint[]>([]);
  const [lineDirty, setLineDirty] = useState(false);
  const [lineIsDefaultSeed, setLineIsDefaultSeed] = useState(false);
  const [lineSourceUrl, setLineSourceUrl] = useState(DEFAULT_CATALOG_SOURCE_URL);
  const [lineSourceOpen, setLineSourceOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [importText, setImportText] = useState('');

  // Selected route edit form state
  const [routeName, setRouteName] = useState('');
  const [routeHours, setRouteHours] = useState('');
  const [routeColor, setRouteColor] = useState('#0A2540');
  const [routeDraft, setRouteDraft] = useState(false);
  const [routeDesc, setRouteDesc] = useState('');
  const [confirmArchiveRoute, setConfirmArchiveRoute] = useState(false);

  // Keep selectedRouteId valid if routes load or archive
  useEffect(() => {
    if (routes.length === 0) {
      setSelectedRouteId('');
      return;
    }
    if (!routes.some((r) => r.id === selectedRouteId)) {
      setSelectedRouteId(routes[0].id);
    }
  }, [routes, selectedRouteId]);

  const selectedRoute = useMemo(
    () => routes.find((r) => r.id === selectedRouteId) ?? routes[0] ?? null,
    [routes, selectedRouteId],
  );

  const routeStops = useMemo(() => {
    if (!selectedRoute) return [];
    return stops
      .filter((s) => s.route_id === selectedRoute.id)
      .sort((a, b) => (a.sequence_order ?? 0) - (b.sequence_order ?? 0));
  }, [stops, selectedRoute]);

  const selectedStop = useMemo(
    () => routeStops.find((s) => s.id === selectedStopId) ?? null,
    [routeStops, selectedStopId],
  );

  const liveRouteCount = useMemo(() => routes.filter((r) => !r.is_coming_soon).length, [routes]);

  // Reset per-route drafts when switching route
  useEffect(() => {
    if (!selectedRoute) {
      setLinePoints([]);
      setLineDirty(false);
      setLineIsDefaultSeed(false);
      return;
    }
    setRouteName(selectedRoute.name);
    setRouteHours(selectedRoute.operating_hours ?? '');
    setRouteColor(selectedRoute.color_code || '#0A2540');
    setRouteDraft(Boolean(selectedRoute.is_coming_soon));
    setRouteDesc(selectedRoute.description ?? '');
    setLineSourceUrl(selectedRoute.geometry_source_url || DEFAULT_CATALOG_SOURCE_URL);
    setConfirmArchiveRoute(false);
    setSelectedStopId(null);
    setPendingNewStop(null);
    setNewStopFormOpen(false);
    setConfirmDeleteStopId(null);
    setMapMode('view');

    if (selectedRoute.coordinates && selectedRoute.coordinates.length >= 2) {
      setLinePoints(selectedRoute.coordinates);
      setLineIsDefaultSeed(false);
    } else if (ROUTE1_IDS.has(selectedRoute.id)) {
      setLinePoints(ROUTE1_FALLBACK_COORDS);
      setLineIsDefaultSeed(true);
    } else {
      setLinePoints([]);
      setLineIsDefaultSeed(false);
    }
    setLineDirty(false);
  }, [selectedRoute?.id]);

  // Keep route form synced when route metadata refreshes after save (without clobbering dirty line edits)
  useEffect(() => {
    if (!selectedRoute) return;
    setRouteName(selectedRoute.name);
    setRouteHours(selectedRoute.operating_hours ?? '');
    setRouteColor(selectedRoute.color_code || '#0A2540');
    setRouteDraft(Boolean(selectedRoute.is_coming_soon));
    setRouteDesc(selectedRoute.description ?? '');
    if (!lineDirty) {
      if (selectedRoute.coordinates && selectedRoute.coordinates.length >= 2) {
        setLinePoints(selectedRoute.coordinates);
        setLineIsDefaultSeed(false);
      } else if (ROUTE1_IDS.has(selectedRoute.id)) {
        setLinePoints(ROUTE1_FALLBACK_COORDS);
        setLineIsDefaultSeed(true);
      }
    }
  }, [selectedRoute]);

  // Populate selected stop editor whenever selectedStop changes
  useEffect(() => {
    if (!selectedStop) return;
    const idx = routeStops.findIndex((s) => s.id === selectedStop.id);
    setEditStopName(selectedStop.name);
    setEditStopSeq(normalizeDisplayStopNumber(selectedStop, Math.max(0, idx), routeStops));
    setEditStopRadius(selectedStop.geofence_radius_meters || 45);
    setEditStopUse(selectedStop.passenger_use ?? 'none');
    setEditStopLat(selectedStop.latitude.toFixed(6));
    setEditStopLng(selectedStop.longitude.toFixed(6));
    setEditStopLandmark(selectedStop.landmark_desc ?? '');
    setEditStopSourceUrl(selectedStop.location_source_url || DEFAULT_CATALOG_SOURCE_URL);
    setConfirmDeleteStopId(null);
  }, [selectedStop?.id, selectedStop?.latitude, selectedStop?.longitude, selectedStop?.sequence_order]);

  const lineLengthKm = useMemo(() => computePolylineLengthKm(linePoints), [linePoints]);

  const handleCreateRoute = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setNotice(null);
    try {
      const createdId = await saveSupervisorRoute(null, {
        name: newRouteName,
        operatingHours: newRouteHours,
        colorCode: newRouteColor,
        isComingSoon: newRouteDraft,
        description: newRouteDesc,
      });
      await onCatalogChanged();
      setSelectedRouteId(createdId);
      setNewRouteOpen(false);
      setNewRouteName('');
      setNewRouteDesc('');
      setNewRouteDraft(false);
      setInspectorTab('stops');
      setNotice({ tone: 'green', text: t('Route created.', 'Nagawang ruta.') });
    } catch (err) {
      setNotice({ tone: 'red', text: errorText(err, t('Failed to create route.', 'Hindi nagawa ang ruta.')) });
    } finally {
      setBusy(false);
    }
  };

  const handleSaveRoute = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedRoute) return;
    setBusy(true);
    setNotice(null);
    try {
      await saveSupervisorRoute(selectedRoute.id, {
        name: routeName,
        operatingHours: routeHours,
        colorCode: routeColor,
        isComingSoon: routeDraft,
        description: routeDesc,
      });
      await onCatalogChanged();
      setNotice({ tone: 'green', text: t('Route updated.', 'Na-update ang ruta.') });
    } catch (err) {
      setNotice({ tone: 'red', text: errorText(err, t('Failed to save route.', 'Hindi nai-save ang ruta.')) });
    } finally {
      setBusy(false);
    }
  };

  const handleArchiveRoute = async () => {
    if (!selectedRoute) return;
    if (!selectedRoute.is_coming_soon && liveRouteCount <= 1) {
      setNotice({
        tone: 'red',
        text: t('Keep at least one live route active.', 'Mag-iwan ng kahit isang live na ruta.'),
      });
      setConfirmArchiveRoute(false);
      return;
    }
    setBusy(true);
    setNotice(null);
    try {
      await retireSupervisorRoute(selectedRoute.id);
      await onCatalogChanged();
      setConfirmArchiveRoute(false);
      setNotice({ tone: 'green', text: t('Route archived.', 'Na-archive ang ruta.') });
    } catch (err) {
      setNotice({ tone: 'red', text: errorText(err, t('Failed to archive route.', 'Hindi ma-archive ang ruta.')) });
    } finally {
      setBusy(false);
    }
  };

  const startAddStopFlow = () => {
    setInspectorTab('stops');
    setSelectedStopId(null);
    setNewStopSeq(routeStops.length + 1);
    setNewStopName('');
    setNewStopRadius(45);
    setNewStopUse('none');
    setNewStopLandmark('');
    setNewStopSourceUrl(DEFAULT_CATALOG_SOURCE_URL);
    setNewStopFormOpen(true);
    setMapMode('add_stop');
  };

  const handleMapPickNewStop = (pt: GeoPoint) => {
    setPendingNewStop(pt);
    setNewStopLat(pt.latitude.toFixed(6));
    setNewStopLng(pt.longitude.toFixed(6));
    setNewStopSeq(routeStops.length + 1);
    setNewStopFormOpen(true);
    setInspectorTab('stops');
  };

  const handleCreateStop = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedRoute) return;
    const lat = Number(newStopLat);
    const lng = Number(newStopLng);
    setBusy(true);
    setNotice(null);
    try {
      await saveSupervisorStop(selectedRoute, null, {
        name: newStopName,
        latitude: lat,
        longitude: lng,
        sequenceOrder: Math.min(routeStops.length + 1, Math.max(1, newStopSeq)),
        geofenceRadiusMeters: newStopRadius,
        landmarkDesc: newStopLandmark || undefined,
        passengerUse: newStopUse === 'none' ? undefined : newStopUse,
        locationSourceUrl: newStopSourceUrl,
        stopDetailsSourceUrl: newStopSourceUrl,
        passengerUseSourceUrl: newStopSourceUrl,
      });
      await onCatalogChanged();
      setPendingNewStop(null);
      setNewStopFormOpen(false);
      setMapMode('view');
      setNotice({ tone: 'green', text: t('Stop added.', 'Naidagdag ang stop.') });
    } catch (err) {
      setNotice({ tone: 'red', text: errorText(err, t('Failed to add stop.', 'Hindi naidagdag ang stop.')) });
    } finally {
      setBusy(false);
    }
  };

  const handleSaveStop = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedRoute || !selectedStop) return;
    setBusy(true);
    setNotice(null);
    try {
      await saveSupervisorStop(selectedRoute, selectedStop.id, {
        existingStop: selectedStop,
        name: editStopName,
        latitude: Number(editStopLat),
        longitude: Number(editStopLng),
        sequenceOrder: Math.min(routeStops.length, Math.max(1, editStopSeq)),
        geofenceRadiusMeters: editStopRadius,
        landmarkDesc: editStopLandmark,
        passengerUse: editStopUse === 'none' ? null : editStopUse,
        locationSourceUrl: editStopSourceUrl,
        stopDetailsSourceUrl: editStopSourceUrl,
        passengerUseSourceUrl: editStopSourceUrl,
      });
      await onCatalogChanged();
      setNotice({ tone: 'green', text: t('Stop updated.', 'Na-update ang stop.') });
    } catch (err) {
      setNotice({ tone: 'red', text: errorText(err, t('Failed to update stop.', 'Hindi na-update ang stop.')) });
    } finally {
      setBusy(false);
    }
  };

  const handleMoveStop = async (stop: StopRecord, delta: -1 | 1) => {
    if (!selectedRoute) return;
    const idx = routeStops.findIndex((s) => s.id === stop.id);
    if (idx === -1) return;
    const targetPos = idx + 1 + delta;
    if (targetPos < 1 || targetPos > routeStops.length) return;
    setBusy(true);
    setNotice(null);
    try {
      await reorderSupervisorStop(selectedRoute, stop, targetPos);
      await onCatalogChanged();
      setNotice({ tone: 'green', text: t(`Moved to #${targetPos}.`, `Inilipat sa #${targetPos}.`) });
    } catch (err) {
      setNotice({ tone: 'red', text: errorText(err, t('Failed to reorder stop.', 'Hindi nailipat ang stop.')) });
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteStop = async (stopId: string) => {
    setBusy(true);
    setNotice(null);
    try {
      await retireSupervisorStop(stopId);
      await onCatalogChanged();
      if (selectedStopId === stopId) setSelectedStopId(null);
      setConfirmDeleteStopId(null);
      setNotice({ tone: 'green', text: t('Stop removed.', 'Tinanggal ang stop.') });
    } catch (err) {
      setNotice({ tone: 'red', text: errorText(err, t('Failed to remove stop.', 'Hindi matanggal ang stop.')) });
    } finally {
      setBusy(false);
    }
  };

  const handleFromStops = () => {
    if (routeStops.length < 2) {
      setNotice({ tone: 'red', text: t('Add at least 2 stops first.', 'Magdagdag muna ng 2 stops.') });
      return;
    }
    setLinePoints(routeStops.map((s) => ({ latitude: s.latitude, longitude: s.longitude })));
    setLineDirty(true);
    setLineIsDefaultSeed(false);
    setInspectorTab('line');
  };

  const handleApplyImport = () => {
    const parsed = parseRouteLineInput(importText);
    if (!parsed) {
      setNotice({
        tone: 'red',
        text: t('Invalid format. Use GeoJSON LineString, JSON coords, or "lat, lng" lines.', 'Maling format. Gumamit ng GeoJSON o "lat, lng" na linya.'),
      });
      return;
    }
    setLinePoints(parsed);
    setLineDirty(true);
    setLineIsDefaultSeed(false);
    setImportOpen(false);
    setImportText('');
    setFitSignal((n) => n + 1);
    setNotice({ tone: 'green', text: t(`Loaded ${parsed.length} points.`, `Na-load ang ${parsed.length} puntos.`) });
  };

  const handlePublishLine = async () => {
    if (!selectedRoute) return;
    setBusy(true);
    setNotice(null);
    try {
      await publishSupervisorRouteLine(selectedRoute, linePoints, {
        sourceUrl: lineSourceUrl,
        activateIfComingSoon: Boolean(selectedRoute.is_coming_soon),
      });
      await onCatalogChanged();
      setLineDirty(false);
      setLineIsDefaultSeed(false);
      setMapMode('view');
      setNotice({
        tone: 'green',
        text: selectedRoute.is_coming_soon
          ? t('Route is live & line saved.', 'Live na ang ruta at nai-save ang linya.')
          : t('Route line published.', 'Nai-publish ang linya ng ruta.'),
      });
    } catch (err) {
      setNotice({ tone: 'red', text: errorText(err, t('Failed to publish line.', 'Hindi nai-publish ang linya.')) });
    } finally {
      setBusy(false);
    }
  };

  const showLineActionBar = mapMode === 'draw_line' || lineDirty;

  return (
    <div className="min-w-0 space-y-4">
      <PageHeader
        title={t('Routes & Stops', 'Mga Ruta at Stop')}
        actions={
          <Button
            variant="primary"
            size="sm"
            onClick={() => setNewRouteOpen((v) => !v)}
            className="apple-press min-h-10"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>{t('New Route', 'Bagong Ruta')}</span>
          </Button>
        }
      />

      {notice && <Notice tone={notice.tone}>{notice.text}</Notice>}

      {/* Horizontal Route Selector Strip */}
      <div className="no-scrollbar flex max-w-full items-center gap-2 overflow-x-auto pb-1">
        {routes.map((route) => {
          const active = route.id === selectedRoute?.id;
          const stopCount = stops.filter((s) => s.route_id === route.id).length;
          return (
            <button
              key={route.id}
              type="button"
              onClick={() => setSelectedRouteId(route.id)}
              className={cx(
                'apple-press inline-flex min-h-11 shrink-0 items-center gap-2 rounded-2xl border px-3.5 py-2 text-xs font-bold transition-colors',
                active
                  ? 'border-[#0A2540] bg-[#0A2540] text-white shadow-sm dark:border-[#FACC15] dark:bg-[#FACC15] dark:text-[#0A2540]'
                  : 'apple-glass border-[#0A2540]/12 text-[#0A2540] hover:bg-[#EBF2FF] dark:border-[#1E3A5F] dark:text-slate-100 dark:hover:bg-[#102647]',
              )}
            >
              <span
                className="h-3 w-3 shrink-0 rounded-full border border-white/80 shadow-xs"
                style={{ backgroundColor: route.color_code || '#0A2540' }}
                aria-hidden="true"
              />
              <span className="max-w-[200px] truncate">{shortRouteLabel(route.name)}</span>
              <span
                className={cx(
                  'rounded-full px-1.5 py-0.5 text-[10px] font-bold',
                  route.is_coming_soon
                    ? active
                      ? 'bg-[#FACC15] text-[#0A2540] dark:bg-[#0A2540] dark:text-[#FACC15]'
                      : 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300'
                    : active
                      ? 'bg-emerald-500 text-white'
                      : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300',
                )}
              >
                {route.is_coming_soon ? t('Draft', 'Draft') : t('Live', 'Live')}
              </span>
              <span className="tabular-nums opacity-75">{stopCount}</span>
            </button>
          );
        })}
      </div>

      {/* Inline New Route Card */}
      {newRouteOpen && (
        <Card title={t('Create Route', 'Bagong Ruta')}>
          <form onSubmit={(e) => void handleCreateRoute(e)} className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <input
              aria-label={t('Route name', 'Pangalan ng ruta')}
              placeholder={t('Route name', 'Pangalan ng ruta')}
              value={newRouteName}
              onChange={(e) => setNewRouteName(e.target.value)}
              required
              className={cx(inputClass, 'min-h-10 sm:col-span-2')}
            />
            <input
              aria-label={t('Operating hours', 'Oras ng biyahe')}
              placeholder={t('Hours (e.g. 5 AM – 10 PM)', 'Oras')}
              value={newRouteHours}
              onChange={(e) => setNewRouteHours(e.target.value)}
              className={cx(inputClass, 'min-h-10')}
            />
            <div className="flex items-center gap-2">
              <button
                type="button"
                aria-pressed={!newRouteDraft}
                onClick={() => setNewRouteDraft(false)}
                className={cx(
                  'apple-press min-h-10 flex-1 rounded-xl border text-xs font-bold',
                  !newRouteDraft
                    ? 'border-[#0A2540] bg-[#0A2540] text-white dark:border-[#FACC15] dark:bg-[#FACC15] dark:text-[#0A2540]'
                    : 'border-[#0A2540]/15 bg-white text-[#0A2540] dark:border-[#1E3A5F] dark:bg-[#081529] dark:text-slate-200',
                )}
              >
                {t('Live', 'Live')}
              </button>
              <button
                type="button"
                aria-pressed={newRouteDraft}
                onClick={() => setNewRouteDraft(true)}
                className={cx(
                  'apple-press min-h-10 flex-1 rounded-xl border text-xs font-bold',
                  newRouteDraft
                    ? 'border-[#0A2540] bg-[#0A2540] text-white dark:border-[#FACC15] dark:bg-[#FACC15] dark:text-[#0A2540]'
                    : 'border-[#0A2540]/15 bg-white text-[#0A2540] dark:border-[#1E3A5F] dark:bg-[#081529] dark:text-slate-200',
                )}
              >
                {t('Draft', 'Draft')}
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2 sm:col-span-2">
              {ROUTE_COLOR_PRESETS.map((hex) => (
                <button
                  key={hex}
                  type="button"
                  aria-label={`Color ${hex}`}
                  onClick={() => setNewRouteColor(hex)}
                  className={cx(
                    'h-8 w-8 rounded-full border-2 transition-transform',
                    newRouteColor.toUpperCase() === hex ? 'scale-110 border-[#FACC15] ring-2 ring-[#0A2540]/30' : 'border-white shadow-xs',
                  )}
                  style={{ backgroundColor: hex }}
                />
              ))}
              <input
                type="color"
                aria-label={t('Custom color', 'Kulay')}
                value={newRouteColor}
                onChange={(e) => setNewRouteColor(e.target.value.toUpperCase())}
                className="h-8 w-10 cursor-pointer rounded border border-[#0A2540]/20 bg-transparent"
              />
            </div>

            <input
              aria-label={t('Description', 'Detalye')}
              placeholder={t('Description (optional)', 'Detalye (opsyonal)')}
              value={newRouteDesc}
              onChange={(e) => setNewRouteDesc(e.target.value)}
              className={cx(inputClass, 'min-h-10')}
            />

            <div className="flex items-center gap-2">
              <Button type="submit" variant="primary" size="sm" disabled={busy} className="min-h-10 flex-1">
                <Check className="h-4 w-4" aria-hidden="true" />
                <span>{busy ? t('Saving…', 'Saving…') : t('Create', 'Gawin')}</span>
              </Button>
              <Button variant="ghost" size="sm" onClick={() => setNewRouteOpen(false)} className="min-h-10">
                <X className="h-4 w-4" aria-hidden="true" />
                <span>{t('Cancel', 'Kansela')}</span>
              </Button>
            </div>
          </form>
        </Card>
      )}

      {!selectedRoute ? (
        <Card>
          <EmptyState>{t('No routes yet. Tap New Route to add one.', 'Walang ruta pa. Pindutin ang Bagong Ruta.')}</EmptyState>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-[1fr_380px]">
          {/* Map Column */}
          <div className="min-w-0 space-y-2.5">
            <RouteEditorMapCanvas
              route={selectedRoute}
              stops={routeStops}
              linePoints={linePoints}
              mode={mapMode}
              selectedStopId={selectedStopId}
              pendingNewStop={pendingNewStop}
              pendingRadiusMeters={newStopRadius}
              fitSignal={fitSignal}
              focusStopSignal={focusStopSignal}
              onModeChange={(nextMode) => {
                setMapMode(nextMode);
                if (nextMode === 'draw_line') setInspectorTab('line');
                if (nextMode === 'add_stop') {
                  setInspectorTab('stops');
                  setNewStopFormOpen(true);
                }
              }}
              onSelectStop={(id) => {
                setSelectedStopId(id);
                setNewStopFormOpen(false);
                setInspectorTab('stops');
              }}
              onMapPickNewStop={handleMapPickNewStop}
              onDragStop={(stopId, pt) => {
                setSelectedStopId(stopId);
                setEditStopLat(pt.latitude.toFixed(6));
                setEditStopLng(pt.longitude.toFixed(6));
                setInspectorTab('stops');
              }}
              onAddLinePoint={(pt) => {
                setLinePoints((prev) => [...prev, pt]);
                setLineDirty(true);
                setLineIsDefaultSeed(false);
              }}
              onMoveLinePoint={(index, pt) => {
                setLinePoints((prev) => prev.map((item, i) => (i === index ? pt : item)));
                setLineDirty(true);
                setLineIsDefaultSeed(false);
              }}
              onRemoveLinePoint={(index) => {
                setLinePoints((prev) => prev.filter((_, i) => i !== index));
                setLineDirty(true);
                setLineIsDefaultSeed(false);
              }}
              onFit={() => setFitSignal((n) => n + 1)}
            />

            {showLineActionBar && (
              <div className="apple-glass flex flex-wrap items-center gap-2 rounded-2xl border border-[#0A2540]/12 px-3 py-2 dark:border-[#1E3A5F]">
                <Badge tone={lineDirty ? 'amber' : 'navy'}>
                  {linePoints.length} {t('pts', 'pts')} · {lineLengthKm} km
                </Badge>
                <Button variant="secondary" size="sm" onClick={handleFromStops} className="min-h-9">
                  {t('From Stops', 'Mula Stops')}
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={linePoints.length === 0}
                  onClick={() => {
                    setLinePoints((prev) => prev.slice(0, -1));
                    setLineDirty(true);
                    setLineIsDefaultSeed(false);
                  }}
                  className="min-h-9"
                >
                  <Undo2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{t('Undo', 'Undo')}</span>
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={linePoints.length < 2}
                  onClick={() => {
                    setLinePoints((prev) => [...prev].reverse());
                    setLineDirty(true);
                    setLineIsDefaultSeed(false);
                  }}
                  className="min-h-9"
                >
                  <ArrowLeftRight className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{t('Reverse', 'Baliktad')}</span>
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={linePoints.length === 0}
                  onClick={() => {
                    setLinePoints([]);
                    setLineDirty(true);
                    setLineIsDefaultSeed(false);
                  }}
                  className="min-h-9 text-red-600 dark:text-red-400"
                >
                  {t('Clear', 'Burahin')}
                </Button>
                <Button
                  variant="primary"
                  size="sm"
                  disabled={busy || linePoints.length < 2}
                  onClick={() => void handlePublishLine()}
                  className="ml-auto min-h-9"
                >
                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>
                    {selectedRoute.is_coming_soon
                      ? t('Go Live & Save', 'I-live at Save')
                      : t('Save Line', 'I-save Linya')}
                  </span>
                </Button>
              </div>
            )}
          </div>

          {/* Right Inspector Panel */}
          <div className="apple-glass flex min-w-0 flex-col overflow-hidden rounded-2xl border border-[#0A2540]/12 dark:border-[#1E3A5F]">
            <div className="grid grid-cols-3 gap-1 border-b border-[#0A2540]/10 bg-[#F4F7FC]/70 p-1.5 dark:border-[#1E3A5F] dark:bg-[#081529]">
              {(
                [
                  { id: 'stops', label: `${t('Stops', 'Stops')} (${routeStops.length})` },
                  { id: 'line', label: `${t('Line', 'Linya')} (${linePoints.length})` },
                  { id: 'route', label: t('Route', 'Ruta') },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setInspectorTab(tab.id)}
                  className={cx(
                    'apple-press min-h-10 rounded-xl px-2 text-xs font-bold',
                    inspectorTab === tab.id
                      ? 'bg-[#0A2540] text-white shadow-xs dark:bg-[#FACC15] dark:text-[#0A2540]'
                      : 'text-[#0A2540]/75 hover:bg-[#EBF2FF] dark:text-blue-100/75 dark:hover:bg-[#102647]',
                  )}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="max-h-[580px] flex-1 space-y-3 overflow-y-auto p-3.5">
              {/* TAB 1: STOPS */}
              {inspectorTab === 'stops' && (
                <>
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-bold text-slate-500 dark:text-blue-200/75">
                      {t('Pin order & geofences', 'Numero at geofence')}
                    </p>
                    <Button variant="primary" size="sm" onClick={startAddStopFlow} className="min-h-9">
                      <MapPinPlus className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{t('Add Stop', 'Bagong Stop')}</span>
                    </Button>
                  </div>

                  {newStopFormOpen && (
                    <form
                      onSubmit={(e) => void handleCreateStop(e)}
                      className="space-y-2.5 rounded-xl border border-[#FACC15]/70 bg-[#FEF9C3]/40 p-3 dark:border-[#FACC15]/50 dark:bg-[#102647]/70"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-extrabold text-[#0A2540] dark:text-[#FACC15]">
                          {t('New Stop', 'Bagong Stop')}
                        </span>
                        <button
                          type="button"
                          aria-label={t('Cancel', 'Kansela')}
                          onClick={() => {
                            setNewStopFormOpen(false);
                            setPendingNewStop(null);
                            setMapMode('view');
                          }}
                          className="rounded-lg p-1 text-slate-500 hover:text-[#0A2540] dark:text-slate-300"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </div>

                      <div className="grid grid-cols-[72px_1fr] gap-2">
                        <input
                          type="number"
                          min={1}
                          max={routeStops.length + 1}
                          aria-label={t('Stop number', 'Numero')}
                          value={newStopSeq}
                          onChange={(e) => setNewStopSeq(Number(e.target.value) || 1)}
                          className={cx(inputClass, 'min-h-10 text-center font-bold tabular-nums')}
                        />
                        <input
                          aria-label={t('Stop name', 'Pangalan ng stop')}
                          placeholder={t('Stop name', 'Pangalan ng stop')}
                          value={newStopName}
                          onChange={(e) => setNewStopName(e.target.value)}
                          required
                          className={cx(inputClass, 'min-h-10')}
                        />
                      </div>

                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-[11px] font-semibold text-slate-600 dark:text-blue-200/80">
                          <span>{t('Geofence', 'Geofence')}</span>
                          <span className="tabular-nums font-bold">{newStopRadius} m</span>
                        </div>
                        <div className="flex gap-1.5">
                          {GEOFENCE_PRESETS.map((m) => (
                            <button
                              key={m}
                              type="button"
                              onClick={() => setNewStopRadius(m)}
                              className={cx(
                                'apple-press min-h-8 flex-1 rounded-lg border text-[11px] font-bold tabular-nums',
                                newStopRadius === m
                                  ? 'border-[#0A2540] bg-[#0A2540] text-white dark:border-[#FACC15] dark:bg-[#FACC15] dark:text-[#0A2540]'
                                  : 'border-[#0A2540]/15 bg-white text-[#0A2540] dark:border-[#1E3A5F] dark:bg-[#081529] dark:text-slate-200',
                              )}
                            >
                              {m}m
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <input
                          aria-label="Latitude"
                          value={newStopLat}
                          onChange={(e) => setNewStopLat(e.target.value)}
                          className={cx(inputClass, 'min-h-9 font-mono text-xs tabular-nums')}
                        />
                        <input
                          aria-label="Longitude"
                          value={newStopLng}
                          onChange={(e) => setNewStopLng(e.target.value)}
                          className={cx(inputClass, 'min-h-9 font-mono text-xs tabular-nums')}
                        />
                      </div>

                      <select
                        aria-label={t('Boarding type', 'Sakayan/Babaan')}
                        value={newStopUse}
                        onChange={(e) => setNewStopUse(e.target.value as 'none' | 'board' | 'alight' | 'both')}
                        className={cx(inputClass, 'min-h-9 text-xs font-semibold')}
                      >
                        <option value="none">{t('Unset', 'Hindi nakatakda')}</option>
                        <option value="both">{t('Board & Alight', 'Sakay at Baba')}</option>
                        <option value="board">{t('Board Only', 'Sakayan Lang')}</option>
                        <option value="alight">{t('Alight Only', 'Babaan Lang')}</option>
                      </select>

                      <button
                        type="button"
                        onClick={() => setNewStopDetailsOpen((v) => !v)}
                        className="flex w-full items-center justify-between text-[11px] font-bold text-slate-600 dark:text-blue-200/80"
                      >
                        <span>{t('Details & Source', 'Detalye at Source')}</span>
                        {newStopDetailsOpen ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                      </button>

                      {newStopDetailsOpen && (
                        <div className="space-y-2">
                          <input
                            aria-label={t('Landmark', 'Landmark')}
                            placeholder={t('Landmark note', 'Landmark')}
                            value={newStopLandmark}
                            onChange={(e) => setNewStopLandmark(e.target.value)}
                            className={cx(inputClass, 'min-h-9 text-xs')}
                          />
                          <input
                            aria-label={t('Source URL', 'Source URL')}
                            placeholder="https://..."
                            value={newStopSourceUrl}
                            onChange={(e) => setNewStopSourceUrl(e.target.value)}
                            className={cx(inputClass, 'min-h-9 font-mono text-xs')}
                          />
                        </div>
                      )}

                      <Button type="submit" variant="primary" size="sm" disabled={busy} className="min-h-10 w-full">
                        <Check className="h-4 w-4" aria-hidden="true" />
                        <span>{busy ? t('Saving…', 'Saving…') : t('Save Stop', 'I-save Stop')}</span>
                      </Button>
                    </form>
                  )}

                  {routeStops.length === 0 ? (
                    <EmptyState>
                      {t('No stops yet. Tap Add Stop, then click the map.', 'Walang stops pa. Pindutin ang Bagong Stop.')}
                    </EmptyState>
                  ) : (
                    <div className="space-y-2">
                      {routeStops.map((stop, idx) => {
                        const displayNum = normalizeDisplayStopNumber(stop, idx, routeStops);
                        const isSelected = stop.id === selectedStopId;
                        return (
                          <div
                            key={stop.id}
                            className={cx(
                              'rounded-xl border transition-colors',
                              isSelected
                                ? 'border-[#FACC15] bg-[#FEF9C3]/35 dark:border-[#FACC15]/70 dark:bg-[#102647]/80'
                                : 'border-[#0A2540]/10 bg-white/80 dark:border-[#1E3A5F] dark:bg-[#081529]/70',
                            )}
                          >
                            <div className="flex items-center gap-2 p-2.5">
                              <button
                                type="button"
                                onClick={() => {
                                  if (!isSelected) {
                                    setSelectedStopId(stop.id);
                                    setFocusStopSignal((n) => n + 1);
                                  } else {
                                    setSelectedStopId(null);
                                  }
                                  setNewStopFormOpen(false);
                                }}
                                className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                              >
                                <span
                                  className={cx(
                                    'flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-black tabular-nums',
                                    isSelected
                                      ? 'bg-[#FACC15] text-[#0A2540]'
                                      : 'bg-[#0A2540] text-white dark:bg-[#103466] dark:text-[#FACC15]',
                                  )}
                                >
                                  {displayNum}
                                </span>
                                <span className="min-w-0 flex-1">
                                  <span className="block truncate text-xs font-bold text-[#0A2540] dark:text-slate-100">
                                    {stop.name}
                                  </span>
                                  <span className="block text-[11px] font-medium tabular-nums text-slate-500 dark:text-blue-200/70">
                                    {stop.geofence_radius_meters || 45} m
                                  </span>
                                </span>
                              </button>
                              <div className="flex shrink-0 items-center gap-0.5">
                                <button
                                  type="button"
                                  disabled={busy || idx === 0}
                                  aria-label={t(`Move stop ${displayNum} up`, `Itaas ang stop ${displayNum}`)}
                                  onClick={() => void handleMoveStop(stop, -1)}
                                  className="apple-press inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#0A2540]/12 bg-white text-[#0A2540] disabled:opacity-35 dark:border-[#1E3A5F] dark:bg-[#0C1D36] dark:text-slate-100"
                                >
                                  <ArrowUp className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  disabled={busy || idx === routeStops.length - 1}
                                  aria-label={t(`Move stop ${displayNum} down`, `Ibaba ang stop ${displayNum}`)}
                                  onClick={() => void handleMoveStop(stop, 1)}
                                  className="apple-press inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#0A2540]/12 bg-white text-[#0A2540] disabled:opacity-35 dark:border-[#1E3A5F] dark:bg-[#0C1D36] dark:text-slate-100"
                                >
                                  <ArrowDown className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </div>

                            {isSelected && (
                              <form
                                onSubmit={(e) => void handleSaveStop(e)}
                                className="space-y-2.5 border-t border-[#0A2540]/10 p-3 dark:border-[#1E3A5F]"
                              >
                                <div className="grid grid-cols-[72px_1fr] gap-2">
                                  <select
                                    aria-label={t('Stop number', 'Numero')}
                                    value={editStopSeq}
                                    onChange={(e) => setEditStopSeq(Number(e.target.value))}
                                    className={cx(inputClass, 'min-h-9 text-center text-xs font-bold tabular-nums')}
                                  >
                                    {routeStops.map((_, posIdx) => (
                                      <option key={posIdx + 1} value={posIdx + 1}>
                                        #{posIdx + 1}
                                      </option>
                                    ))}
                                  </select>
                                  <input
                                    aria-label={t('Stop name', 'Pangalan')}
                                    value={editStopName}
                                    onChange={(e) => setEditStopName(e.target.value)}
                                    required
                                    className={cx(inputClass, 'min-h-9 text-xs font-semibold')}
                                  />
                                </div>

                                <div className="space-y-1">
                                  <div className="flex items-center justify-between text-[11px] font-semibold text-slate-600 dark:text-blue-200/80">
                                    <span>{t('Geofence (5–500 m)', 'Geofence (5–500 m)')}</span>
                                    <span className="font-bold tabular-nums">{editStopRadius} m</span>
                                  </div>
                                  <div className="flex gap-1.5">
                                    {GEOFENCE_PRESETS.map((m) => (
                                      <button
                                        key={m}
                                        type="button"
                                        onClick={() => setEditStopRadius(m)}
                                        className={cx(
                                          'apple-press min-h-8 flex-1 rounded-lg border text-[11px] font-bold tabular-nums',
                                          editStopRadius === m
                                            ? 'border-[#0A2540] bg-[#0A2540] text-white dark:border-[#FACC15] dark:bg-[#FACC15] dark:text-[#0A2540]'
                                            : 'border-[#0A2540]/15 bg-white text-[#0A2540] dark:border-[#1E3A5F] dark:bg-[#081529] dark:text-slate-200',
                                        )}
                                      >
                                        {m}m
                                      </button>
                                    ))}
                                  </div>
                                </div>

                                <div className="grid grid-cols-2 gap-2">
                                  <input
                                    aria-label="Latitude"
                                    value={editStopLat}
                                    onChange={(e) => setEditStopLat(e.target.value)}
                                    className={cx(inputClass, 'min-h-9 font-mono text-xs tabular-nums')}
                                  />
                                  <input
                                    aria-label="Longitude"
                                    value={editStopLng}
                                    onChange={(e) => setEditStopLng(e.target.value)}
                                    className={cx(inputClass, 'min-h-9 font-mono text-xs tabular-nums')}
                                  />
                                </div>

                                <select
                                  aria-label={t('Boarding type', 'Sakayan/Babaan')}
                                  value={editStopUse}
                                  onChange={(e) =>
                                    setEditStopUse(e.target.value as 'none' | 'board' | 'alight' | 'both')
                                  }
                                  className={cx(inputClass, 'min-h-9 text-xs font-semibold')}
                                >
                                  <option value="none">{t('Unset', 'Hindi nakatakda')}</option>
                                  <option value="both">{t('Board & Alight', 'Sakay at Baba')}</option>
                                  <option value="board">{t('Board Only', 'Sakayan Lang')}</option>
                                  <option value="alight">{t('Alight Only', 'Babaan Lang')}</option>
                                </select>

                                <button
                                  type="button"
                                  onClick={() => setEditStopDetailsOpen((v) => !v)}
                                  className="flex w-full items-center justify-between text-[11px] font-bold text-slate-600 dark:text-blue-200/80"
                                >
                                  <span>{t('Details & Source', 'Detalye at Source')}</span>
                                  {editStopDetailsOpen ? (
                                    <ChevronUp className="h-3.5 w-3.5" />
                                  ) : (
                                    <ChevronDown className="h-3.5 w-3.5" />
                                  )}
                                </button>

                                {editStopDetailsOpen && (
                                  <div className="space-y-2">
                                    <input
                                      aria-label={t('Landmark', 'Landmark')}
                                      placeholder={t('Landmark note', 'Landmark')}
                                      value={editStopLandmark}
                                      onChange={(e) => setEditStopLandmark(e.target.value)}
                                      className={cx(inputClass, 'min-h-9 text-xs')}
                                    />
                                    <input
                                      aria-label={t('Source URL', 'Source URL')}
                                      placeholder="https://..."
                                      value={editStopSourceUrl}
                                      onChange={(e) => setEditStopSourceUrl(e.target.value)}
                                      className={cx(inputClass, 'min-h-9 font-mono text-xs')}
                                    />
                                  </div>
                                )}

                                <div className="flex items-center gap-2">
                                  <Button type="submit" variant="primary" size="sm" disabled={busy} className="min-h-9 flex-1">
                                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                                    <span>{t('Save', 'I-save')}</span>
                                  </Button>
                                  {confirmDeleteStopId === stop.id ? (
                                    <Button
                                      variant="danger"
                                      size="sm"
                                      disabled={busy}
                                      onClick={() => void handleDeleteStop(stop.id)}
                                      className="min-h-9"
                                    >
                                      <span>{t('Confirm', 'Kumpirma')}</span>
                                    </Button>
                                  ) : (
                                    <Button
                                      variant="ghost"
                                      size="sm"
                                      onClick={() => setConfirmDeleteStopId(stop.id)}
                                      className="min-h-9 text-red-600 dark:text-red-400"
                                    >
                                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                                      <span>{t('Delete', 'Alisin')}</span>
                                    </Button>
                                  )}
                                </div>
                              </form>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </>
              )}

              {/* TAB 2: LINE */}
              {inspectorTab === 'line' && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2 rounded-xl border border-[#0A2540]/10 bg-[#F4F7FC] p-3 dark:border-[#1E3A5F] dark:bg-[#081529]">
                    <div>
                      <p className="text-[11px] font-semibold text-slate-500 dark:text-blue-200/75">
                        {t('Route Line', 'Linya ng Ruta')}
                      </p>
                      <p className="apple-display text-lg font-black tabular-nums text-[#0A2540] dark:text-slate-50">
                        {linePoints.length} {t('pts', 'pts')} · {lineLengthKm} km
                      </p>
                    </div>
                    <Badge tone={lineDirty ? 'amber' : lineIsDefaultSeed ? 'blue' : linePoints.length >= 2 ? 'green' : 'neutral'}>
                      {lineDirty
                        ? t('Unsaved', 'Unsaved')
                        : lineIsDefaultSeed
                          ? t('Default', 'Default')
                          : linePoints.length >= 2
                            ? t('Saved', 'Saved')
                            : t('Empty', 'Walang linya')}
                    </Badge>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <Button
                      variant={mapMode === 'draw_line' ? 'primary' : 'secondary'}
                      size="sm"
                      onClick={() => setMapMode(mapMode === 'draw_line' ? 'view' : 'draw_line')}
                      className="min-h-10"
                    >
                      <Spline className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{mapMode === 'draw_line' ? t('Stop Drawing', 'Tapos') : t('Draw on Map', 'Guhit sa Mapa')}</span>
                    </Button>
                    <Button variant="secondary" size="sm" onClick={handleFromStops} className="min-h-10">
                      <span>{t('From Stops', 'Mula Stops')}</span>
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={linePoints.length === 0}
                      onClick={() => {
                        setLinePoints((prev) => prev.slice(0, -1));
                        setLineDirty(true);
                        setLineIsDefaultSeed(false);
                      }}
                      className="min-h-10"
                    >
                      <Undo2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{t('Undo', 'Undo')}</span>
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={linePoints.length < 2}
                      onClick={() => {
                        setLinePoints((prev) => [...prev].reverse());
                        setLineDirty(true);
                        setLineIsDefaultSeed(false);
                      }}
                      className="min-h-10"
                    >
                      <ArrowLeftRight className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{t('Reverse', 'Baliktad')}</span>
                    </Button>
                  </div>

                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={linePoints.length === 0}
                    onClick={() => {
                      setLinePoints([]);
                      setLineDirty(true);
                      setLineIsDefaultSeed(false);
                    }}
                    className="min-h-9 w-full text-red-600 dark:text-red-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{t('Clear Line', 'Burahin Linya')}</span>
                  </Button>

                  <div className="rounded-xl border border-[#0A2540]/10 p-2.5 dark:border-[#1E3A5F]">
                    <button
                      type="button"
                      onClick={() => setImportOpen((v) => !v)}
                      className="flex w-full items-center justify-between text-xs font-bold text-[#0A2540] dark:text-slate-100"
                    >
                      <span className="inline-flex items-center gap-1.5">
                        <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                        {t('Import GeoJSON / Coords', 'Import Coordinates')}
                      </span>
                      {importOpen ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                    </button>
                    {importOpen && (
                      <div className="mt-2.5 space-y-2">
                        <textarea
                          rows={4}
                          aria-label={t('Paste coordinates or GeoJSON', 'I-paste ang coordinates o GeoJSON')}
                          placeholder={'14.555717, 121.035331\n14.562866, 121.022287'}
                          value={importText}
                          onChange={(e) => setImportText(e.target.value)}
                          className={cx(inputClass, 'font-mono text-xs')}
                        />
                        <Button variant="secondary" size="sm" onClick={handleApplyImport} className="min-h-9 w-full">
                          {t('Apply', 'Ilapat')}
                        </Button>
                      </div>
                    )}
                  </div>

                  <div className="rounded-xl border border-[#0A2540]/10 p-2.5 dark:border-[#1E3A5F]">
                    <button
                      type="button"
                      onClick={() => setLineSourceOpen((v) => !v)}
                      className="flex w-full items-center justify-between text-xs font-bold text-slate-600 dark:text-blue-200/80"
                    >
                      <span>{t('Source URL', 'Source URL')}</span>
                      {lineSourceOpen ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                    </button>
                    {lineSourceOpen && (
                      <input
                        aria-label={t('Geometry source URL', 'Geometry source URL')}
                        value={lineSourceUrl}
                        onChange={(e) => setLineSourceUrl(e.target.value)}
                        placeholder="https://..."
                        className={cx(inputClass, 'mt-2 min-h-9 font-mono text-xs')}
                      />
                    )}
                  </div>

                  <Button
                    variant="primary"
                    size="sm"
                    disabled={busy || linePoints.length < 2}
                    onClick={() => void handlePublishLine()}
                    className="min-h-11 w-full"
                  >
                    <Check className="h-4 w-4" aria-hidden="true" />
                    <span>
                      {busy
                        ? t('Publishing…', 'Publishing…')
                        : selectedRoute.is_coming_soon
                          ? t('Go Live & Save', 'I-live at Save')
                          : t('Save Line', 'I-save Linya')}
                    </span>
                  </Button>
                </div>
              )}

              {/* TAB 3: ROUTE SETTINGS */}
              {inspectorTab === 'route' && (
                <form onSubmit={(e) => void handleSaveRoute(e)} className="space-y-3">
                  <div className="space-y-1">
                    <label className="text-[11px] font-bold text-slate-600 dark:text-blue-200/80">
                      {t('Name', 'Pangalan')}
                    </label>
                    <input
                      value={routeName}
                      onChange={(e) => setRouteName(e.target.value)}
                      required
                      className={cx(inputClass, 'min-h-10')}
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="text-[11px] font-bold text-slate-600 dark:text-blue-200/80">
                      {t('Operating Hours', 'Oras ng Biyahe')}
                    </label>
                    <input
                      value={routeHours}
                      onChange={(e) => setRouteHours(e.target.value)}
                      className={cx(inputClass, 'min-h-10')}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-[11px] font-bold text-slate-600 dark:text-blue-200/80">
                      {t('Color', 'Kulay')}
                    </label>
                    <div className="flex flex-wrap items-center gap-2">
                      {ROUTE_COLOR_PRESETS.map((hex) => (
                        <button
                          key={hex}
                          type="button"
                          aria-label={`Color ${hex}`}
                          onClick={() => setRouteColor(hex)}
                          className={cx(
                            'h-8 w-8 rounded-full border-2 transition-transform',
                            routeColor.toUpperCase() === hex
                              ? 'scale-110 border-[#FACC15] ring-2 ring-[#0A2540]/30'
                              : 'border-white shadow-xs',
                          )}
                          style={{ backgroundColor: hex }}
                        />
                      ))}
                      <input
                        type="color"
                        aria-label={t('Custom color', 'Kulay')}
                        value={routeColor}
                        onChange={(e) => setRouteColor(e.target.value.toUpperCase())}
                        className="h-8 w-10 cursor-pointer rounded border border-[#0A2540]/20 bg-transparent"
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-[11px] font-bold text-slate-600 dark:text-blue-200/80">
                      {t('Status', 'Estado')}
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        aria-pressed={!routeDraft}
                        onClick={() => setRouteDraft(false)}
                        className={cx(
                          'apple-press min-h-10 rounded-xl border text-xs font-bold',
                          !routeDraft
                            ? 'border-[#0A2540] bg-[#0A2540] text-white dark:border-[#FACC15] dark:bg-[#FACC15] dark:text-[#0A2540]'
                            : 'border-[#0A2540]/15 bg-white text-[#0A2540] dark:border-[#1E3A5F] dark:bg-[#081529] dark:text-slate-200',
                        )}
                      >
                        {t('Live', 'Live')}
                      </button>
                      <button
                        type="button"
                        aria-pressed={routeDraft}
                        onClick={() => setRouteDraft(true)}
                        className={cx(
                          'apple-press min-h-10 rounded-xl border text-xs font-bold',
                          routeDraft
                            ? 'border-[#0A2540] bg-[#0A2540] text-white dark:border-[#FACC15] dark:bg-[#FACC15] dark:text-[#0A2540]'
                            : 'border-[#0A2540]/15 bg-white text-[#0A2540] dark:border-[#1E3A5F] dark:bg-[#081529] dark:text-slate-200',
                        )}
                      >
                        {t('Draft', 'Draft')}
                      </button>
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label className="text-[11px] font-bold text-slate-600 dark:text-blue-200/80">
                      {t('Description', 'Detalye')}
                    </label>
                    <textarea
                      rows={2}
                      value={routeDesc}
                      onChange={(e) => setRouteDesc(e.target.value)}
                      className={cx(inputClass, 'text-xs')}
                    />
                  </div>

                  <Button type="submit" variant="primary" size="sm" disabled={busy} className="min-h-10 w-full">
                    <Check className="h-4 w-4" aria-hidden="true" />
                    <span>{busy ? t('Saving…', 'Saving…') : t('Save Route', 'I-save Ruta')}</span>
                  </Button>

                  <div className="border-t border-[#0A2540]/10 pt-3 dark:border-[#1E3A5F]">
                    {confirmArchiveRoute ? (
                      <div className="flex items-center gap-2">
                        <Button
                          variant="danger"
                          size="sm"
                          disabled={busy}
                          onClick={() => void handleArchiveRoute()}
                          className="min-h-10 flex-1"
                        >
                          <span>{t('Confirm Archive', 'Kumpirma Archive')}</span>
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setConfirmArchiveRoute(false)}
                          className="min-h-10"
                        >
                          {t('Cancel', 'Kansela')}
                        </Button>
                      </div>
                    ) : (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setConfirmArchiveRoute(true)}
                        className="min-h-10 w-full text-red-600 dark:text-red-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{t('Archive Route', 'I-archive Ruta')}</span>
                      </Button>
                    )}
                  </div>
                </form>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
