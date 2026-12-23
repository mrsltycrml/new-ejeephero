import { loadRecentAdminViolationCount } from '../services/adminOperationsService';
import React, { useEffect, useState } from 'react';
import { Keyboard, Platform, StyleSheet, Text, TouchableOpacity, useWindowDimensions, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import LanguageSwitch from '../components/LanguageSwitch';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ScreenSkeleton } from '../components/AppUI';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { createBottomTabNavigator, type BottomTabNavigationOptions } from '@react-navigation/bottom-tabs';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../contexts/AuthContext';
import { Colors, glassBackdrop } from '../constants/theme';
import { useAppTheme } from '../contexts/ThemeContext';
import { AuthAction, AuthLink, AuthNotice, AuthPage, authStyles } from '../screens/auth/AuthUI';
import ESakayLogo from '../components/ESakayLogo';
import AdminHeaderPopover, { type AdminPanel } from '../components/AdminHeaderPopover';
import RouteWarningBanner from '../components/RouteWarningBanner';
import { RouteWarningsProvider, useRouteWarnings } from '../contexts/RouteWarningsContext';
import ServiceAccountMenu from '../components/ServiceAccountMenu';
import { supabase } from '../lib/supabase';
import { registerForPushNotificationsAsync } from '../services/pushNotifications';

// Auth Screens
import LoginScreen from '../screens/auth/LoginScreen';
import RegisterScreen from '../screens/auth/RegisterScreen';
import ForgotPasswordScreen from '../screens/auth/ForgotPasswordScreen';
import PendingApprovalScreen from '../screens/auth/PendingApprovalScreen';
import VerifyEmailScreen from '../screens/auth/VerifyEmailScreen';

// Passenger Screens
import PassengerHomeScreen from '../screens/passenger/HomeScreen';
import HeroBotScreen from '../screens/passenger/HeroBotScreen';
import DirectoryScreen from '../screens/passenger/DirectoryScreen';
import FareScreen from '../screens/passenger/FareScreen';
import SafetyScreen from '../screens/passenger/SafetyScreen';
import AboutScreen from '../screens/passenger/AboutScreen';
import PassengerNotices from '../components/PassengerNotices';
import MoreScreen from '../screens/passenger/MoreScreen';
import { PassengerJourneyProvider } from '../contexts/PassengerJourneyContext';

// Driver Screens
import DriverDashboardScreen from '../screens/driver/DashboardScreen';
import NotificationsScreen from '../screens/driver/NotificationsScreen';
import DriverRecordsScreen from '../screens/driver/RecordsScreen';

// Admin / Supervisor Screens
import SupervisorDashboardScreen from '../screens/admin/SupervisorDashboardScreen';
import { AdminDriversScreen, AdminUnitsScreen, AdminReportsScreen } from '../screens/admin/AdminOperationsScreens';

// Shared
import WeatherScreen from '../screens/shared/WeatherScreen';
import ProfileScreen from '../screens/shared/ProfileScreen';

const Stack = createNativeStackNavigator();
const Tab = createBottomTabNavigator();
const tabInsets = Platform.OS === 'web' ? undefined : { bottom: 0 };

function useTabOptions(): BottomTabNavigationOptions {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { colors, isDark } = useAppTheme();
  const rail = Platform.OS === 'web' && width >= 1100;
  const bottom = Math.max(Platform.OS === 'web' ? 6 : 8, insets.bottom);
  return {
    headerTitleAlign: 'left',
    headerStatusBarHeight: Platform.OS === 'web' ? 0 : undefined,
    headerStyle: [
      styles.headerBar,
      { backgroundColor: colors.glassHeader, borderBottomColor: colors.border },
      glassBackdrop(20) as object,
    ] as any,
    headerShadowVisible: false,
    headerTintColor: colors.ink,
    tabBarPosition: rail ? 'left' : 'bottom',
    tabBarLabelPosition: rail ? 'beside-icon' : 'below-icon',
    tabBarActiveTintColor: colors.action,
    tabBarInactiveTintColor: colors.tabInactive,
    tabBarActiveBackgroundColor: rail ? colors.actionTint : 'transparent',
    tabBarStyle: rail
      ? [styles.rail, { backgroundColor: colors.surfaceSoft, borderRightColor: colors.border }]
      : [
          styles.bottomBar,
          {
            backgroundColor: colors.glassBg,
            borderTopColor: isDark ? colors.border : '#D1D1D6',
            height: 58 + bottom,
            paddingBottom: bottom,
          },
          glassBackdrop(22) as object,
        ],
    tabBarItemStyle: rail ? styles.railItem : styles.bottomItem,
    tabBarLabelStyle: rail ? styles.railLabel : styles.bottomLabel,
    tabBarIconStyle: rail ? undefined : styles.bottomIcon,
    tabBarAllowFontScaling: true,
  };
}

