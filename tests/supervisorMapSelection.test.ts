import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { setImmediate } from 'node:timers/promises';
import ts from 'typescript';
import type { TelemetryRow } from '../src/utils/operationsSummary.ts';

// Drive the real source refresh and map props, replacing only hooks/UI and I/O.
const states: any[] = [];
let index = 0, effects: Array<() => any> = [];
const react = {
  createElement: (type: any, props: any, ...children: any[]) => ({ type, props: { ...props, children } }),
  useState(initial: any) { const slot = index++; if (!(slot in states)) states[slot] = initial; return [states[slot], (value: any) => { states[slot] = typeof value === 'function' ? value(states[slot]) : value; }]; },
  useRef(initial: any) { const slot = index++; return states[slot] ??= { current: initial }; },
  useCallback: (fn: any) => fn, useMemo: (fn: any) => fn(), useEffect: (fn: any) => effects.push(fn),
};
const route = { params: { trackUnitKey: 'TEST', trackRequestId: 1 } };
const unit = { id: 'v', driver_id: 'driver', body_number: 'Unit', plate_number: 'TEST', route_id: 'route', is_active: true, created_at: new Date().toISOString() };
let roster = [unit];
let nextRosterRead: Promise<typeof roster> | undefined;
const measured = { vehicle_id: 'v', latitude: 14.6, longitude: 121, accuracy: 5, speed: 0, heading: null, timestamp: new Date().toISOString(), captured_at: new Date().toISOString() };
let positions: any[] = [measured];
let receivePosition: ((payload: { new: TelemetryRow }) => void) | undefined;
let reads = 0;
const channel = {
  on(type: string, filter: { event: string; schema: string; table: string }, callback: typeof receivePosition) {
    if (type === 'postgres_changes' && filter.event === 'INSERT' && filter.schema === 'public' && filter.table === 'vehicle_positions') receivePosition = callback;
    return this;
  },
  subscribe() { return this; },
};
const database = { channel: () => channel, removeChannel() {}, from(table: string) {
  reads++;
  let isRoster = false;
  const query: any = { select: () => query, eq: () => query, order: () => query, gte: () => query, lt: () => query, range: () => query, in: () => query,
    limit: (count: number) => { isRoster = table === 'vehicles' && count === 1000; return query; },
    then: (resolve: any) => {
      if (isRoster && nextRosterRead) {
        const pending = nextRosterRead;
        nextRosterRead = undefined;
        return pending.then(data => resolve({ data, error: null }));
      }
      return resolve({ data: table === 'vehicles' ? roster : table === 'vehicle_positions' ? positions : [], error: null });
    } };
  return query;
} };
Object.assign(globalThis, { __monitorReact: react, __monitorDb: database, __monitorRoute: route });
const fixtures: Record<string, string> = {
  react: 'const r=globalThis.__monitorReact; export default r; export const {useState,useEffect,useMemo,useRef,useCallback}=r;',
  'react-native': 'export const View="View",Text="Text",TextInput="Input",TouchableOpacity="Button",ScrollView="Scroll",RefreshControl="Refresh",Alert={alert(){}}; export const StyleSheet={create:s=>s};',
  '@expo/vector-icons': 'export const Ionicons="Icon";',
  '@react-navigation/native': 'export const useRoute=()=>globalThis.__monitorRoute;',
  '/lib/supabase': 'export const supabase=globalThis.__monitorDb;',
  '/services/offlineTransitService': 'export const offlineTransit={getTransitData:async()=>({routes:[],terminals:[],status:"ready"})};',
  '/components/LeafletMap': 'export default "Map";',
  '/components/SupervisorRouteManager': 'export default "RouteManager";',
  '/components/FleetIncidentInbox': 'export default "IncidentInbox";',
  '/components/SupervisorNoticesPanel': 'export default "SupervisorNoticesPanel";',
  '/utils/supervisorAlerts': 'export const buildSupervisorAlerts=()=>({total:0,signalLossCount:0,speedingCount:0,unacknowledgedIncidentCount:0,alerts:[]});',
  '/components/AppUI': 'export const BottomSheetModal="Sheet",ScreenSkeleton="Skeleton",triggerHaptic=()=>{};',
  '/passenger/DirectoryScreen': 'export default "Directory";',
};
const hooks = registerHooks({
  resolve(specifier, context, next) {
    const key = Object.keys(fixtures).find(key => specifier === key || specifier.endsWith(key));
    if (key) return { url: 'data:text/javascript,' + encodeURIComponent(fixtures[key]), shortCircuit: true };
    if (specifier.startsWith('.') && !/\.[cm]?[jt]sx?$/.test(specifier)) return next(`${specifier}.ts`, context);
    return next(specifier, context);
  },
  load(url, context, next) {
    if (url.endsWith('/SupervisorDashboardScreen.tsx')) return { format: 'module', source: ts.transpileModule(readFileSync(new URL(url), 'utf8'), { compilerOptions: { jsx: ts.JsxEmit.React, module: ts.ModuleKind.ESNext } }).outputText, shortCircuit: true };
    return next(url, context);
  },
});
const { default: SupervisorDashboardScreen } = await import('../src/screens/admin/SupervisorDashboardScreen.tsx');
hooks.deregister();
const render = () => { index = 0; effects = []; return SupervisorDashboardScreen(); };
const find = (node: any, type: string, label?: string): any => node?.type === type && (!label || node.props.accessibilityLabel === label)
  ? node : (node?.props?.children || []).flat(Infinity).map((child: any) => find(child, type, label)).find(Boolean);
