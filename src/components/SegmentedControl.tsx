import React, { useEffect, useRef, useState } from 'react';
import { Animated, Platform, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Colors } from '../constants/theme';
import { useAppTheme } from '../contexts/ThemeContext';

export type SegmentedOption<T extends string> = {
  value: T;
  label: string;
};

type Props<T extends string> = {
  options: readonly SegmentedOption<T>[];
  value: T;
  onChange: (value: T) => void;
  size?: 'sm' | 'md';
};

const PAD = 3;

/** iOS-style segmented control with an animated sliding white pill thumb. */
export default function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  size = 'md',
}: Props<T>) {
  const { colors, isDark } = useAppTheme();
  const [trackWidth, setTrackWidth] = useState(0);
  const activeIndex = Math.max(0, options.findIndex(opt => opt.value === value));
  const segWidth = trackWidth > PAD * 2 && options.length > 0 ? (trackWidth - PAD * 2) / options.length : 0;
  const thumbX = useRef(new Animated.Value(0)).current;
  const hasMeasured = useRef(false);

  const isWeb = Platform.OS === 'web';
  const targetX = activeIndex * segWidth;

  useEffect(() => {
    if (segWidth <= 0) return;
    if (!hasMeasured.current) {
      hasMeasured.current = true;
      thumbX.setValue(targetX);
      return;
    }
    if (isWeb) return;
    Animated.spring(thumbX, {
      toValue: targetX,
      damping: 26,
      stiffness: 340,
      mass: 0.75,
      useNativeDriver: true,
    }).start();
  }, [targetX, segWidth, thumbX, isWeb]);

  const isSmall = size === 'sm';

  return (
    <View
      style={[styles.track, { backgroundColor: colors.segmentedTrack }, isSmall && styles.trackSmall]}
      onLayout={event => {
        const w = event.nativeEvent.layout.width;
        if (w > 0 && Math.abs(w - trackWidth) > 0.5) setTrackWidth(w);
      }}
    >
      {segWidth > 0 && (
        isWeb ? (
          <View
            pointerEvents="none"
            style={[
              styles.thumb,
              isSmall && styles.thumbSmall,
              {
                backgroundColor: colors.segmentedThumb,
                shadowOpacity: isDark ? 0.32 : 0.1,
                width: segWidth,
                transform: [{ translateX: targetX }],
              },
              hasMeasured.current ? ({ transition: 'transform 150ms cubic-bezier(0.23, 1, 0.32, 1)', willChange: 'transform' } as object) : null,
            ]}
          />
        ) : (
          <Animated.View
            pointerEvents="none"
            style={[
              styles.thumb,
              isSmall && styles.thumbSmall,
              {
                backgroundColor: colors.segmentedThumb,
                shadowOpacity: isDark ? 0.32 : 0.1,
                width: segWidth,
                transform: [{ translateX: thumbX }],
              },
            ]}
          />
        )
      )}
      {options.map(option => {
        const selected = option.value === value;
        return (
          <TouchableOpacity
            key={option.value}
            accessibilityRole="button"
            accessibilityState={{ selected }}
            onPress={() => onChange(option.value)}
            activeOpacity={0.75}
            style={[
              styles.segment,
              isSmall && styles.segmentSmall,
              selected && segWidth === 0 && { backgroundColor: colors.segmentedThumb },
            ]}
          >
            <Text
              numberOfLines={1}
              style={[
                styles.label,
                { color: colors.subtleGray },
                isSmall && styles.labelSmall,
                selected && [styles.labelSelected, { color: colors.ink }],
              ]}
            >
              {option.label}
            </Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    flexDirection: 'row',
    alignItems: 'center',
    position: 'relative',
    padding: PAD,
    borderRadius: 12,
    backgroundColor: Colors.segmentedTrack,
    minHeight: 40,
  },
  trackSmall: {
    borderRadius: 999,
    minHeight: 34,
  },
  thumb: {
    position: 'absolute',
    left: PAD,
    top: PAD,
    bottom: PAD,
    borderRadius: 9.5,
    backgroundColor: Colors.paper,
    shadowColor: '#000000',
    shadowOpacity: 0.1,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 1 },
    elevation: 2,
  },
  thumbSmall: {
    borderRadius: 999,
  },
  segment: {
    flex: 1,
    minHeight: 34,
    paddingHorizontal: 8,
    paddingVertical: 6,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 9.5,
    zIndex: 1,
  },
  segmentSmall: {
    minHeight: 28,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  segmentFallbackSelected: {
    backgroundColor: Colors.paper,
  },
  label: {
    fontSize: 13,
    fontWeight: '500',
    letterSpacing: -0.1,
    color: Colors.subtleGray,
    textAlign: 'center',
  },
  labelSmall: {
    fontSize: 12,
    fontVariant: ['tabular-nums'],
  },
  labelSelected: {
    color: Colors.ink,
    fontWeight: '600',
  },
});