function useStackScreenOptions() {
  const { colors, isDark } = useAppTheme();
  return {
    headerStyle: { backgroundColor: colors.paper },
    headerTintColor: colors.action,
    statusBarStyle: (isDark ? 'light' : 'dark') as 'light' | 'dark',
    headerShadowVisible: false,
    headerTitleStyle: { fontWeight: '600' as const, fontSize: 17, color: colors.ink },
  };
}

const styles = StyleSheet.create({
  headerBar: {
    backgroundColor: Colors.glassHeader,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Colors.border,
  },
  headerTransparent: {
    backgroundColor: 'transparent',
    borderBottomWidth: 0,
  },
  brandPillGlass: {
    minHeight: 38,
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: Colors.glassBg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.glassBorder,
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.1,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
  rail: {
    width: 208,
    minWidth: 208,
    maxWidth: 208,
    paddingTop: 18,
    paddingHorizontal: 12,
    backgroundColor: Colors.surfaceSoft,
    borderRightWidth: StyleSheet.hairlineWidth,
    borderRightColor: Colors.border,
    elevation: 0,
  },
  railItem: { minHeight: 46, borderRadius: 11, marginVertical: 2 },
  railLabel: { fontSize: 14, fontWeight: '600', letterSpacing: -0.1 },
  bottomBar: {
    backgroundColor: Colors.glassBg,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: '#D1D1D6',
    paddingTop: 6,
    paddingHorizontal: 6,
    shadowColor: '#000',
    shadowOpacity: 0.04,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: -2 },
    elevation: 4,
  },
  bottomItem: { marginHorizontal: 2, borderRadius: 10 },
  bottomIcon: { height: 24, flexGrow: 0, flexShrink: 0 },
  bottomLabel: { fontSize: 10.5, lineHeight: 14, minHeight: 14, flexShrink: 0, fontWeight: '600', letterSpacing: -0.05 },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: 6, marginRight: 10 },
  headerHome: Platform.OS === 'web' ? { minHeight: 40, justifyContent: 'center' } : {},
  headerButton: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center', borderRadius: 20 },
  headerButtonGlass: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: Colors.glassBg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.glassBorder,
    shadowColor: '#000',
    shadowOpacity: 0.1,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
  headerButtonActive: { backgroundColor: Colors.actionTint, borderColor: Colors.action },
  signInPill: {
    minHeight: 34,
    minWidth: 100,
    paddingHorizontal: 13,
    borderRadius: 999,
    backgroundColor: Colors.action,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  signInPillGlass: {
    shadowColor: '#000',
    shadowOpacity: 0.12,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
  signInPillText: { fontSize: 12.5, fontWeight: '600', color: Colors.white, letterSpacing: -0.1 },
  count: { position: 'absolute', right: 0, top: 0, borderRadius: 9, minWidth: 18, minHeight: 18, paddingHorizontal: 3, backgroundColor: Colors.primaryRed, alignItems: 'center', justifyContent: 'center' },
  countText: { fontSize: 10, fontWeight: '700', color: Colors.white },
});

function HeaderButton({ label, icon, expanded, onPress, count = 0, glass = false }: {
  label: string; icon: 'notifications-outline' | 'person-outline'; expanded?: boolean; onPress: () => void; count?: number; glass?: boolean;
}) {
  const { colors } = useAppTheme();
  return (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ expanded }}
      onPress={onPress}
      style={[
        styles.headerButton,
        glass && [styles.headerButtonGlass, { backgroundColor: colors.glassBg, borderColor: colors.glassBorder }],
        glass && (glassBackdrop(18) as object),
        expanded && { backgroundColor: colors.actionTint, borderColor: colors.action },
      ]}
    >
      <Ionicons name={icon} size={20} color={expanded ? colors.action : colors.ink} />
      {count > 0 && <View style={styles.count}><Text style={styles.countText}>{count > 99 ? '99+' : count}</Text></View>}
    </TouchableOpacity>
  );
}

