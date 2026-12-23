export type FareBreakdownRow = {
  readonly km: number;
  readonly oldRegular: number;
  readonly oldDiscounted: number;
  readonly newRegular: number;
  readonly newDiscounted: number;
};

export const FARE_MATRIX_EFFECTIVE_FROM = '2026-09-28';
export const FARE_MATRIX_SOURCE_URL = 'https://ejeephero.carlosbusuego15.workers.dev/fare-matrix';
export const FARE_MATRIX_VERIFIED_AT = '2026-12-06T00:00:00Z';

/**
 * Exact 1–50 km Modern PUJ / e-Jeepney fare table transcribed verbatim from the
 * photographed rate sheet (EFFECTIVE: September 28, 2026; Student / Elderly / PWD = 20% discount).
 */
export const FARE_MATRIX_2026_09_28: readonly FareBreakdownRow[] = [
  { km: 1, oldRegular: 15.0, oldDiscounted: 12.0, newRegular: 17.0, newDiscounted: 13.5 },
  { km: 2, oldRegular: 15.0, oldDiscounted: 12.0, newRegular: 17.0, newDiscounted: 13.5 },
  { km: 3, oldRegular: 15.0, oldDiscounted: 12.0, newRegular: 17.0, newDiscounted: 13.5 },
  { km: 4, oldRegular: 15.0, oldDiscounted: 12.0, newRegular: 17.0, newDiscounted: 13.5 },
  { km: 5, oldRegular: 17.25, oldDiscounted: 13.75, newRegular: 19.5, newDiscounted: 15.5 },
  { km: 6, oldRegular: 19.5, oldDiscounted: 15.5, newRegular: 21.75, newDiscounted: 17.5 },
  { km: 7, oldRegular: 21.5, oldDiscounted: 17.25, newRegular: 24.25, newDiscounted: 19.25 },
  { km: 8, oldRegular: 23.75, oldDiscounted: 19.0, newRegular: 26.5, newDiscounted: 21.25 },
  { km: 9, oldRegular: 26.0, oldDiscounted: 20.75, newRegular: 29.0, newDiscounted: 23.25 },
  { km: 10, oldRegular: 28.25, oldDiscounted: 22.5, newRegular: 31.5, newDiscounted: 25.0 },
  { km: 11, oldRegular: 30.5, oldDiscounted: 24.25, newRegular: 33.75, newDiscounted: 27.0 },
  { km: 12, oldRegular: 32.5, oldDiscounted: 26.0, newRegular: 36.25, newDiscounted: 29.0 },
  { km: 13, oldRegular: 34.75, oldDiscounted: 27.75, newRegular: 38.5, newDiscounted: 31.0 },
  { km: 14, oldRegular: 37.0, oldDiscounted: 29.5, newRegular: 41.0, newDiscounted: 32.75 },
  { km: 15, oldRegular: 39.25, oldDiscounted: 31.25, newRegular: 43.5, newDiscounted: 34.75 },
  { km: 16, oldRegular: 41.5, oldDiscounted: 33.0, newRegular: 45.75, newDiscounted: 36.75 },
  { km: 17, oldRegular: 43.5, oldDiscounted: 35.0, newRegular: 48.25, newDiscounted: 38.5 },
  { km: 18, oldRegular: 45.75, oldDiscounted: 36.75, newRegular: 50.5, newDiscounted: 40.5 },
  { km: 19, oldRegular: 48.0, oldDiscounted: 38.5, newRegular: 53.0, newDiscounted: 42.5 },
  { km: 20, oldRegular: 50.25, oldDiscounted: 40.25, newRegular: 55.5, newDiscounted: 44.25 },
  { km: 21, oldRegular: 52.5, oldDiscounted: 42.0, newRegular: 57.75, newDiscounted: 46.25 },
  { km: 22, oldRegular: 54.5, oldDiscounted: 43.75, newRegular: 60.25, newDiscounted: 48.25 },
  { km: 23, oldRegular: 56.75, oldDiscounted: 45.5, newRegular: 62.5, newDiscounted: 50.0 },
  { km: 24, oldRegular: 59.0, oldDiscounted: 47.25, newRegular: 65.0, newDiscounted: 52.0 },
  { km: 25, oldRegular: 61.25, oldDiscounted: 49.0, newRegular: 67.5, newDiscounted: 54.0 },
  { km: 26, oldRegular: 63.5, oldDiscounted: 50.75, newRegular: 69.75, newDiscounted: 55.75 },
  { km: 27, oldRegular: 65.5, oldDiscounted: 52.5, newRegular: 72.25, newDiscounted: 57.75 },
  { km: 28, oldRegular: 67.75, oldDiscounted: 54.25, newRegular: 74.5, newDiscounted: 59.75 },
  { km: 29, oldRegular: 70.0, oldDiscounted: 56.0, newRegular: 77.0, newDiscounted: 61.5 },
  { km: 30, oldRegular: 72.25, oldDiscounted: 57.75, newRegular: 79.5, newDiscounted: 63.5 },
  { km: 31, oldRegular: 74.5, oldDiscounted: 59.5, newRegular: 81.75, newDiscounted: 65.5 },
  { km: 32, oldRegular: 76.5, oldDiscounted: 61.25, newRegular: 84.25, newDiscounted: 67.25 },
  { km: 33, oldRegular: 78.75, oldDiscounted: 63.0, newRegular: 86.5, newDiscounted: 69.25 },
  { km: 34, oldRegular: 81.0, oldDiscounted: 64.75, newRegular: 89.0, newDiscounted: 71.25 },
  { km: 35, oldRegular: 83.25, oldDiscounted: 66.5, newRegular: 91.5, newDiscounted: 73.0 },
  { km: 36, oldRegular: 85.5, oldDiscounted: 68.25, newRegular: 93.75, newDiscounted: 75.0 },
  { km: 37, oldRegular: 87.5, oldDiscounted: 70.0, newRegular: 96.25, newDiscounted: 77.0 },
  { km: 38, oldRegular: 89.75, oldDiscounted: 71.75, newRegular: 98.5, newDiscounted: 79.0 },
  { km: 39, oldRegular: 92.0, oldDiscounted: 73.5, newRegular: 101.0, newDiscounted: 80.75 },
  { km: 40, oldRegular: 94.25, oldDiscounted: 75.25, newRegular: 103.5, newDiscounted: 82.75 },
  { km: 41, oldRegular: 96.5, oldDiscounted: 77.0, newRegular: 105.75, newDiscounted: 84.75 },
  { km: 42, oldRegular: 98.5, oldDiscounted: 79.0, newRegular: 108.25, newDiscounted: 86.5 },
  { km: 43, oldRegular: 100.75, oldDiscounted: 80.75, newRegular: 110.5, newDiscounted: 88.5 },
  { km: 44, oldRegular: 103.0, oldDiscounted: 82.5, newRegular: 113.0, newDiscounted: 90.5 },
  { km: 45, oldRegular: 105.25, oldDiscounted: 84.25, newRegular: 115.5, newDiscounted: 92.25 },
  { km: 46, oldRegular: 107.5, oldDiscounted: 86.0, newRegular: 117.75, newDiscounted: 94.25 },
  { km: 47, oldRegular: 109.5, oldDiscounted: 87.75, newRegular: 120.25, newDiscounted: 96.25 },
  { km: 48, oldRegular: 111.75, oldDiscounted: 89.5, newRegular: 122.5, newDiscounted: 98.0 },
  { km: 49, oldRegular: 114.0, oldDiscounted: 91.25, newRegular: 125.0, newDiscounted: 100.0 },
  { km: 50, oldRegular: 116.25, oldDiscounted: 93.0, newRegular: 127.5, newDiscounted: 102.0 },
];

export const FARE_MATRIX_OLD_BY_KM = new Map<number, { oldRegular: number; oldDiscounted: number }>(
  FARE_MATRIX_2026_09_28.map(row => [row.km, { oldRegular: row.oldRegular, oldDiscounted: row.oldDiscounted }]),
);