const identity = (props: any) => props.vehicleSelectionKey === undefined ? props.selectedVehicle?.id ?? null : props.vehicleSelectionKey;
const textOf = (node: any): string => typeof node === 'string' || typeof node === 'number' ? String(node) : (node?.props?.children || []).flat(Infinity).map(textOf).join('');
const liveKpi = (node: any): any => {
  const children = node?.props?.children || [];
  return textOf(children[0]) === 'Live units' ? children[1].props.children[0] : children.flat(Infinity).map(liveKpi).find(value => value !== undefined);
};

test('supervisor retains explicit unit identity through source telemetry dropout and recovery', async (t) => {
  const now = Date.now();
  t.mock.timers.enable({ apis: ['Date', 'setInterval'], now });
  const stamp = new Date(now).toISOString();
  positions = [{ ...measured, timestamp: stamp, captured_at: stamp }];
  render(); const cleanup = effects.map(effect => effect());
  try {
    await setImmediate();
    let tree = render();
    const initial = find(tree, 'Map').props;
    assert.equal(initial.selectedVehicle.id, 'v');
    assert.notEqual(identity(initial), null);
    positions = [];
    t.mock.timers.tick(31_000);
    await find(tree, 'Scroll').props.refreshControl.props.onRefresh();
    tree = render();
    const missing = find(tree, 'Map').props;
    assert.equal(missing.selectedVehicle, null);
    assert.equal(missing.vehicles.length, 0);
    assert.equal(identity(missing), identity(initial), 'source dropout is not deselection');
    assert.equal(missing.vehicleFocusRequestId, initial.vehicleFocusRequestId);
    const recovery = new Date().toISOString();
    positions = [{ ...measured, latitude: 14.61, timestamp: recovery, captured_at: recovery }];
    await find(tree, 'Scroll').props.refreshControl.props.onRefresh();
    tree = render();
    const recovered = find(tree, 'Map').props;
    assert.equal(recovered.selectedVehicle.latitude, 14.61);
    assert.equal(identity(recovered), identity(initial));
    assert.equal(recovered.vehicleFocusRequestId, initial.vehicleFocusRequestId);
  } finally { cleanup.forEach(fn => { if (typeof fn === 'function') fn(); }); t.mock.timers.reset(); }
});

test('actual supervisor Live units KPI excludes weak and unknown accuracy', async () => {
  states.length = 0;
  positions = [{ ...measured, timestamp: new Date().toISOString(), captured_at: new Date().toISOString(), accuracy: null }];
  render(); const cleanup = effects.map(effect => effect());
  try {
    await setImmediate();
    let tree = render();
    assert.equal(find(tree, 'Map').props.vehicles.length, 1, 'weak evidence may still have a map marker');
    assert.equal(liveKpi(tree), 0);
    positions[0].accuracy = 60;
    await find(tree, 'Scroll').props.refreshControl.props.onRefresh();
    assert.equal(liveKpi(render()), 0);
    positions[0].accuracy = 5;
    await find(render(), 'Scroll').props.refreshControl.props.onRefresh();
    assert.equal(liveKpi(render()), 1);
  } finally { cleanup.forEach(fn => { if (typeof fn === 'function') fn(); }); }
});