const PassengerTabs = ({ navigation: stackNavigation }: any) => {
  const { t } = useTranslation();
  const { width } = useWindowDimensions();
  const { user } = useAuth();
  const { colors } = useAppTheme();
  const rail = Platform.OS === 'web' && width >= 1100;
  const tabOptions = useTabOptions();
  const [accountOpen, setAccountOpen] = useState(false);
  const [noticesOpen, setNoticesOpen] = useState(false);

  const renderRight = (glass: boolean) => (
    <View style={styles.headerActions}>
      <LanguageSwitch tone={glass ? 'glass' : 'light'} compact={glass || width < 440} />
      <HeaderButton
        glass={glass}
        label={t('passenger.notice.title')}
        icon="notifications-outline"
        expanded={noticesOpen}
        onPress={() => { setAccountOpen(false); setNoticesOpen(value => !value); }}
      />
      {!user && (
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel={t('passenger.safety.signInCta')}
          onPress={() => { setAccountOpen(false); setNoticesOpen(false); stackNavigation.navigate('Login'); }}
          style={{ minHeight: 40, justifyContent: 'center' }}
        >
          <View style={[styles.signInPill, { backgroundColor: colors.actionButton }, glass && styles.signInPillGlass]}>
            <Text style={styles.signInPillText}>{t('passenger.safety.signInCta')}</Text>
          </View>
        </TouchableOpacity>
      )}
      {!!user && (
        <HeaderButton
          glass={glass}
          label={t('passenger.nav.accountMenu')}
          icon="person-outline"
          expanded={accountOpen}
          onPress={() => { setNoticesOpen(false); setAccountOpen(value => !value); }}
        />
      )}
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: colors.canvas }}>
      <Tab.Navigator
        safeAreaInsets={tabInsets}
        screenListeners={{ tabPress: () => Keyboard.dismiss() }}
        screenOptions={({ navigation }) => ({
          ...tabOptions,
          headerTitle: () => (
            <TouchableOpacity style={styles.headerHome} accessibilityRole="button" accessibilityLabel={t('passenger.nav.goMap')} onPress={() => navigation.navigate('Map')}>
              <ESakayLogo compact roleLabel={width >= 480 ? t('passenger.nav.passenger') : undefined} color={colors.ink} />
            </TouchableOpacity>
          ),
          headerRight: () => renderRight(false),
        })}
      >
        <Tab.Screen
          name="Map"
          component={PassengerHomeScreen}
          options={({ navigation }) => ({
            title: t('passenger.nav.map'),
            tabBarIcon: ({ color, focused }) => <Ionicons name={focused ? 'map' : 'map-outline'} size={21} color={color} />,
            ...(!rail ? {
              headerTransparent: true,
              headerStyle: styles.headerTransparent,
              headerTitle: () => (
                <TouchableOpacity
                  style={styles.headerHome}
                  accessibilityRole="button"
                  accessibilityLabel={t('passenger.nav.goMap')}
                  onPress={() => navigation.navigate('Map')}
                >
                  <View style={[styles.brandPillGlass, { backgroundColor: colors.glassBg, borderColor: colors.glassBorder }, glassBackdrop(18) as object]}>
                    <ESakayLogo compact color={colors.ink} />
                  </View>
                </TouchableOpacity>
              ),
              headerRight: () => renderRight(true),
            } : {}),
          })}
        />
        <Tab.Screen
          name="Fares"
          component={FareScreen}
          options={{
            title: t('passenger.nav.fare'),
            tabBarIcon: ({ color, focused }) => <Ionicons name={focused ? 'calculator' : 'calculator-outline'} size={21} color={color} />,
          }}
        />
        <Tab.Screen
          name="Safety"
          component={SafetyScreen}
          options={{
            title: t('passenger.nav.safety'),
            tabBarIcon: ({ color, focused }) => <Ionicons name={focused ? 'shield-checkmark' : 'shield-checkmark-outline'} size={21} color={color} />,
          }}
        />
        <Tab.Screen
          name="More"
          component={MoreScreen}
          options={{
            title: t('passenger.nav.more'),
            tabBarIcon: ({ color }) => <Ionicons name="ellipsis-horizontal" size={21} color={color} />,
          }}
        />
      </Tab.Navigator>
      <ServiceAccountMenu
        open={accountOpen}
        onClose={() => setAccountOpen(false)}
        onProfile={() => stackNavigation.navigate('PassengerProfile')}
        onAbout={() => stackNavigation.navigate('PassengerAbout')}
        onSignIn={() => stackNavigation.navigate('Login')}
      />
      <PassengerNotices
        open={noticesOpen}
        onClose={() => setNoticesOpen(false)}
        onGuide={() => stackNavigation.navigate('PassengerTabs', { screen: 'Map', params: { showStopGuide: Date.now() } })}
      />
    </View>
  );
};

