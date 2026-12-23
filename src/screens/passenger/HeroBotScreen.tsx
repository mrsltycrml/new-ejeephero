import { useTranslation } from 'react-i18next';
import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Linking,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../contexts/AuthContext';
import { passengerStyles as s } from '../../components/PassengerUI';
import { Colors } from '../../constants/theme';
import { PRIVACY_POLICY_URL } from '../../constants/legalUrls';
import { recordDiagnosticEvent } from '../../services/diagnosticsService';

type Message = { role: 'user' | 'assistant'; content: string };

const AI_CONSENT_KEY = 'esakay:ai-assistant-consent:v1';

export default function HeroBotScreen({ navigation }: { navigation?: any }) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const insets = useSafeAreaInsets();
  const chat = useRef<React.ElementRef<typeof ScrollView>>(null);
  const [showSuggestions, setShowSuggestions] = useState(true);
  const [aiConsent, setAiConsent] = useState(false);
  const [reportedIndexes, setReportedIndexes] = useState<number[]>([]);
  const SUGGESTIONS = [
    t('passenger.assistant.board'),
    t('passenger.assistant.hours'),
    t('passenger.assistant.student'),
    t('passenger.assistant.stops'),
    t('passenger.assistant.sos'),
  ];
  const [messages, setMessages] = useState<Message[]>([
    {
      role: 'assistant',
      content: t('passenger.assistant.intro'),
    },
  ]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let active = true;
    void AsyncStorage.getItem(AI_CONSENT_KEY)
      .then(val => {
        if (active && val === '1') setAiConsent(true);
      })
      .catch(() => {});
    return () => { active = false; };
  }, []);

  const acceptAiConsent = () => {
    setAiConsent(true);
    void AsyncStorage.setItem(AI_CONSENT_KEY, '1').catch(() => {});
  };

  const reportReply = (index: number, content: string) => {
    if (reportedIndexes.includes(index)) return;
    setReportedIndexes(prev => [...prev, index]);
    if (user?.id) {
      void recordDiagnosticEvent('failed_message_delivery', 'ai_reply_reported', {
        excerpt: content.slice(0, 300),
      });
    }
  };

  const canChat = Boolean(user?.id) && aiConsent;

  const sendMessage = async (textToSend?: any) => {
    const messageContent = typeof textToSend === 'string' ? textToSend : input;
    if (!messageContent.trim() || loading || !canChat) return;

    const userMsg: Message = { role: 'user', content: messageContent };
    setMessages((prev) => [...prev, userMsg]);
    if (typeof textToSend !== 'string') {
      setInput('');
    }
    setShowSuggestions(false);
    setLoading(true);

    try {
      const { data, error } = await supabase.functions.invoke('herobot-chat', {
        body: { message: userMsg.content, history: messages.slice(-10) },
      });
      if (error) throw error;
      if (!data.reply) throw new Error('No reply received from ejeepherobot.');

      setMessages((prev) => [...prev, { role: 'assistant', content: data.reply }]);
    } catch {
      setMessages((prev) => [
        ...prev,
        { role: 'assistant', content: t('passenger.assistant.unavailable') },
      ]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <KeyboardAvoidingView style={s.screen} behavior={Platform.OS === 'ios' ? 'padding' : 'height'} keyboardVerticalOffset={Platform.OS === 'ios' ? 90 : 0}>
      <ScrollView ref={chat} style={{ flex: 1 }} contentContainerStyle={[s.content, styles.column]}
        keyboardShouldPersistTaps="always" automaticallyAdjustKeyboardInsets
        onContentSizeChange={() => { if (messages.length > 1 && !showSuggestions) chat.current?.scrollToEnd({ animated: false }); }}>
        {!user?.id && (
          <View style={[s.section, styles.noticeCard]}>
            <Text accessibilityRole="header" style={s.sectionTitle}>{t('passenger.legal.aiGuestTitle')}</Text>
            <Text style={s.muted}>{t('passenger.legal.aiGuestBody')}</Text>
            <TouchableOpacity accessibilityRole="button" onPress={() => navigation?.navigate?.('Login')} style={s.button}>
              <Ionicons aria-hidden name="log-in-outline" size={18} color={Colors.white} />
              <Text style={s.buttonText}>{t('passenger.safety.signInCta')}</Text>
            </TouchableOpacity>
          </View>
        )}

        {!!user?.id && !aiConsent && (
          <View style={[s.section, styles.noticeCard]}>
            <Text accessibilityRole="header" style={s.sectionTitle}>{t('passenger.legal.aiConsentTitle')}</Text>
            <Text style={s.muted}>{t('passenger.legal.aiConsentBody')}</Text>
            <TouchableOpacity accessibilityRole="link" onPress={() => void Linking.openURL(PRIVACY_POLICY_URL)} style={styles.policyLink}>
              <Text style={s.link}>{t('passenger.legal.privacyPolicy')}</Text>
              <Ionicons aria-hidden name="open-outline" size={15} color={Colors.brandGreen} />
            </TouchableOpacity>
            <TouchableOpacity accessibilityRole="button" onPress={acceptAiConsent} style={s.button}>
              <Ionicons aria-hidden name="checkmark-circle-outline" size={18} color={Colors.white} />
              <Text style={s.buttonText}>{t('passenger.legal.aiConsentAccept')}</Text>
            </TouchableOpacity>
          </View>
        )}

        {messages.map((msg, index) => {
          const outgoing = msg.role === 'user';
          const isGeneratedReply = !outgoing && index > 0;
          const reported = reportedIndexes.includes(index);
          return (
            <View key={index} style={[styles.bubble, outgoing ? styles.outgoing : styles.incoming]}>
              <Text style={[s.label, outgoing ? styles.light : styles.sender]}>{outgoing ? t('passenger.assistant.you') : t('passenger.nav.assistant')}</Text>
              <Text selectable style={[s.body, outgoing && styles.light]}>{msg.content}</Text>
              {isGeneratedReply && (
                <TouchableOpacity
                  accessibilityRole="button"
                  disabled={reported}
                  onPress={() => reportReply(index, msg.content)}
                  style={styles.reportBtn}
                >
                  <Ionicons aria-hidden name={reported ? 'checkmark-circle-outline' : 'flag-outline'} size={14} color={reported ? Colors.brandGreen : Colors.subtleGray} />
                  <Text style={[styles.reportText, reported && { color: Colors.brandGreen }]}>
                    {t(reported ? 'passenger.legal.replyReported' : 'passenger.legal.reportReply')}
                  </Text>
                </TouchableOpacity>
              )}
            </View>
          );
        })}
        {loading && <View style={styles.status}>
          <ActivityIndicator size="small" color={Colors.brandGreen} />
          <Text accessibilityLiveRegion="polite" style={s.muted}>{t('passenger.assistant.waiting')}</Text>
        </View>}
        {canChat && showSuggestions && <View style={s.section}>
          <Text accessibilityRole="header" style={s.sectionTitle}>{t('passenger.assistant.suggestions')}</Text>
          {SUGGESTIONS.map(question => (
            <TouchableOpacity key={question} accessibilityRole="button" onPress={() => void sendMessage(question)} disabled={loading} style={styles.question}>
              <Text style={[s.link, { flex: 1 }]}>{question}</Text>
              <Ionicons aria-hidden name="arrow-forward" size={18} color={Colors.brandGreen} />
            </TouchableOpacity>
          ))}
        </View>}
      </ScrollView>

      <View style={[styles.composer, { paddingBottom: Math.max(12, insets.bottom + 8) }]}>
        <View style={styles.controls}>
          {canChat && messages.length > 1 && <TouchableOpacity accessibilityRole="button" accessibilityLabel={t('passenger.assistant.suggestions')}
            accessibilityState={{ expanded: showSuggestions, disabled: loading }} disabled={loading} style={styles.iconButton}
            onPress={() => { setShowSuggestions(!showSuggestions); if (!showSuggestions) requestAnimationFrame(() => chat.current?.scrollToEnd({ animated: false })); }}>
            <Ionicons aria-hidden name="help-circle-outline" size={24} color={Colors.brandGreen} />
          </TouchableOpacity>}
          <TextInput style={[s.input, { flex: 1, minWidth: 0 }, !canChat && { opacity: 0.6 }]} editable={canChat} value={input} onChangeText={setInput} placeholder={t('passenger.assistant.ask')} placeholderTextColor={Colors.subtleGray}
            onSubmitEditing={() => void sendMessage()} returnKeyType="send" accessibilityLabel={t('passenger.assistant.message')} maxLength={2000} />
          <TouchableOpacity accessibilityRole="button" accessibilityLabel={t('passenger.assistant.send')} accessibilityState={{ disabled: loading || !input.trim() || !canChat }}
            style={[styles.iconButton, styles.send, (loading || !input.trim() || !canChat) && { opacity: 0.5 }]} onPress={() => void sendMessage()} disabled={loading || !input.trim() || !canChat}>
            <Ionicons aria-hidden name="arrow-up" size={22} color={Colors.white} />
          </TouchableOpacity>
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  column: { maxWidth: 640, gap: 12 },
  noticeCard: { borderLeftWidth: 4, borderLeftColor: Colors.action },
  policyLink: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', minHeight: 36 },
  bubble: { gap: 6, padding: 15, maxWidth: '94%', borderRadius: 16 },
  incoming: { alignSelf: 'flex-start', backgroundColor: Colors.paper, borderWidth: 1, borderColor: Colors.border },
  outgoing: { alignSelf: 'flex-end', backgroundColor: Colors.midnight },
  sender: { color: Colors.brandGreen },
  light: { color: Colors.onDark },
  reportBtn: { flexDirection: 'row', alignItems: 'center', gap: 5, alignSelf: 'flex-start', paddingTop: 6, minHeight: 28 },
  reportText: { fontSize: 12, fontWeight: '600', color: Colors.subtleGray },
  status: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  question: { flexDirection: 'row', gap: 12, alignItems: 'center', minHeight: 48, paddingVertical: 8, borderTopWidth: 1, borderColor: Colors.border },
  composer: { backgroundColor: Colors.paper, borderTopWidth: 1, borderColor: Colors.border, paddingTop: 12 },
  controls: { flexDirection: 'row', alignItems: 'center', gap: 8, width: '100%', maxWidth: 640, paddingHorizontal: 16, alignSelf: 'center' },
  iconButton: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  send: { backgroundColor: Colors.action, borderRadius: 14 },
});