test('Fleet opens Route 1 review in one tap and returns to the monitor', async () => {
  states.length = 0;
  render(); const cleanup = effects.map(effect => effect());
  try {
    await setImmediate();
    find(render(),'Button','Review Route 1 map and stops').props.onPress();
    const manager = find(render(),'RouteManager');
    assert.equal(manager.props.initialPage,'route1');
    manager.props.onBack();
    find(render(),'Button','Add route').props.onPress();
    const add = find(render(),'RouteManager');
    assert.equal(add.props.initialPage,'add');
    add.props.onBack();
    assert.ok(find(render(),'Map'));
  } finally { cleanup.forEach(fn => { if (typeof fn === 'function') fn(); }); }
});

test('Fleet monitor puts the incident inbox on the supervisor landing screen', async () => {
  states.length = 0;
  render(); const cleanup = effects.map(effect => effect());
  try {
    await setImmediate();
    assert.ok(find(render(), 'IncidentInbox'));
  } finally { cleanup.forEach(fn => { if (typeof fn === 'function') fn(); }); }
});

test('actual supervisor Live units KPI expires by wall clock without a completed refresh', async (t) => {
  const now = Date.now();
  t.mock.timers.enable({ apis: ['Date', 'setInterval'], now });
  states.length = 0;
  positions = [{ ...measured, timestamp: new Date(now).toISOString(), captured_at: new Date(now).toISOString() }];
  render(); const cleanup = effects.map(effect => effect());
  try {
    await setImmediate();
    assert.equal(liveKpi(render()), 1);
    // Interval refresh promises cannot finish until this synchronous clock assertion yields.
    t.mock.timers.tick(31000);
    const tree = render();
    assert.equal(find(tree, 'Map').props.vehicles.length, 0, 'stale vehicle marker is removed without waiting for refresh');
    assert.equal(liveKpi(tree), 0);
    await setImmediate();
  } finally { cleanup.forEach(fn => { if (typeof fn === 'function') fn(); }); t.mock.timers.reset(); }
});

test('supervisor renders measured Realtime speeds without querying the dashboard again', async (t) => {
  const now = Date.now();
  t.mock.timers.enable({ apis: ['Date', 'setInterval'], now });
  states.length = 0;
  receivePosition = undefined;
  const stamp = new Date(now).toISOString();
  positions = [{ ...measured, timestamp: stamp, captured_at: stamp }];
  render(); const cleanup = effects.map(effect => effect());
  try {
    await setImmediate();
    assert.ok(receivePosition, 'Fleet listens for inserted vehicle positions');
    const readsBefore = reads;
    const nextStamp = new Date(now + 1000).toISOString();
    receivePosition({ new: { ...measured, latitude: 14.61, timestamp: nextStamp, captured_at: nextStamp, speed: 24.5 } });
    let tree = render();
    assert.equal(find(tree, 'Map').props.selectedVehicle.latitude, 14.61);
    assert.equal(find(tree, 'Map').props.selectedVehicle.isSpeeding, true);
    assert.match(textOf(tree), /24\.5 km\/h · above operator cap/);
    assert.equal(reads, readsBefore);

    await find(tree, 'Scroll').props.refreshControl.props.onRefresh();
    assert.equal(find(render(), 'Map').props.selectedVehicle.speed, 24.5, 'the older polled position cannot overwrite the streamed fix');

    const stoppedStamp = new Date(now + 2000).toISOString();
    receivePosition({ new: { ...measured, timestamp: stoppedStamp, captured_at: stoppedStamp, speed: 0 } });
    tree = render();
    assert.equal(find(tree, 'Map').props.selectedVehicle.isSpeeding, false);
    assert.match(textOf(tree), /0 km\/h · GPS live/);
  } finally { cleanup.forEach(fn => { if (typeof fn === 'function') fn(); }); t.mock.timers.reset(); }
});

test('a delayed roster read cannot put an ended shift back on the supervisor map', async () => {
  states.length = 0;
  const stamp = new Date().toISOString();
  positions = [{ ...measured, timestamp: stamp, captured_at: stamp }];
  render(); const cleanup = effects.map(effect => effect());
  try {
    await setImmediate();
    const refresh = find(render(), 'Scroll').props.refreshControl.props.onRefresh;
    assert.equal(find(render(), 'Map').props.vehicles.length, 1);
    let release!: (data: typeof roster) => void;
    nextRosterRead = new Promise(resolve => { release = resolve; });
    const outdated = refresh();
    await setImmediate();
    roster = [{ ...unit, is_active: false }];
    await refresh();
    assert.equal(find(render(), 'Map').props.vehicles.length, 0);
    release([unit]);
    await outdated;
    assert.equal(find(render(), 'Map').props.vehicles.length, 0);
  } finally {
    roster = [unit];
    nextRosterRead = undefined;
    cleanup.forEach(fn => { if (typeof fn === 'function') fn(); });
  }
});