const DriverTabs = ({ navigation: stackNavigation }: any) => {
  const { colors } = useAppTheme();
  const tabOptions = useTabOptions();
  const [accountOpen, setAccountOpen] = useState(false);
  return (
    <View style={{ flex: 1, backgroundColor: colors.canvas }}>
      <Tab.Navigator
        safeAreaInsets={tabInsets}
        screenOptions={({ navigation }) => ({
          ...tabOptions,
          headerTitle: () => (
            <TouchableOpacity style={styles.headerHome} accessibilityRole="button" accessibilityLabel="Go to dashboard" onPress={() => navigation.navigate('Dashboard')}>
              <ESakayLogo compact roleLabel="Driver" color={colors.ink} />
            </TouchableOpacity>
          ),
          headerRight: () => (
            <View style={styles.headerActions}>
              <HeaderButton label="Open account menu" icon="person-outline" expanded={accountOpen} onPress={() => setAccountOpen(value => !value)} />
            </View>
          ),
        })}
      >
        <Tab.Screen
          name="Dashboard"
          component={DriverDashboardScreen}
          options={{
            title: 'Dashboard',
            tabBarIcon: ({ color, focused }) => <Ionicons name={focused ? 'grid' : 'grid-outline'} size={20} color={color} />,
          }}
        />
        <Tab.Screen
          name="Alerts"
          component={NotificationsScreen}
          options={{
            title: 'Alerts',
            tabBarIcon: ({ color, focused }) => <Ionicons name={focused ? 'notifications' : 'notifications-outline'} size={21} color={color} />,
          }}
        />
        <Tab.Screen
          name="Records"
          component={DriverRecordsScreen}
          options={{
            title: 'Records',
            tabBarIcon: ({ color, focused }) => <Ionicons name={focused ? 'document-text' : 'document-text-outline'} size={21} color={color} />,
          }}
        />
      </Tab.Navigator>
      <ServiceAccountMenu open={accountOpen} onClose={() => setAccountOpen(false)} onProfile={() => stackNavigation.navigate('DriverProfile')} />
      {!accountOpen && <RouteWarningBanner onOpen={() => stackNavigation.navigate('DriverTabs', { screen: 'Alerts' })} />}
    </View>
  );
};

const PassengerStack = () => {
  const { t } = useTranslation();
  const stackOptions = useStackScreenOptions();
  return (
  <PassengerJourneyProvider>
    <Stack.Navigator screenOptions={stackOptions}>
      <Stack.Screen name="PassengerTabs" component={PassengerTabs} options={{ headerShown: false }} />
      <Stack.Screen name="PassengerProfile" component={ProfileScreen} options={{ title: t('passenger.nav.profile') }} />
      <Stack.Screen name="PassengerDirectory" component={DirectoryScreen} options={{ title: t('passenger.nav.directory') }} />
      <Stack.Screen name="PassengerAbout" component={AboutScreen} options={{ title: t('passenger.nav.about') }} />
      <Stack.Screen name="PassengerWeather" component={WeatherScreen} options={{ title: t('passenger.nav.weather') }} />
      <Stack.Screen name="PassengerAssistant" component={HeroBotScreen} options={{ title: t('passenger.nav.assistant') }} />
    </Stack.Navigator>
  </PassengerJourneyProvider>
  );
};

