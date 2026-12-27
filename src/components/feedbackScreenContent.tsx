import { useMemo, useRef, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import appConfig from '../../app.json';
import {
  submitFeedbackTicket,
  validateFeedbackPayload,
} from '../../feedback-hub/clients/feedback-hub-rn';
import { useI18n } from '../i18n';
import { showAppToast } from '../lib/appToast';
import { FEEDBACK_PRODUCT } from '../lib/feedbackLink';
import {
  getFeedbackScreenCopy,
  type FeedbackCategory,
} from '../lib/feedbackScreenCopy';
import { trackGrowthEvent } from '../lib/growth';
import { useTheme } from '../theme';
import BigButton from './bigButton';
import Card from './card';
import StatusBadge from './statusBadge';

const CATEGORIES: readonly FeedbackCategory[] = ['bug', 'feature', 'formula', 'other'];

function resolveDiagnosticsOs(): string {
  if (Platform.OS === 'web') {
    return 'Web';
  }
  const raw = String(Platform.Version ?? '');
  const safe = /^\d+(\.\d+)*$/.test(raw) ? raw : 'unknown';
  if (Platform.OS === 'android') {
    return `Android API ${safe}`;
  }
  if (Platform.OS === 'ios') {
    return `iOS ${safe}`;
  }
  return Platform.OS;
}

export interface FeedbackScreenContentProps {
  onBack: () => void;
  contentMaxWidth?: number;
  contentPadding?: number;
}

/**
 * Shared feedback form + submission logic for Native and Web.
 * Uses design-system Card / BigButton / theme tokens (no iframe).
 */
export default function FeedbackScreenContent({
  onBack,
  contentMaxWidth = 640,
  contentPadding,
}: FeedbackScreenContentProps) {
  const theme = useTheme();
  const { lang } = useI18n();
  const insets = useSafeAreaInsets();
  const copy = useMemo(() => getFeedbackScreenCopy(lang), [lang]);

  const appVersion = appConfig.expo.version;
  const osLabel = useMemo(() => resolveDiagnosticsOs(), []);

  const [category, setCategory] = useState<FeedbackCategory>('bug');
  const [content, setContent] = useState('');
  const [email, setEmail] = useState('');
  const [validationError, setValidationError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submittedTicketId, setSubmittedTicketId] = useState<string | null | undefined>(undefined);
  const [focusedField, setFocusedField] = useState<'content' | 'email' | null>(null);
  const busyRef = useRef(false);

  const trimmedLength = content.trim().length;
  const isSubmitted = submittedTicketId !== undefined;
  const effectivePadding = contentPadding ?? theme.spacing.md;

  const handleSubmit = async () => {
    if (busyRef.current) return;

    const validation = validateFeedbackPayload({ category, content });
    if (!validation.valid) {
      if (validation.error === 'invalid_category') {
        setValidationError(copy.errorInvalidCategory);
      } else {
        setValidationError(copy.contentPlaceholder);
      }
      return;
    }

    setValidationError(null);
    setSubmitError(null);
    busyRef.current = true;
    setSubmitting(true);

    try {
      const result = await submitFeedbackTicket({
        pkg: FEEDBACK_PRODUCT,
        ver: appVersion,
        os: osLabel,
        lang,
        category,
        content,
        email,
      });

      if (result.ok) {
        trackGrowthEvent('feedback_submitted', { source: category });
        const toastMessage = result.ticketId
          ? `${copy.successTitle} (${result.ticketId})`
          : copy.successTitle;
        showAppToast(toastMessage);
        setSubmittedTicketId(result.ticketId ?? null);
        return;
      }

      trackGrowthEvent('feedback_submit_failed', { source: category });
      if (result.error === 'timeout') {
        setSubmitError(copy.submitErrorTimeout);
      } else if (result.error === 'network_error' || result.error === 'fetch_unavailable') {
        setSubmitError(copy.submitErrorNetwork);
      } else {
        setSubmitError(result.error || copy.submitErrorNetwork);
      }
    } finally {
      busyRef.current = false;
      setSubmitting(false);
    }
  };

  const handleResetForAnother = () => {
    setSubmittedTicketId(undefined);
    setContent('');
    setValidationError(null);
    setSubmitError(null);
  };

  return (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        style={styles.flex}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[
          styles.scrollContent,
          {
            maxWidth: contentMaxWidth,
            padding: effectivePadding,
            gap: theme.spacing.md,
          },
        ]}
      >
        {isSubmitted ? (
          <Card style={{ gap: theme.spacing.md }}>
            <StatusBadge label={copy.successTitle} tone="success" />

            <Text
              style={{
                color: theme.colors.textPrimary,
                fontSize: theme.fontSize.body,
                lineHeight: 22,
              }}
            >
              {copy.successBody}
            </Text>

            {submittedTicketId ? (
              <View
                style={[
                  styles.ticketBox,
                  {
                    backgroundColor: theme.colors.background,
                    borderColor: theme.colors.border,
                    borderRadius: theme.radius,
                    padding: theme.spacing.sm,
                  },
                ]}
              >
                <Text
                  style={{
                    color: theme.colors.textSecondary,
                    fontSize: theme.fontSize.secondary,
                  }}
                >
                  {copy.ticketIdLabel}
                </Text>
                <Text
                  selectable
                  style={[
                    styles.tabularText,
                    {
                      color: theme.colors.textPrimary,
                      fontSize: theme.fontSize.body,
                      fontWeight: theme.fontWeight.semibold,
                    },
                  ]}
                >
                  {submittedTicketId}
                </Text>
              </View>
            ) : null}

            <View style={{ gap: theme.spacing.sm }}>
              <BigButton title={copy.doneButton} variant="primary" onPress={onBack} />
              <BigButton
                title={copy.submitAnotherButton}
                variant="secondary"
                onPress={handleResetForAnother}
              />
            </View>
          </Card>
        ) : (
          <>
            <Text
              style={{
                color: theme.colors.textSecondary,
                fontSize: theme.fontSize.secondary,
                lineHeight: 20,
              }}
            >
              {copy.subtitle}
            </Text>

            <Card style={{ gap: theme.spacing.sm }}>
              <Text
                style={{
                  color: theme.colors.textPrimary,
                  fontSize: theme.fontSize.body,
                  fontWeight: theme.fontWeight.semibold,
                }}
              >
                {copy.categoryLabel}
              </Text>
              <View style={[styles.categoryGrid, { gap: theme.spacing.sm }]}>
                {CATEGORIES.map((item) => {
                  const selected = category === item;
                  return (
                    <Pressable
                      key={item}
                      accessibilityRole="radio"
                      accessibilityState={{ selected }}
                      onPress={() => setCategory(item)}
                      style={({ pressed }) => [
                        styles.categoryOption,
                        {
                          borderRadius: theme.radii.chip,
                          borderColor: selected
                            ? theme.colors.controlAccent
                            : theme.colors.chipBorder,
                          backgroundColor: selected
                            ? theme.colors.controlAccent
                            : theme.colors.chipBackground,
                          paddingHorizontal: theme.spacing.sm,
                          paddingVertical: theme.spacing.sm,
                          opacity: pressed && Platform.OS !== 'android' ? 0.9 : 1,
                        },
                      ]}
                    >
                      <Text
                        numberOfLines={1}
                        style={{
                          color: selected ? theme.colors.onControlAccent : theme.colors.textPrimary,
                          fontSize: theme.fontSize.secondary,
                          fontWeight: selected ? '700' : '600',
                        }}
                      >
                        {copy.categories[item]}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </Card>

            <Card style={{ gap: theme.spacing.sm }}>
              <View style={styles.labelRow}>
                <Text
                  style={{
                    color: theme.colors.textPrimary,
                    fontSize: theme.fontSize.body,
                    fontWeight: theme.fontWeight.semibold,
                  }}
                >
                  {copy.contentLabel}
                </Text>
                <Text
                  style={[
                    styles.tabularText,
                    {
                      color: theme.colors.textSecondary,
                      fontSize: theme.fontSize.secondary,
                    },
                  ]}
                >
                  {`${trimmedLength}`}
                </Text>
              </View>

              <TextInput
                multiline
                value={content}
                onFocus={() => setFocusedField('content')}
                onBlur={() => setFocusedField((f) => (f === 'content' ? null : f))}
                onChangeText={(text) => {
                  setContent(text);
                  if (validationError) setValidationError(null);
                  if (submitError) setSubmitError(null);
                }}
                placeholder={copy.contentPlaceholder}
                placeholderTextColor={theme.colors.textSecondary}
                textAlignVertical="top"
                editable={!submitting}
                accessibilityLabel={copy.contentLabel}
                style={[
                  styles.textArea,
                  {
                    color: theme.colors.textPrimary,
                    backgroundColor: theme.colors.background,
                    borderColor: validationError
                      ? theme.colors.error
                      : focusedField === 'content'
                        ? theme.colors.accent
                        : theme.colors.chipBorder,
                    borderWidth: validationError || focusedField === 'content' ? 1.5 : 1,
                    borderRadius: theme.radii.control,
                    fontSize: theme.fontSize.body,
                    padding: theme.spacing.sm,
                  },
                ]}
              />

              {validationError ? (
                <Text
                  accessibilityRole="alert"
                  style={{
                    color: theme.colors.error,
                    fontSize: theme.fontSize.secondary,
                    fontWeight: theme.fontWeight.medium,
                  }}
                >
                  {validationError}
                </Text>
              ) : null}
            </Card>

            <Card style={{ gap: theme.spacing.sm }}>
              <Text
                style={{
                  color: theme.colors.textPrimary,
                  fontSize: theme.fontSize.body,
                  fontWeight: theme.fontWeight.semibold,
                }}
              >
                {copy.emailLabel}
              </Text>
              <TextInput
                value={email}
                onFocus={() => setFocusedField('email')}
                onBlur={() => setFocusedField((f) => (f === 'email' ? null : f))}
                onChangeText={setEmail}
                placeholder={copy.emailPlaceholder}
                placeholderTextColor={theme.colors.textSecondary}
                keyboardType="email-address"
                autoCapitalize="none"
                autoCorrect={false}
                editable={!submitting}
                accessibilityLabel={copy.emailLabel}
                style={[
                  styles.singleInput,
                  {
                    color: theme.colors.textPrimary,
                    backgroundColor: theme.colors.background,
                    borderColor:
                      focusedField === 'email'
                        ? theme.colors.accent
                        : theme.colors.chipBorder,
                    borderWidth: focusedField === 'email' ? 1.5 : 1,
                    borderRadius: theme.radii.control,
                    fontSize: theme.fontSize.body,
                    paddingHorizontal: theme.spacing.sm,
                  },
                ]}
              />
            </Card>

            <Card style={{ gap: theme.spacing.xs }}>
              <Text
                style={{
                  color: theme.colors.textPrimary,
                  fontSize: theme.fontSize.secondary,
                  fontWeight: theme.fontWeight.semibold,
                }}
              >
                {copy.diagnosticsTitle}
              </Text>
              <View style={styles.diagRow}>
                <Text style={{ color: theme.colors.textSecondary, fontSize: theme.fontSize.secondary }}>
                  {copy.diagnosticsProduct}
                </Text>
                <Text
                  style={[
                    styles.tabularText,
                    { color: theme.colors.textPrimary, fontSize: theme.fontSize.secondary },
                  ]}
                >
                  {FEEDBACK_PRODUCT}
                </Text>
              </View>
              <View style={styles.diagRow}>
                <Text style={{ color: theme.colors.textSecondary, fontSize: theme.fontSize.secondary }}>
                  {copy.diagnosticsVersion}
                </Text>
                <Text
                  style={[
                    styles.tabularText,
                    { color: theme.colors.textPrimary, fontSize: theme.fontSize.secondary },
                  ]}
                >
                  {appVersion}
                </Text>
              </View>
              <View style={styles.diagRow}>
                <Text style={{ color: theme.colors.textSecondary, fontSize: theme.fontSize.secondary }}>
                  {copy.diagnosticsOs}
                </Text>
                <Text
                  style={[
                    styles.tabularText,
                    { color: theme.colors.textPrimary, fontSize: theme.fontSize.secondary },
                  ]}
                >
                  {osLabel}
                </Text>
              </View>
              <View style={styles.diagRow}>
                <Text style={{ color: theme.colors.textSecondary, fontSize: theme.fontSize.secondary }}>
                  {copy.diagnosticsLang}
                </Text>
                <Text
                  style={[
                    styles.tabularText,
                    { color: theme.colors.textPrimary, fontSize: theme.fontSize.secondary },
                  ]}
                >
                  {lang}
                </Text>
              </View>
              <Text
                style={{
                  color: theme.colors.textSecondary,
                  fontSize: theme.fontSize.secondary,
                  marginTop: theme.spacing.xs,
                  lineHeight: 18,
                }}
              >
                {copy.diagnosticsNote}
              </Text>
            </Card>

            {submitError ? (
              <Card
                style={{
                  borderColor: theme.colors.error,
                  gap: theme.spacing.sm,
                }}
              >
                <Text
                  accessibilityRole="alert"
                  style={{
                    color: theme.colors.error,
                    fontSize: theme.fontSize.body,
                    fontWeight: theme.fontWeight.semibold,
                  }}
                >
                  {copy.submitErrorTitle}
                </Text>
                <Text
                  style={{
                    color: theme.colors.textPrimary,
                    fontSize: theme.fontSize.secondary,
                    lineHeight: 20,
                  }}
                >
                  {submitError}
                </Text>
                <BigButton
                  title={copy.retryButton}
                  variant="secondary"
                  disabled={submitting}
                  onPress={() => {
                    void handleSubmit();
                  }}
                />
              </Card>
            ) : null}
          </>
        )}
      </ScrollView>
      {!isSubmitted ? (
        <View
          style={[
            styles.footer,
            {
              backgroundColor: theme.colors.card,
              borderTopColor: theme.colors.border,
              paddingHorizontal: effectivePadding,
              paddingTop: theme.spacing.sm,
              paddingBottom: Platform.OS === 'web' ? theme.spacing.sm : Math.max(insets.bottom, theme.spacing.sm),
            },
          ]}
        >
          <View style={[styles.footerInner, { maxWidth: contentMaxWidth, gap: theme.spacing.xs }]}>
            {validationError ? (
              <Text
                accessibilityRole="alert"
                style={{
                  color: theme.colors.error,
                  fontSize: theme.fontSize.secondary,
                  fontWeight: theme.fontWeight.medium,
                }}
              >
                {validationError}
              </Text>
            ) : null}
            <BigButton
              title={submitting ? copy.submittingButton : copy.submitButton}
              variant="accent"
              loading={submitting}
              disabled={submitting}
              onPress={() => {
                void handleSubmit();
              }}
            />
          </View>
        </View>
      ) : null}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  scrollContent: {
    width: '100%',
    alignSelf: 'center',
    paddingBottom: 32,
  },
  categoryGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  categoryOption: {
    minHeight: 44,
    minWidth: '47%',
    flexGrow: 1,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  labelRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  tabularText: {
    fontVariant: ['tabular-nums'],
  },
  textArea: {
    minHeight: 120,
    borderWidth: 1,
  },
  singleInput: {
    minHeight: 44,
    borderWidth: 1,
  },
  diagRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 2,
  },
  statusBadge: {
    alignSelf: 'flex-start',
  },
  ticketBox: {
    borderWidth: 1,
    gap: 4,
  },
  footer: {
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  footerInner: {
    width: '100%',
    alignSelf: 'center',
  },
});
