import 'react-native-gesture-handler';
import './src/lib/webAlertPolyfill';
import './src/services/backgroundLocationTask';
import React, { useEffect, useMemo } from 'react';
import { DarkTheme, DefaultTheme, NavigationContainer } from '@react-navigation/native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { ClerkProvider } from '@clerk/clerk-expo';
import { AuthProvider } from './src/contexts/AuthContext';
import { LocationProvider } from './src/contexts/LocationContext';
import { NetworkProvider } from './src/contexts/NetworkContext';
import { ThemeProvider, useAppTheme } from './src/contexts/ThemeContext';
import { AppNavigator } from './src/navigation/AppNavigator';
import { initializeLanguage } from './src/locales/i18n';
import { clerkPublishableKey, clerkTokenCache, isClerkConfigured } from './src/lib/clerk';

function AppShell() {
  const { isDark, colors } = useAppTheme();
  const navigationTheme = useMemo(() => {
    const base = isDark ? DarkTheme : DefaultTheme;
    return {
      ...base,
      colors: {
        ...base.colors,
        primary: colors.action,
        background: colors.canvas,
        card: colors.paper,
        text: colors.ink,
        border: colors.border,
        notification: colors.primaryRed,
      },
    };
  }, [isDark, colors]);

  return (
    <NavigationContainer theme={navigationTheme} documentTitle={{ formatter: options => options?.title ?? 'eSAKAY' }}>
      <AppNavigator />
    </NavigationContainer>
  );
}

export default function App() {
  useEffect(() => {
    initializeLanguage().catch(console.error);
  }, []);

  const appTree = (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <ThemeProvider>
          <NetworkProvider>
            <AuthProvider>
              <LocationProvider>
                <AppShell />
              </LocationProvider>
            </AuthProvider>
          </NetworkProvider>
        </ThemeProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );

  if (isClerkConfigured) {
    return (
      <ClerkProvider publishableKey={clerkPublishableKey} tokenCache={clerkTokenCache}>
        {appTree}
      </ClerkProvider>
    );
  }

  return appTree;
}