const DriverStack = () => {
  const stackOptions = useStackScreenOptions();
  return (
    <RouteWarningsProvider driverOnly>
      <Stack.Navigator screenOptions={stackOptions}>
        <Stack.Screen name="DriverTabs" component={DriverTabs} options={{ headerShown: false }} />
        <Stack.Screen name="DriverProfile" component={ProfileScreen} options={{ title: 'Profile' }} />
      </Stack.Navigator>
    </RouteWarningsProvider>
  );
};

function AdminHeaderActions({
  onAlerts,
  onProfile,
  alertCount,
  activePanel,
}: {
  onAlerts: () => void;
  onProfile: () => void;
  alertCount: number;
  activePanel: AdminPanel;
}) {
  return <View style={styles.headerActions}>
    <HeaderButton label={`Violation alerts${alertCount ? `, ${alertCount} recent` : ''}`} icon="notifications-outline"
      expanded={activePanel === 'alerts'} count={alertCount} onPress={onAlerts} />
    <HeaderButton label="Open supervisor profile" icon="person-outline" expanded={activePanel === 'profile'} onPress={onProfile} />
  </View>;
}

const AdminTabs = ({ navigation: stackNavigation }: any) => {
  const { colors } = useAppTheme();
  const tabOptions = useTabOptions();
  const { warnings } = useRouteWarnings();
  const recentRouteWarnings = warnings.filter(warning => Date.now() - Date.parse(warning.created_at) <= 86400000).length;
  const [alertCount, setAlertCount] = useState(0);
  const [notice, setNotice] = useState('');
  const [activePanel, setActivePanel] = useState<AdminPanel>(null);
  useEffect(() => {
    let active = true;
    let pending = false;
    let refreshAgain = false;
    let previousCount: number | null = null;
    const loadAlertCount = async () => {
      if (!active) return;
      if (pending) { refreshAgain = true; return; }
      pending = true;
      try {
        const total = await loadRecentAdminViolationCount();
        if (!active) return;
        if (previousCount !== null && total > previousCount) {
          const added = total - previousCount;
          setNotice(`${added} new driver violation${added === 1 ? '' : 's'} recorded`);
        }
        previousCount = total;
        setAlertCount(total);
      } catch {
        if (active) setNotice('Alert count unavailable.');
      } finally {
        pending = false;
        if (refreshAgain) { refreshAgain = false; void loadAlertCount(); }
      }
    };
    void loadAlertCount();
    const timer = setInterval(() => void loadAlertCount(), 15000);
    const channel = supabase
      .channel('admin-header-violations')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'speed_events' }, () => void loadAlertCount())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'trip_violations' }, () => void loadAlertCount())
      .subscribe();
    return () => {
      active = false;
      clearInterval(timer);
      void supabase.removeChannel(channel);
    };
  }, []);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(''), 6500);
    return () => clearTimeout(timer);
  }, [notice]);
  return (
    <View style={{ flex: 1, backgroundColor: colors.canvas }}>
      <Tab.Navigator
        safeAreaInsets={tabInsets}
        screenOptions={({ navigation }) => ({
          ...tabOptions,
          headerRight: () => (
            <AdminHeaderActions
              alertCount={alertCount + recentRouteWarnings}
              activePanel={activePanel}
              onAlerts={() => setActivePanel((open) => (open === 'alerts' ? null : 'alerts'))}
              onProfile={() => setActivePanel((open) => (open === 'profile' ? null : 'profile'))}
            />
          ),
          headerTitle: () => (
            <TouchableOpacity style={styles.headerHome} accessibilityRole="button" accessibilityLabel="Go to Fleet" onPress={() => navigation.navigate('Fleet')}>
              <ESakayLogo compact roleLabel="Supervisor" color={colors.ink} />
            </TouchableOpacity>
          ),
        })}
      >
        <Tab.Screen
          name="Fleet"
          component={SupervisorDashboardScreen}
          options={{
            title: 'Fleet',
            tabBarIcon: ({ color, focused }) => <Ionicons name={focused ? 'location' : 'location-outline'} size={21} color={color} />,
          }}
        />
        <Tab.Screen
          name="Drivers"
          component={AdminDriversScreen}
          options={{
            title: 'Drivers',
            tabBarIcon: ({ color, focused }) => <Ionicons name={focused ? 'people' : 'people-outline'} size={21} color={color} />,
          }}
        />
        <Tab.Screen
          name="Units"
          component={AdminUnitsScreen}
          options={{
            title: 'Units',
            tabBarIcon: ({ color, focused }) => <Ionicons name={focused ? 'bus' : 'bus-outline'} size={21} color={color} />,
          }}
        />
        <Tab.Screen
          name="Reports"
          component={AdminReportsScreen}
          options={{
            title: 'Reports',
            tabBarIcon: ({ color, focused }) => <Ionicons name={focused ? 'document-text' : 'document-text-outline'} size={21} color={color} />,
          }}
        />
      </Tab.Navigator>
      {!!notice && !activePanel && (
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel={`${notice}. Open violation alerts`}
          onPress={() => {
            setNotice('');
            setActivePanel('alerts');
          }}
          style={{
            position: 'absolute',
            top: 68,
            right: 16,
            maxWidth: 320,
            zIndex: 20,
            flexDirection: 'row',
            alignItems: 'center',
            gap: 9,
            backgroundColor: Colors.primaryRed,
            borderRadius: 10,
            paddingHorizontal: 14,
            paddingVertical: 10,
            elevation: 5,
          }}
        >
          <Ionicons name="alert-circle" size={19} color="#FFFFFF" />
          <Text style={{ color: '#FFFFFF', fontSize: 12, fontWeight: '700', flex: 1 }}>{notice}</Text>
        </TouchableOpacity>
      )}
      {!activePanel && <RouteWarningBanner onOpen={() => setActivePanel('alerts')} />}
      <AdminHeaderPopover panel={activePanel} onClose={() => setActivePanel(null)} onManageProfile={() => stackNavigation.navigate('AdminProfile')} />
    </View>
  );
};

