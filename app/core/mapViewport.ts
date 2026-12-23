export interface MapCameraPadding {
  top: number;
  bottom: number;
  left: number;
  right: number;
}

export interface CommuterMapPaddingParams {
  viewportHeight: number;
  topOverlayHeight: number;
  bottomSheetOcclusion: number;
  minVisibleHeight?: number;
  horizontalPadding?: number;
}

export interface SupervisorMapPaddingParams {
  viewportWidth: number;
  viewportHeight: number;
  hasSelectedCard: boolean;
}

/** Matches vehicleMarkerEngine's 900ms cubic ease-out marker glide 1:1. */
export const LIFE360_FOLLOW_DURATION_MS = 900;

export function life360CubicEaseOut(t: number): number {
  const clamped = Math.max(0, Math.min(1, t));
  return 1 - Math.pow(1 - clamped, 3);
}

/**
 * Computes symmetric horizontal padding and measured vertical padding so
 * selected/followed markers sit dead-center inside the unobstructed map window.
 */
export function computeCommuterMapPadding({
  viewportHeight,
  topOverlayHeight,
  bottomSheetOcclusion,
  minVisibleHeight = 140,
  horizontalPadding = 24,
}: CommuterMapPaddingParams): MapCameraPadding {
  const h = Number.isFinite(viewportHeight) && viewportHeight > 0 ? viewportHeight : 844;
  const topIn = Number.isFinite(topOverlayHeight) && topOverlayHeight > 0 ? topOverlayHeight : 64;
  const bottomIn =
    Number.isFinite(bottomSheetOcclusion) && bottomSheetOcclusion > 0 ? bottomSheetOcclusion : 200;
  const side = Math.max(0, Math.round(horizontalPadding));

  const top = Math.min(Math.round(h * 0.34), Math.max(88, Math.round(topIn + 24)));
  const maxBottom = Math.max(80, Math.round(h - top - minVisibleHeight));
  const bottom = Math.max(80, Math.min(maxBottom, Math.round(bottomIn + 26)));

  return {
    top,
    bottom,
    left: side,
    right: side,
  };
}

/**
 * Keeps selected/followed markers clear of the floating bottom-left inspector
 * card on tablet/desktop viewports while remaining compact on mobile stacks.
 */
export function computeSupervisorMapPadding({
  viewportWidth,
  viewportHeight,
  hasSelectedCard,
}: SupervisorMapPaddingParams): MapCameraPadding {
  const w = Number.isFinite(viewportWidth) && viewportWidth > 0 ? viewportWidth : 1024;
  const h = Number.isFinite(viewportHeight) && viewportHeight > 0 ? viewportHeight : 600;

  if (hasSelectedCard && w >= 768) {
    return {
      top: 72,
      bottom: Math.min(220, Math.round(h * 0.38)),
      left: Math.min(240, Math.round(w * 0.26)),
      right: 48,
    };
  }

  return {
    top: 64,
    bottom: 32,
    left: 24,
    right: 24,
  };
}
