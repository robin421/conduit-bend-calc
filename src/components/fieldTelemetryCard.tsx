import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import type { FeasibilityResult } from '../calculators/feasibility/feasibility';
import { useI18n } from '../i18n';
import { normalizeToolName } from '../lib/analytics';
import { showAppToast } from '../lib/appToast';
import { copyToClipboard } from '../lib/clipboard';
import { trackGrowthEvent } from '../lib/growth';
import {
  scheduleWorkbenchReviewCheck,
  useReviewModalGuard,
} from '../lib/inAppReview';
import type { UnitSystem } from '../lib/units';
import { useTheme } from '../theme';
import FeasibilityPanel from './feasibilityPanel';
import TapeRulerHint from './tapeRulerHint';
import { CheckIcon, CloseIcon, CopyIcon, HistoryIcon } from './toolIcons';

export interface TelemetryMetric {
  label: string;
  value?: string;
  unit?: string;
  accent?: boolean;
}

export interface TelemetryMarkItem {
  tag: string;
  value: string;
  accent?: boolean;
}

interface FieldTelemetryCardProps {
  heroLabel: string;
  heroValue?: string;
  heroUnit?: string;
  /** 可选副值（如 `= 1'` 或 `from end`） */
  heroSubvalue?: string;
  /** 右侧 1–2 个紧凑次要读数（如 SHRINK / MULT / TAKE-UP） */
  secondary?: readonly TelemetryMetric[];
  /** 可行性状态（有值时展示绿色/琥珀/红色状态徽章；紧/不可行可点开详情弹窗） */
  feasibility?: FeasibilityResult | null;
  isPro?: boolean;
  unit?: UnitSystem;
  onUnlockProFeasibility?: () => void;
  /** 底部附加行：绝对刻度 M1 / M2 + 卷尺 1/16" 指示条 */
  marksRow?: readonly TelemetryMarkItem[];
  /** 用于微型 1/16" 卷尺刻度条的基准英寸数 */
  rulerInches?: number | null;
  /** 一键复制文本 */
  copyText?: string | null;
  /** 手动保存到历史（触发 save_trigger: 'manual'） */
  onSaveHistory?: (() => void) | null;
  toolName: string;
  /** 空态提示 */
  emptyHint?: string;
}

/**
 * 顶部高对比工地遥测读数卡（完全对照 Stitch 方案 A 深蓝仪表 / 方案 C 炭蓝 OLED）：
 * - 主数字单行永不折行（adjustsFontSizeToFit），等宽数字；
 * - 集成可行性徽章 + 复制按钮 + 微型 1/16" 卷尺刻度条，免除多张冗余大卡。
 */
