export const PH_CASH_BILLS = [20, 50, 100, 200, 500] as const;

export interface FareCheckoutResult {
  passengerCount: number;
  unitFare: number;
  totalFare: number;
  eligibleBills: number[];
  tenderedBill: number | null;
  changeAmount: number | null;
}

export function clampPassengerCount(count: number): number {
  if (!Number.isFinite(count)) return 1;
  return Math.max(1, Math.min(10, Math.round(count)));
}

export function computeFareCheckout(
  unitFare: number,
  passengerCount: number,
  tenderedBill: number | null,
): FareCheckoutResult {
  const clampedCount = clampPassengerCount(passengerCount);
  const safeUnit =
    Number.isFinite(unitFare) && unitFare >= 0 ? Math.round(unitFare * 100) / 100 : 0;
  const totalFare = Math.round(safeUnit * clampedCount * 100) / 100;
  const eligibleBills = PH_CASH_BILLS.filter((b) => b >= totalFare);

  let resolvedBill: number | null = null;
  let changeAmount: number | null = null;
  if (tenderedBill != null && Number.isFinite(tenderedBill) && tenderedBill >= totalFare) {
    resolvedBill = tenderedBill;
    changeAmount = Math.round((tenderedBill - totalFare) * 100) / 100;
  }

  return {
    passengerCount: clampedCount,
    unitFare: safeUnit,
    totalFare,
    eligibleBills,
    tenderedBill: resolvedBill,
    changeAmount,
  };
}
