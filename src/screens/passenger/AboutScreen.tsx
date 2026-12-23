import { useTranslation } from 'react-i18next';
import React from 'react';
import { Linking, ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import ESakayLogo from '../../components/ESakayLogo';
import { passengerStyles as s } from '../../components/PassengerUI';
import { Colors } from '../../constants/theme';
import { PRIVACY_POLICY_URL, SUPPORT_URL } from '../../constants/legalUrls';
import { BOARDING_EDUCATION } from '../../services/passengerSafety';

export default function AboutScreen() {
  const { t } = useTranslation();
  return (
    <ScrollView style={s.screen} contentContainerStyle={[s.content, { maxWidth: 640 }]}>
      <View style={s.heroBanner}>
        <ESakayLogo />
        <Text accessibilityRole="header" style={s.heroTitle}>{t('passenger.about.service')}</Text>
        <Text style={s.heroSubtitle}>{t('passenger.about.route')}</Text>
      </View>

      <View style={s.section}>
        <Text accessibilityRole="header" style={s.sectionTitle}>{t('passenger.about.boarding')}</Text>
        <Text style={s.body}>{t('passenger.guide.education', BOARDING_EDUCATION)}</Text>
        <Text style={s.body}>{t('passenger.about.wait')}</Text>
      </View>

      <View style={s.section}>
        <Text accessibilityRole="header" style={s.sectionTitle}>{t('passenger.about.guide')}</Text>
        {([
          { icon: 'location-outline', label: t('passenger.nav.map'), detail: t('passenger.about.mapDetail') },
          { icon: 'calculator-outline', label: t('passenger.nav.fare'), detail: t('passenger.about.fareDetail') },
          { icon: 'shield-outline', label: t('passenger.nav.safety'), detail: t('passenger.about.safetyDetail') },
          { icon: 'chatbubble-outline', label: t('passenger.nav.assistant'), detail: t('passenger.about.assistantDetail') },
        ] as const).map(item => (
          <View key={item.label} style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 12, borderTopWidth: 1, borderColor: Colors.border, paddingTop: 12 }}>
            <Ionicons aria-hidden name={item.icon} size={21} color={Colors.ink} />
            <View style={{ flex: 1, gap: 3 }}>
              <Text style={s.label}>{item.label}</Text>
              <Text style={s.muted}>{item.detail}</Text>
            </View>
          </View>
        ))}
      </View>

      <View style={s.section}>
        <Text accessibilityRole="header" style={s.sectionTitle}>{t('passenger.legal.section')}</Text>
        <TouchableOpacity accessibilityRole="link" onPress={() => void Linking.openURL(PRIVACY_POLICY_URL)}
          style={{ minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderTopWidth: 1, borderColor: Colors.border, paddingTop: 10 }}>
          <Text style={s.link}>{t('passenger.legal.privacyPolicy')}</Text>
          <Ionicons aria-hidden name="open-outline" size={16} color={Colors.brandGreen} />
        </TouchableOpacity>
        <TouchableOpacity accessibilityRole="link" onPress={() => void Linking.openURL(SUPPORT_URL)}
          style={{ minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderTopWidth: 1, borderColor: Colors.border, paddingTop: 10 }}>
          <Text style={s.link}>{t('passenger.legal.support')}</Text>
          <Ionicons aria-hidden name="open-outline" size={16} color={Colors.brandGreen} />
        </TouchableOpacity>
      </View>

      <TouchableOpacity accessibilityRole="link"
        onPress={() => Linking.openURL('https://meralcomain.s3.ap-southeast-1.amazonaws.com/2020-04/mer_sustainabilityreport2019_final.pdf')}
        style={{ minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Text style={[s.link, { flexShrink: 1 }]}>{t('passenger.about.report')}</Text>
        <Ionicons aria-hidden name="open-outline" size={16} color={Colors.brandGreen} />
      </TouchableOpacity>
    </ScrollView>
  );
}