const AdminStack = () => {
  const stackOptions = useStackScreenOptions();
  return (
    <RouteWarningsProvider>
      <Stack.Navigator screenOptions={stackOptions}>
        <Stack.Screen name="AdminTabs" component={AdminTabs} options={{ headerShown: false }} />
        <Stack.Screen name="AdminProfile" component={ProfileScreen} options={{ title: 'Profile' }} />
      </Stack.Navigator>
    </RouteWarningsProvider>
  );
};

export const AppNavigator = () => {
  const { user, role, status, isAdmin, loading, authError, emailToVerify, refreshProfile, signOut } = useAuth();

  useEffect(() => {
    if (user?.id && status === 'approved') {
      void registerForPushNotificationsAsync();
    }
  }, [user?.id, status]);

  if (emailToVerify) {
    return <VerifyEmailScreen key={emailToVerify.id} address={emailToVerify} refreshProfile={refreshProfile} signOut={signOut} />;
  }

  if (authError) {
    return (
      <AuthPage title="Check your account">
        <View style={Platform.OS === 'web' && authStyles.form}>
          <AuthNotice message={authError} error />
          <AuthAction label="Retry" onPress={() => { void refreshProfile(); }} />
          <AuthLink label="Return to sign in" onPress={() => { void signOut(); }} />
        </View>
      </AuthPage>
    );
  }

  if (loading) {
    return <ScreenSkeleton preset="dashboard" />;
  }

  return (
    <Stack.Navigator screenOptions={{ headerShown: false }}>
      {!user ? (
        <>
          <Stack.Screen name="PassengerApp" component={PassengerStack} />
          <Stack.Screen name="Login" component={LoginScreen} />
          <Stack.Screen name="Register" component={RegisterScreen} />
          <Stack.Screen name="ForgotPassword" component={ForgotPasswordScreen} />
        </>
      ) : status !== 'approved' ? (
        <Stack.Screen name="PendingApproval" component={PendingApprovalScreen} />
      ) : isAdmin ? (
        <Stack.Screen navigationKey={user.id} name="AdminApp" component={AdminStack} />
      ) : role === 'driver' ? (
        <Stack.Screen navigationKey={user.id} name="DriverApp" component={DriverStack} />
      ) : (
        <Stack.Screen name="PassengerApp" component={PassengerStack} />
      )}
    </Stack.Navigator>
  );
};