export default function FieldTelemetryCard({
  heroLabel,
  heroValue,
  heroUnit,
  heroSubvalue,
  secondary = [],
  feasibility,
  isPro = false,
  unit = 'fractional',
  onUnlockProFeasibility,
  marksRow = [],
  rulerInches,
  copyText,
  onSaveHistory,
  toolName,
  emptyHint,
}: FieldTelemetryCardProps) {
  const theme = useTheme();
  const { t } = useI18n();
  const [copied, setCopied] = useState(false);
  const [savedManual, setSavedManual] = useState(false);
  const [detailOpen, setDetailOpen] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useReviewModalGuard(detailOpen);

  useEffect(() => () => {
    if (timerRef.current) clearTimeout(timerRef.current);
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
  }, []);

  useEffect(() => {
    setCopied(false);
    setSavedManual(false);
  }, [copyText]);

  const handleManualSave = useCallback(() => {
    if (!onSaveHistory) return;
    onSaveHistory();
    setSavedManual(true);
    showAppToast(t('history.savedToast'));
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(() => setSavedManual(false), 1800);
  }, [onSaveHistory, t]);

  const handleCopy = useCallback(async () => {
    if (!copyText) return;
    const ok = await copyToClipboard(copyText, { source: 'calculator', toolName });
    if (ok) {
      setCopied(true);
      showAppToast(t('common.copied'));
      scheduleWorkbenchReviewCheck('copy_result', 1200);
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => setCopied(false), 1800);
    } else {
      showAppToast(t('common.copyFailed'));
    }
  }, [copyText, t, toolName]);

  const heroEmpty = !heroValue;
  const c = theme.colors;

  const badgeColors =
    feasibility?.status === 'impossible'
      ? { bg: c.impossibleBg, border: c.impossibleBorder, text: c.impossibleText, label: t('workbench.impossibleBadge') }
      : feasibility?.status === 'tight'
        ? { bg: c.tightBg, border: c.tightBorder, text: c.tightText, label: t('workbench.tightBadge') }
        : feasibility?.status === 'feasible'
          ? { bg: c.feasibleBg, border: c.feasibleBorder, text: c.feasibleText, label: t('workbench.feasibleBadge') }
          : null;

  const showBottomBar =
    !heroEmpty && (marksRow.length > 0 || (unit === 'fractional' && rulerInches != null));

  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: c.resultBackground,
          borderColor: theme.scheme === 'dark' ? c.border : 'rgba(255,255,255,0.12)',
          borderRadius: theme.radius + 2,
        },
      ]}
    >
      <View style={styles.topSection}>
        {/* 左侧主读数区 */}
        <View style={styles.heroCol}>
          <View style={styles.heroLabelRow}>
            <Text numberOfLines={1} style={[styles.microLabel, { color: c.resultLabel }]}>
              {heroLabel}
            </Text>
            {badgeColors ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  if (feasibility && (feasibility.status !== 'feasible' || isPro)) {
                    trackGrowthEvent('feasibility_badge_tapped', {
                      tool_name: normalizeToolName(toolName),
                      outcome: feasibility.status,
                    });
                    setDetailOpen(true);
                  }
                }}
                style={[
                  styles.statusBadge,
                  {
                    backgroundColor: badgeColors.bg,
                    borderColor: badgeColors.border,
                  },
                ]}
              >
                <Text numberOfLines={1} style={[styles.statusText, { color: badgeColors.text }]}>
                  {badgeColors.label}
                </Text>
              </Pressable>
            ) : null}
          </View>

          <View style={styles.heroValueRow}>
            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.68}
              style={[
                styles.heroValue,
                { color: theme.scheme === 'dark' ? c.accent : c.resultText },
              ]}
            >
              {heroEmpty ? '—' : `${heroValue}${heroUnit ? (heroUnit === '"' || heroUnit === '°' ? heroUnit : ` ${heroUnit}`) : ''}`}
            </Text>
            {!heroEmpty && heroSubvalue ? (
              <Text numberOfLines={1} style={[styles.heroSub, { color: c.resultLabel }]}>
                {heroSubvalue}
              </Text>
            ) : null}
          </View>

          {heroEmpty && emptyHint ? (
            <Text numberOfLines={1} style={[styles.emptyHint, { color: c.resultLabel }]}>
              {emptyHint}
            </Text>
          ) : null}
        </View>

        {/* 右侧次要读数 + 一键复制 */}
        <View style={styles.rightCol}>
          <View style={styles.rightTopRow}>
            {secondary[0] ? (
              <View style={styles.secItem}>
                <Text numberOfLines={1} style={[styles.secLabel, { color: c.resultLabel }]}>
                  {secondary[0].label}
                </Text>
                <Text
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.75}
                  style={[
                    styles.secVal,
                    { color: secondary[0].accent !== false ? c.accent : c.resultText },
                  ]}
                >
                  {secondary[0].value
                    ? `${secondary[0].value}${secondary[0].unit ? (secondary[0].unit === '"' || secondary[0].unit === '°' ? secondary[0].unit : ` ${secondary[0].unit}`) : ''}`
                    : '—'}
                </Text>
              </View>
            ) : null}

            {onSaveHistory ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('history.saveManualA11y')}
                disabled={!copyText}
                onPress={handleManualSave}
                hitSlop={8}
                style={({ pressed }) => [
                  styles.copyBtn,
                  { opacity: !copyText ? 0.3 : pressed ? 0.7 : 0.9 },
                ]}
              >
                {savedManual ? (
                  <CheckIcon size={16} color={c.feasibleText} />
                ) : (
                  <HistoryIcon size={15} color={c.resultLabel} />
                )}
              </Pressable>
            ) : null}

            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('common.copy')}
              disabled={!copyText}
              onPress={() => {
                void handleCopy();
              }}
              hitSlop={8}
              style={({ pressed }) => [
                styles.copyBtn,
                { opacity: !copyText ? 0.3 : pressed ? 0.7 : 0.9 },
              ]}
            >
              {copied ? (
                <CheckIcon size={16} color={c.feasibleText} />
              ) : (
                <CopyIcon size={16} color={c.resultLabel} />
              )}
            </Pressable>
          </View>

          {secondary[1] ? (
            <View style={styles.secRowInline}>
              <Text numberOfLines={1} style={[styles.secLabel, { color: c.resultLabel }]}>
                {secondary[1].label}
              </Text>
              <Text
                numberOfLines={1}
                style={[styles.secValSmall, { color: c.resultText }]}
              >
                {secondary[1].value
                  ? `${secondary[1].value}${secondary[1].unit ? (secondary[1].unit === '"' || secondary[1].unit === '°' ? secondary[1].unit : ` ${secondary[1].unit}`) : ''}`
                  : '—'}
              </Text>
            </View>
          ) : null}
        </View>
      </View>

      {/* 下半行：M1/M2 绝对刻度 + 1/16" 微型卷尺直读条 */}
      {showBottomBar ? (
        <View style={styles.bottomBar}>
          <View style={styles.marksWrap}>
            {marksRow.map((m, i) => (
              <View key={`${m.tag}-${i}`} style={styles.markInline}>
                <Text style={[styles.markTag, { color: c.resultLabel }]}>{m.tag}</Text>
                <Text
                  numberOfLines={1}
                  style={[
                    styles.markVal,
                    { color: m.accent ? c.accent : c.resultText },
                  ]}
                >
                  {m.value}
                </Text>
              </View>
            ))}
          </View>
          {unit === 'fractional' && rulerInches != null ? (
            <TapeRulerHint inches={rulerInches} width={118} height={22} />
          ) : null}
        </View>
      ) : null}

      {/* 可行性详情弹窗（仅用户点击状态徽章时弹出，不挤占工作台首屏） */}
      {feasibility ? (
        <Modal
          visible={detailOpen}
          transparent
          animationType="fade"
          onRequestClose={() => setDetailOpen(false)}
          statusBarTranslucent
        >
          <View style={styles.modalOverlay}>
            <Pressable
              style={StyleSheet.absoluteFillObject}
              onPress={() => setDetailOpen(false)}
            />
            <View
              style={[
                styles.modalCard,
                { backgroundColor: c.card, borderColor: c.border },
              ]}
            >
              <View style={styles.modalHeader}>
                <Text style={{ color: c.textPrimary, fontSize: 16, fontWeight: '700' }}>
                  {badgeColors?.label}
                </Text>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setDetailOpen(false)}
                  hitSlop={8}
                  style={styles.closeBtn}
                >
                  <CloseIcon size={18} color={c.textSecondary} />
                </Pressable>
              </View>
              <FeasibilityPanel
                result={feasibility}
                isPro={isPro}
                unit={unit}
                onCheckFeasibility={() => {
                  setDetailOpen(false);
                  onUnlockProFeasibility?.();
                }}
              />
            </View>
          </View>
        </Modal>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderWidth: 1,
    paddingHorizontal: 13,
    paddingVertical: 10,
  },
  topSection: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 10,
  },
  heroCol: {
    flex: 1.25,
    minWidth: 0,
  },
  heroLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexWrap: 'nowrap',
  },
  microLabel: {
    fontSize: 10.5,
    fontWeight: '700',
    letterSpacing: 0.7,
    flexShrink: 1,
  },
  statusBadge: {
    borderWidth: 1,
    borderRadius: 4,
    paddingHorizontal: 5,
    paddingVertical: 1,
    flexShrink: 0,
  },
  statusText: {
    fontSize: 10,
    fontWeight: '700',
  },
  heroValueRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 6,
    marginTop: 2,
  },
  heroValue: {
    fontSize: 30,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
    includeFontPadding: false,
    flexShrink: 1,
  },
  heroSub: {
    fontSize: 12,
    fontWeight: '500',
    fontVariant: ['tabular-nums'],
    flexShrink: 0,
  },
  emptyHint: {
    fontSize: 11.5,
    marginTop: 2,
  },
  rightCol: {
    flex: 0.95,
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: 4,
    minWidth: 0,
  },
  rightTopRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
  },
  secItem: {
    alignItems: 'flex-end',
    minWidth: 0,
  },
  secLabel: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.6,
  },
  secVal: {
    fontSize: 17,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
    includeFontPadding: false,
    marginTop: 1,
  },
  secRowInline: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 6,
  },
  secValSmall: {
    fontSize: 13.5,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
    includeFontPadding: false,
  },
  copyBtn: {
    width: 28,
    height: 28,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.06)',
  },
  bottomBar: {
    marginTop: 8,
    paddingTop: 7,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(255,255,255,0.16)',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  marksWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
    flexWrap: 'wrap',
  },
  markInline: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 4,
  },
  markTag: {
    fontSize: 11,
    fontWeight: '700',
  },
  markVal: {
    fontSize: 13.5,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(8, 15, 26, 0.68)',
    justifyContent: 'center',
    padding: 18,
  },
  modalCard: {
    borderWidth: 1,
    borderRadius: 14,
    padding: 14,
    width: '100%',
    maxWidth: 460,
    alignSelf: 'center',
    gap: 10,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  closeBtn: {
    width: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
