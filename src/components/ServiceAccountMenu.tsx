import { useTranslation } from 'react-i18next';
import React, { useState } from 'react';
import { Alert, StyleSheet, Text, TouchableOpacity, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../contexts/AuthContext';
import { Colors } from '../constants/theme';
import { useAppTheme } from '../contexts/ThemeContext';

export default function ServiceAccountMenu({
  open,
  onClose,
  onProfile,
  onAbout,
  onSignIn,
}: {
  open: boolean;
  onClose: () => void;
  onProfile: () => void;
  onAbout?: () => void;
  onSignIn?: () => void;
}) {
  const { t } = useTranslation();
  const { colors } = useAppTheme();
  const { user, fullName, role, isAdmin, signOut } = useAuth();
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [confirmLogout, setConfirmLogout] = useState(false);
  const close = () => { setConfirmLogout(false); onClose(); };
  if (!open) return null;

  const logOut = () => {
    close();
    void signOut().catch(() => Alert.alert(t('passenger.menu.logoutError'), t('passenger.menu.retry')));
  };

  const roleBadge = !user ? 'GUEST' : isAdmin ? 'SUPERVISOR' : role === 'driver' ? 'DRIVER' : 'PASSENGER';

  return (
    <View style={styles.layer}>
      <TouchableOpacity accessibilityRole="button" accessibilityLabel={t('passenger.menu.close')} onPress={close} style={styles.backdrop} />
      <View style={[styles.menu, { top: 60 + insets.top, width: Math.min(312, width - 24), backgroundColor: colors.paper, borderColor: colors.border }]}>
        <View style={[styles.identity, { borderBottomColor: colors.border }]}>
          <View style={[styles.avatar, { backgroundColor: colors.actionTint }]}>
            <Ionicons name={user ? 'person-outline' : 'compass-outline'} size={20} color={colors.action} />
          </View>
          <View style={styles.identityText}>
            <View style={[styles.badge, { backgroundColor: colors.actionTint }]}>
              <Text style={[styles.badgeText, { color: colors.action }]}>{roleBadge}</Text>
            </View>
            <Text style={[styles.name, { color: colors.ink }]} numberOfLines={1}>
              {user ? fullName || t('passenger.menu.account') : t('passenger.more.guestTitle')}
            </Text>
            <Text style={[styles.email, { color: colors.subtleGray }]} numberOfLines={2}>
              {user ? user?.email || '' : t('passenger.more.guestSubtitle')}
            </Text>
          </View>
        </View>

        {!user && onSignIn ? (
          <TouchableOpacity
            accessibilityRole="button"
            onPress={() => { close(); onSignIn(); }}
            style={[styles.signInBtn, { backgroundColor: colors.actionButton }]}
          >
            <Ionicons name="log-in-outline" size={18} color={Colors.white} />
            <Text style={styles.signInText}>{t('passenger.safety.signInCta')}</Text>
          </TouchableOpacity>
        ) : (
          <TouchableOpacity accessibilityRole="button" onPress={() => { close(); onProfile(); }} style={styles.action}>
            <Ionicons name="person-circle-outline" size={20} color={colors.ink} />
            <Text style={[styles.actionText, { color: colors.ink }]}>{t('passenger.nav.profile')}</Text>
            <Ionicons name="chevron-forward" size={16} color={colors.borderStrong} />
          </TouchableOpacity>
        )}

        {onAbout && (
          <TouchableOpacity accessibilityRole="button" onPress={() => { close(); onAbout(); }} style={styles.action}>
            <Ionicons name="information-circle-outline" size={20} color={colors.ink} />
            <Text style={[styles.actionText, { color: colors.ink }]}>{t('passenger.nav.about')}</Text>
            <Ionicons name="chevron-forward" size={16} color={colors.borderStrong} />
          </TouchableOpacity>
        )}

        {user && (
          confirmLogout ? (
            <View style={[styles.confirmBox, { borderTopColor: colors.border }]}>
              <Text style={[styles.confirmTitle, { color: colors.ink }]}>{t('passenger.menu.confirmLogout')}</Text>
              <View style={styles.confirmRow}>
                <TouchableOpacity accessibilityRole="button" onPress={logOut} style={[styles.confirmDanger, { backgroundColor: colors.primaryRed }]}>
                  <Text style={styles.confirmDangerText}>{t('passenger.menu.signOut')}</Text>
                </TouchableOpacity>
                <TouchableOpacity accessibilityRole="button" onPress={() => setConfirmLogout(false)} style={[styles.confirmCancel, { borderColor: colors.border }]}>
                  <Text style={[styles.actionText, { color: colors.ink }]}>{t('common.cancel')}</Text>
                </TouchableOpacity>
              </View>
            </View>
          ) : (
            <TouchableOpacity accessibilityRole="button" onPress={() => setConfirmLogout(true)} style={styles.action}>
              <Ionicons name="log-out-outline" size={20} color={colors.action} />
              <Text style={[styles.actionText, styles.logout, { color: colors.action }]}>{t('passenger.menu.signOut')}</Text>
            </TouchableOpacity>
          )
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  layer: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, zIndex: 40 },
  backdrop: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: 'rgba(14,31,54,0.22)' },
  menu: {
    position: 'absolute',
    top: 64,
    right: 12,
    backgroundColor: Colors.paper,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 16,
    padding: 10,
    gap: 2,
    shadowColor: Colors.ink,
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.16,
    shadowRadius: 24,
    elevation: 9,
  },
  identity: { flexDirection: 'row', gap: 10, alignItems: 'flex-start', padding: 10, borderBottomWidth: 1, borderBottomColor: Colors.border, marginBottom: 6 },
  avatar: { width: 40, height: 40, borderRadius: 20, backgroundColor: Colors.actionTint, alignItems: 'center', justifyContent: 'center' },
  identityText: { flex: 1, gap: 2 },
  badge: { alignSelf: 'flex-start', backgroundColor: Colors.actionTint, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2, marginBottom: 2 },
  badgeText: { fontSize: 10, fontWeight: '700', letterSpacing: 0.4, color: Colors.action },
  name: { color: Colors.ink, fontSize: 15, fontWeight: '700' },
  email: { color: Colors.subtleGray, fontSize: 12, lineHeight: 17 },
  signInBtn: {
    minHeight: 46,
    borderRadius: 12,
    backgroundColor: Colors.action,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginBottom: 4,
  },
  signInText: { color: Colors.white, fontSize: 14, fontWeight: '700' },
  action: { minHeight: 48, flexDirection: 'row', gap: 10, alignItems: 'center', paddingHorizontal: 10, borderRadius: 10 },
  actionText: { color: Colors.ink, fontSize: 14, fontWeight: '600', flex: 1 },
  logout: { color: Colors.action, fontWeight: '700' },
  confirmBox: { padding: 10, borderTopWidth: 1, borderTopColor: Colors.border, gap: 8, marginTop: 4 },
  confirmTitle: { color: Colors.ink, fontSize: 14, fontWeight: '600' },
  confirmRow: { flexDirection: 'row', gap: 8 },
  confirmDanger: { flex: 1, minHeight: 44, borderRadius: 10, backgroundColor: Colors.midnight, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 10 },
  confirmDangerText: { color: Colors.paper, fontSize: 14, fontWeight: '700' },
  confirmCancel: { minHeight: 44, borderRadius: 10, borderWidth: 1, borderColor: Colors.border, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12 },
});
