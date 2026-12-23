import React, { useEffect, useMemo, useRef, type ReactNode } from 'react';
import {
  Animated,
  PanResponder,
  Platform,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Colors, glassBackdrop } from '../constants/theme';
import { useAppTheme } from '../contexts/ThemeContext';
import { triggerHaptic } from './AppUI';

export type SheetSnap = 'closed' | 'peek' | 'half' | 'full';

type Props = {
  containerHeight: number;
  snap: SheetSnap;
  onSnapChange: (snap: SheetSnap) => void;
  resizeLabel: string;
  hideLabel?: string;
  topOverlay?: ReactNode;
  header?: ReactNode;
  children: ReactNode;
  scrollRef?: React.RefObject<React.ElementRef<typeof ScrollView> | null>;
};

const NEXT_SNAP: Record<SheetSnap, SheetSnap> = {
  closed: 'peek',
  peek: 'half',
  half: 'full',
  full: 'peek',
};

/** Applies subtle iOS rubber-band damping past the top/bottom snap boundaries. */
function rubberBand(value: number, min: number, max: number): number {
  if (value < min) return min - Math.pow(min - value, 0.72);
  if (value > max) return max + Math.pow(value - max, 0.72);
  return value;
}

export function computeSheetHeights(containerHeight: number) {
  const safeH = Math.max(480, Math.round(containerHeight || 760));
  const peek = Math.round(Math.min(350, Math.max(278, safeH * 0.44)));
  const full = Math.max(peek + 190, safeH - 64);
  const half = Math.round(Math.min(full - 72, Math.max(peek + 110, safeH * 0.67)));
  return { closed: 0, peek, half, full };
}

export function computeSheetOffsets(heights: ReturnType<typeof computeSheetHeights>): Record<SheetSnap, number> {
  return {
    full: 0,
    half: Math.max(0, heights.full - heights.half),
    peek: Math.max(0, heights.full - heights.peek),
    closed: heights.full,
  };
}

/** Resolves the target bottom-sheet snap on drag release, including full-screen map dismissal ('closed'). */
export function resolveSheetSnapRelease(
  currentOffset: number,
  velocityY: number,
  currentSnap: SheetSnap,
  offsets: Record<SheetSnap, number>,
): SheetSnap {
  const pos = Math.max(0, Math.min(offsets.closed, currentOffset));
  if (velocityY < -0.35) {
    if (currentSnap === 'closed') return 'peek';
    return currentSnap === 'peek' ? 'half' : 'full';
  }
  if (velocityY > 0.35) {
    if (currentSnap === 'full') return 'half';
    if (currentSnap === 'half') return 'peek';
    return 'closed';
  }
  if (currentSnap === 'peek' && pos > offsets.peek + 68) {
    return 'closed';
  }
  const entries: [SheetSnap, number][] = [
    ['full', Math.abs(pos - offsets.full)],
    ['half', Math.abs(pos - offsets.half)],
    ['peek', Math.abs(pos - offsets.peek)],
    ['closed', Math.abs(pos - offsets.closed)],
  ];
  entries.sort((a, b) => a[1] - b[1]);
  return entries[0][0];
}

