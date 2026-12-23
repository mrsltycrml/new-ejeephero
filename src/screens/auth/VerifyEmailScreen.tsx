import React, { useRef, useState } from 'react';
import { Platform, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { ClerkEmailAddress } from '../../contexts/AuthContext';
import { AuthAction, AuthField, AuthLink, AuthNotice, AuthPage, authStyles } from './AuthUI';

export default function VerifyEmailScreen({ address, refreshProfile, signOut }: {
  address: ClerkEmailAddress;
  refreshProfile: (refreshToken: boolean) => Promise<void>;
  signOut: () => Promise<void>;
}) {
  const { t } = useTranslation();
  const [sent, setSent] = useState(false);
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const pending = useRef(false);

  async function completeRequest(verify: boolean) {
    if (pending.current) return;
    setError('');
    if (verify && !/^\d{6}$/.test(code)) {
      setError(t('passenger.authSignup.codeRequired'));
      return;
    }
    pending.current = true;
    setLoading(true);
    try {
      if (verify) {
        const result = await address.attemptVerification({ code });
        if (result.verification?.status !== 'verified') {
          setError(t('passenger.authLogin.codeInvalid'));
          return;
        }
        await refreshProfile(true);
      } else {
        await address.prepareVerification({ strategy: 'email_code' });
        setCode('');
        setSent(true);
      }
    } catch {
      setError(t(verify ? 'passenger.authLogin.codeInvalid' : 'passenger.authSignup.sendCodeFailed'));
    } finally {
      pending.current = false;
      setLoading(false);
    }
  }

  return <AuthPage title={t('passenger.authSignup.verifyTitle')}>
    <View style={Platform.OS === 'web' && authStyles.form}>
      <AuthNotice message={t(sent ? 'passenger.authSignup.checkInbox' : 'passenger.authSignup.verificationNeeded', { email: address.emailAddress })} />
      <AuthNotice message={error} error />
      {sent && <AuthField label={t('passenger.authLogin.code')} style={authStyles.code} keyboardType="number-pad"
        textContentType="oneTimeCode" value={code} onChangeText={value => setCode(value.replace(/\D/g, '').slice(0, 6))} />}
      <AuthAction label={t(sent ? 'passenger.authSignup.verify' : 'passenger.authSignup.sendCode')}
        loading={loading} onPress={() => completeRequest(sent)} />
      {sent && <AuthLink label={t('passenger.authSignup.resend')} disabled={loading} onPress={() => void completeRequest(false)} />}
      <AuthLink label={t('passenger.authLogin.back')} disabled={loading} onPress={() => void signOut()} />
    </View>
  </AuthPage>;
}
