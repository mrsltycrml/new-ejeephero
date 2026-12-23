import React from 'react';
import { Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { RouteData, TerminalData } from '../services/offlineTransitService';
import type { FareMatrix, RoadSegment } from '../services/passengerFare';
import { evaluateRouteReadiness } from '../services/routeReadiness';
import { Colors } from '../constants/theme';
import { passengerStyles as s } from './PassengerUI';

export default function RouteReadinessChecklist({
  route,
  stops,
  fareData,
  fareLoadFailed = false,
}: {
  route: RouteData | null | undefined;
  stops: TerminalData[];
  fareData: { matrices: FareMatrix[]; segments: RoadSegment[] } | null;
  fareLoadFailed?: boolean;
}) {
  if (!route) return null;
  const report = evaluateRouteReadiness(
    route,
    stops,
    fareData?.matrices ?? [],
    fareData?.segments ?? [],
  );

  return (
    <View style={s.section}>
      <View style={[s.row, { justifyContent: 'space-between' }]}>
        <Text accessibilityRole="header" style={s.sectionTitle}>Route readiness checklist</Text>
        <Text
          style={[
            s.label,
            { color: report.ready ? Colors.brandGreen : Colors.warning },
          ]}
        >
          {report.passedCount} / {report.totalCount} ready
        </Text>
      </View>
      {fareLoadFailed && (
        <Text style={s.muted}>Fare matrices and segment distances could not be loaded right now.</Text>
      )}
      {report.items.map(item => (
        <View key={item.key} style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 10 }}>
          <Ionicons
            name={item.ready ? 'checkmark-circle' : 'alert-circle-outline'}
            size={18}
            color={item.ready ? Colors.brandGreen : Colors.warning}
            style={{ marginTop: 2 }}
          />
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={s.label}>{item.label}</Text>
            <Text style={s.muted}>{item.detail}</Text>
          </View>
        </View>
      ))}
    </View>
  );
}