export default function TransitBottomSheet({
  containerHeight,
  snap,
  onSnapChange,
  resizeLabel,
  hideLabel,
  topOverlay,
  header,
  children,
  scrollRef,
}: Props) {
  const { colors, isDark } = useAppTheme();
  const heights = useMemo(() => computeSheetHeights(containerHeight), [containerHeight]);
  const offsets = useMemo(() => computeSheetOffsets(heights), [heights]);

  const translateY = useRef(new Animated.Value(offsets[snap])).current;
  const currentOffset = useRef(offsets[snap]);
  const dragStart = useRef(offsets[snap]);
  const offsetsRef = useRef(offsets);
  offsetsRef.current = offsets;
  const snapRef = useRef(snap);
  snapRef.current = snap;
  const onSnapChangeRef = useRef(onSnapChange);
  onSnapChangeRef.current = onSnapChange;

  useEffect(() => {
    const target = offsets[snap];
    currentOffset.current = target;
    Animated.spring(translateY, {
      toValue: target,
      damping: 28,
      stiffness: 300,
      mass: 0.88,
      useNativeDriver: Platform.OS !== 'web',
    }).start();
  }, [snap, offsets, translateY]);

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => false,
        onMoveShouldSetPanResponder: (_evt, gesture) =>
          Math.abs(gesture.dy) > 6 && Math.abs(gesture.dy) > Math.abs(gesture.dx),
        onPanResponderGrant: () => {
          translateY.stopAnimation(value => {
            dragStart.current = value;
            currentOffset.current = value;
          });
        },
        onPanResponderMove: (_evt, gesture) => {
          const raw = dragStart.current + gesture.dy;
          const damped = rubberBand(raw, 0, offsetsRef.current.closed);
          currentOffset.current = damped;
          translateY.setValue(damped);
        },
        onPanResponderRelease: (_evt, gesture) => {
          const map = offsetsRef.current;
          const target = resolveSheetSnapRelease(currentOffset.current, gesture.vy, snapRef.current, map);
          if (target !== snapRef.current) {
            triggerHaptic('light');
            onSnapChangeRef.current(target);
          } else {
            Animated.spring(translateY, {
              toValue: map[target],
              damping: 28,
              stiffness: 300,
              mass: 0.88,
              useNativeDriver: Platform.OS !== 'web',
            }).start();
          }
        },
      }),
    [translateY],
  );

  const isClosed = snap === 'closed';
  const bottomPad = Math.max(28, Math.min(offsets[snap], offsets.peek) + 32);

  return (
    <View pointerEvents="box-none" style={styles.root}>
      <Animated.View
        pointerEvents="box-none"
        style={[
          styles.animatedWrap,
          { transform: [{ translateY }] },
        ]}
      >
        {!!topOverlay && (
          <View
            pointerEvents={snap === 'full' ? 'none' : 'box-none'}
            style={[
              styles.overlaySlot,
              isClosed && styles.overlaySlotClosed,
              snap === 'full' && { opacity: 0 },
            ]}
          >
            {topOverlay}
          </View>
        )}
        <View
          pointerEvents={isClosed ? 'none' : 'auto'}
          accessibilityElementsHidden={isClosed}
          importantForAccessibility={isClosed ? 'no-hide-descendants' : 'auto'}
          style={[
            styles.sheet,
            glassBackdrop(26) as object,
            {
              height: heights.full,
              backgroundColor: colors.glassSheet,
              borderColor: colors.glassBorder,
              shadowOpacity: isDark ? 0.42 : 0.14,
            },
          ]}
        >
          <View
            {...panResponder.panHandlers}
            style={[
              styles.dragZone,
              Platform.OS === 'web' ? ({ touchAction: 'none', cursor: 'grab' } as object) : null,
            ]}
          >
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel={resizeLabel}
              accessibilityState={{ expanded: snap === 'half' || snap === 'full' }}
              onPress={() => {
                triggerHaptic('light');
                onSnapChange(NEXT_SNAP[snap]);
              }}
              style={styles.handleBtn}
              activeOpacity={0.7}
            >
              <View style={[styles.handleBar, { backgroundColor: colors.borderStrong }]} />
            </TouchableOpacity>
            {!!hideLabel && !isClosed && (
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel={hideLabel}
                onPress={() => {
                  triggerHaptic('light');
                  onSnapChange('closed');
                }}
                style={[styles.hideBtn, { backgroundColor: colors.segmentedTrack }]}
                hitSlop={{ top: 6, right: 6, bottom: 6, left: 6 }}
              >
                <Ionicons aria-hidden name="chevron-down" size={14} color={colors.subtleGray} />
              </TouchableOpacity>
            )}
          </View>
          {header && <View style={styles.stickyHeader}>{header}</View>}
          <ScrollView
            ref={scrollRef}
            style={styles.scroll}
            contentContainerStyle={[styles.scrollContent, { paddingBottom: bottomPad }]}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="always"
          >
            {children}
          </ScrollView>
        </View>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 10,
  },
  animatedWrap: {
    width: '100%',
  },
  overlaySlot: {
    paddingHorizontal: 14,
    paddingBottom: 12,
  },
  overlaySlotClosed: {
    paddingBottom: 28,
  },
  sheet: {
    backgroundColor: Colors.glassSheet,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.glassBorder,
    shadowColor: '#000000',
    shadowOpacity: 0.14,
    shadowRadius: 26,
    shadowOffset: { width: 0, height: -8 },
    elevation: 14,
    overflow: 'hidden',
  },
  dragZone: {
    position: 'relative',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  handleBtn: {
    flex: 1,
    minHeight: 30,
    paddingTop: 10,
    paddingBottom: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  handleBar: {
    width: 38,
    height: 4.5,
    borderRadius: 999,
    backgroundColor: Colors.borderStrong,
  },
  hideBtn: {
    position: 'absolute',
    right: 14,
    top: 6,
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stickyHeader: {
    paddingHorizontal: 14,
    paddingBottom: 10,
    gap: 10,
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 14,
    paddingTop: 2,
    gap: 12,
  },
});
