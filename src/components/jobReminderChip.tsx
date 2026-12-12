import { useIsFocused } from '@react-navigation/native';
import { useCallback, useEffect, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { useI18n } from '../i18n';
import { showAppToast } from '../lib/appToast';
import {
  cancelJobReminder,
  getJobReminderStatus,
  scheduleNextMorningReminder,
  subscribeJobReminderStatus,
  type JobReminderStatus,
} from '../lib/jobReminder';
import { useTheme } from '../theme';

interface JobReminderChipProps {
  route: string;
  summary?: string;
}

/**
 * Opt-in "Remind tomorrow 07:30 to continue run" toggle chip (Android only).
 * Never schedules or fires an alarm unless the user explicitly taps it.
 */
export default function JobReminderChip({ route, summary = '' }: JobReminderChipProps) {
  const theme = useTheme();
  const { t } = useI18n();
  const isFocused = useIsFocused();
  const [status, setStatus] = useState<JobReminderStatus>({
    enabled: false,
    triggerAtMs: null,
    route: null,
    summary: null,
  });
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (Platform.OS !== 'android') return undefined;
    return subscribeJobReminderStatus(setStatus);
  }, []);

  useEffect(() => {
    if (Platform.OS !== 'android' || !isFocused) return;
    void getJobReminderStatus();
  }, [isFocused]);

  const handleToggle = useCallback(async () => {
    if (busy || Platform.OS !== 'android') return;
    setBusy(true);
    try {
      if (status.enabled) {
        await cancelJobReminder();
        showAppToast(t('jobReminder.toastCleared'));
      } else {
        const res = await scheduleNextMorningReminder(route, summary);
        if (res.ok) {
          showAppToast(t('jobReminder.toastSet'));
        } else if (res.permissionDenied) {
          showAppToast(t('jobReminder.permissionDenied'));
        }
      }
    } finally {
      setBusy(false);
    }
  }, [busy, route, status.enabled, summary, t]);

  if (Platform.OS !== 'android') {
    return null;
  }

  const active = status.enabled;
  const c = theme.colors;

  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityState={{ checked: active }}
      onPress={() => {
        void handleToggle();
      }}
      style={({ pressed }) => [
        styles.chip,
        {
          backgroundColor: active
            ? theme.scheme === 'dark'
              ? 'rgba(244, 195, 23, 0.16)'
              : 'rgba(15, 43, 70, 0.08)'
            : c.chipBackground,
          borderColor: active
            ? theme.scheme === 'dark'
              ? c.accent
              : c.primary
            : c.chipBorder,
          opacity: pressed ? 0.78 : 1,
        },
      ]}
    >
      <View
        style={[
          styles.dot,
          {
            backgroundColor: active ? c.accent : c.textSecondary,
          },
        ]}
      />
      <Text
        numberOfLines={1}
        style={[
          styles.label,
          {
            color: active
              ? theme.scheme === 'dark'
                ? c.accent
                : c.primaryText
              : c.textSecondary,
            fontWeight: active ? '700' : '600',
          },
        ]}
      >
        {active ? t('jobReminder.chipOn') : t('jobReminder.chipOff')}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 8,
    minHeight: 36,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  label: {
    fontSize: 12.5,
  },
});
