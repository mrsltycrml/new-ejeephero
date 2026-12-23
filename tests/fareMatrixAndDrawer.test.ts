import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import {
  FARE_MATRIX_2026_09_28,
  FARE_MATRIX_EFFECTIVE_FROM,
  FARE_MATRIX_OLD_BY_KM,
  FARE_MATRIX_SOURCE_URL,
  FARE_MATRIX_VERIFIED_AT,
} from '../src/constants/fareMatrixReference.ts';
import { quotePassengerFare, validFareMatrix } from '../supabase/functions/_shared/passengerFare.ts';

function loadSheetHelpers() {
  const code = ts.transpileModule(
    readFileSync(new URL('../src/components/TransitBottomSheet.tsx', import.meta.url), 'utf8'),
    { compilerOptions: { jsx: ts.JsxEmit.React, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } },
  ).outputText;
  const exports: any = {};
  const stubs: Record<string, any> = {
    react: { default: {}, useEffect() {}, useMemo: (f: any) => f(), useRef: (v: any) => ({ current: v }) },
    'react-native': {
      Animated: { Value: class {}, View: 'View', spring: () => ({ start() {} }) },
      PanResponder: { create: () => ({ panHandlers: {} }) },
      Platform: { OS: 'web' },
      ScrollView: 'ScrollView',
      StyleSheet: { create: (s: any) => s, hairlineWidth: 1 },
      TouchableOpacity: 'Button',
      View: 'View',
    },
    '@expo/vector-icons': { Ionicons: 'Icon' },
    theme: { Colors: {}, glassBackdrop: () => ({}) },
    ThemeContext: { useAppTheme: () => ({ isDark: false, colors: {} }) },
    AppUI: { triggerHaptic() {} },
  };
  new Function('require', 'exports', code)((key: string) => stubs[key] || stubs[key.split('/').pop()!] || {}, exports);
  return exports;
}

test('photographed Sept 28, 2026 fare matrix covers 1-50 km and passes validFareMatrix', () => {
  assert.equal(FARE_MATRIX_2026_09_28.length, 50);
  const route = { id: '550e8400-e29b-41d4-a716-446655440000' };
  const matrix = {
    route_id: route.id,
    currency: 'PHP',
    source_url: FARE_MATRIX_SOURCE_URL,
    verified_at: FARE_MATRIX_VERIFIED_AT,
    effective_from: FARE_MATRIX_EFFECTIVE_FROM,
    effective_to: null,
    brackets: FARE_MATRIX_2026_09_28.map(r => ({ up_to_km: r.km, regular: r.newRegular, discounted: r.newDiscounted })),
  };
  const now = Date.parse('2026-12-06T12:00:00Z');
  assert.equal(validFareMatrix(matrix, route.id, '2026-12-06', now), true);
  assert.equal(validFareMatrix(matrix, route.id, '2026-09-27', now), false);

  // Spot-check exact printed values from uploaded rate sheet
  assert.equal(quotePassengerFare(1, 'regular', route, matrix, '2026-12-06', now)?.amount, 17);
  assert.equal(quotePassengerFare(3.8, 'student', route, matrix, '2026-12-06', now)?.amount, 13.5);
  assert.equal(quotePassengerFare(4.2, 'regular', route, matrix, '2026-12-06', now)?.amount, 19.5);
  assert.equal(quotePassengerFare(5, 'senior', route, matrix, '2026-12-06', now)?.amount, 15.5);
  assert.equal(quotePassengerFare(16, 'pwd', route, matrix, '2026-12-06', now)?.amount, 36.75);
  assert.equal(quotePassengerFare(25, 'regular', route, matrix, '2026-12-06', now)?.amount, 67.5);
  assert.equal(quotePassengerFare(50, 'regular', route, matrix, '2026-12-06', now)?.amount, 127.5);
  assert.equal(quotePassengerFare(50, 'student', route, matrix, '2026-12-06', now)?.amount, 102);
  assert.deepEqual(FARE_MATRIX_OLD_BY_KM.get(1), { oldRegular: 15, oldDiscounted: 12 });
  assert.deepEqual(FARE_MATRIX_OLD_BY_KM.get(50), { oldRegular: 116.25, oldDiscounted: 93 });
});

test('TransitBottomSheet supports dragging down to closed full-screen map and snapping back up', () => {
  const { computeSheetHeights, computeSheetOffsets, resolveSheetSnapRelease } = loadSheetHelpers();
  const heights = computeSheetHeights(780);
  const offsets = computeSheetOffsets(heights);
  assert.equal(offsets.closed, heights.full);
  assert.ok(offsets.closed > offsets.peek);

  // Dragging down past peek + 68px dismisses to full-screen map
  assert.equal(resolveSheetSnapRelease(offsets.peek + 90, 0, 'peek', offsets), 'closed');
  // Small drag down stays on peek
  assert.equal(resolveSheetSnapRelease(offsets.peek + 30, 0, 'peek', offsets), 'peek');
  // Fast downward flick from peek dismisses to closed
  assert.equal(resolveSheetSnapRelease(offsets.peek + 10, 0.5, 'peek', offsets), 'closed');
  // Fast upward flick from closed restores peek
  assert.equal(resolveSheetSnapRelease(offsets.closed - 10, -0.5, 'closed', offsets), 'peek');
  // Downward flick from half steps down to peek (not directly skipping)
  assert.equal(resolveSheetSnapRelease(offsets.half + 20, 0.5, 'half', offsets), 'peek');
});
