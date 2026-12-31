import { useCallback, useEffect, useRef, useState } from 'react';
import {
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
import AnimatedModalOverlay from './animatedModalOverlay';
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
  alternativeLabel?: string;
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
  alternativeLabel,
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
      {/* 顶行：主标签 + 状态徽章（左） | 保存 + 复制按钮（右），彻底杜绝与右侧指标重叠 */}
      <View style={styles.headerRow}>
        <View style={styles.heroLabelRow}>
          <Text numberOfLines={1} style={[styles.microLabel, { color: c.resultLabel, fontFamily: theme.fonts.mono }]}>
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
              <Text numberOfLines={1} style={[styles.statusText, { color: badgeColors.text, fontFamily: theme.fonts.mono }]}>
                {badgeColors.label}
              </Text>
            </Pressable>
          ) : null}
        </View>

        <View style={styles.headerActions}>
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
                <CheckIcon size={15} color={c.feasibleText} />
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
              <CheckIcon size={15} color={c.feasibleText} />
            ) : (
              <CopyIcon size={15} color={c.resultLabel} />
            )}
          </Pressable>
        </View>
      </View>

      {/* 主读数行：左主读数 | 右次要指标（独享右侧宽度，长词条绝不挤压） */}
      <View style={styles.metricsRow}>
        <View style={styles.heroValueCol}>
          <View style={styles.heroValueRow}>
            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.68}
              style={[
                styles.heroValue,
                { color: theme.scheme === 'dark' ? c.accent : c.resultText, fontFamily: theme.fonts.mono },
              ]}
            >
              {heroEmpty ? '—' : `${heroValue}${heroUnit ? (heroUnit === '"' || heroUnit === '°' ? heroUnit : ` ${heroUnit}`) : ''}`}
            </Text>
            {!heroEmpty && heroSubvalue ? (
              <Text numberOfLines={1} style={[styles.heroSub, { color: c.resultLabel, fontFamily: theme.fonts.mono }]}>
                {heroSubvalue}
              </Text>
            ) : null}
          </View>

          {heroEmpty && emptyHint ? (
            <Text numberOfLines={1} style={[styles.emptyHint, { color: c.resultLabel, fontFamily: theme.fonts.sans }]}>
              {emptyHint}
            </Text>
          ) : null}
        </View>

        {secondary.length > 0 ? (
          <View style={styles.secondaryCol}>
            {secondary[0] ? (
              <View style={styles.secRowInline}>
                <Text numberOfLines={1} style={[styles.secLabel, { color: c.resultLabel, fontFamily: theme.fonts.mono }]}>
                  {secondary[0].label}
                </Text>
                <Text
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.78}
                  style={[
                    styles.secVal,
                    { color: secondary[0].accent !== false ? c.accent : c.resultText, fontFamily: theme.fonts.mono },
                  ]}
                >
                  {secondary[0].value
                    ? `${secondary[0].value}${secondary[0].unit ? (secondary[0].unit === '"' || secondary[0].unit === '°' ? secondary[0].unit : ` ${secondary[0].unit}`) : ''}`
                    : '—'}
                </Text>
              </View>
            ) : null}
            {secondary[1] ? (
              <View style={styles.secRowInline}>
                <Text numberOfLines={1} style={[styles.secLabel, { color: c.resultLabel, fontFamily: theme.fonts.mono }]}>
                  {secondary[1].label}
                </Text>
                <Text
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.8}
                  style={[styles.secValSmall, { color: c.resultText, fontFamily: theme.fonts.mono }]}
                >
                  {secondary[1].value
                    ? `${secondary[1].value}${secondary[1].unit ? (secondary[1].unit === '"' || secondary[1].unit === '°' ? secondary[1].unit : ` ${secondary[1].unit}`) : ''}`
                    : '—'}
                </Text>
              </View>
            ) : null}
          </View>
        ) : null}
      </View>

      {/* 下半行：M1/M2 绝对刻度 + 1/16" 微型卷尺直读条 */}
      {showBottomBar ? (
        <View style={styles.bottomBar}>
          <View style={styles.marksWrap}>
            {marksRow.map((m, i) => (
              <View key={`${m.tag}-${i}`} style={styles.markInline}>
                <Text style={[styles.markTag, { color: c.resultLabel, fontFamily: theme.fonts.mono }]}>{m.tag}</Text>
                <Text
                  numberOfLines={1}
                  style={[
                    styles.markVal,
                    { color: m.accent ? c.accent : c.resultText, fontFamily: theme.fonts.mono },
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
        <AnimatedModalOverlay
          visible={detailOpen}
          onRequestClose={() => setDetailOpen(false)}
          backdropColor="rgba(8, 15, 26, 0.68)"
        >
          <View
            style={[
              styles.modalCard,
              { backgroundColor: c.card, borderColor: c.border },
            ]}
          >
            <View style={styles.modalHeader}>
              <Text
                style={{
                  color: c.textPrimary,
                  fontFamily: theme.fonts.sans,
                  fontSize: 16,
                  fontWeight: '700',
                }}
              >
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
              alternativeLabel={alternativeLabel}
              isPro={isPro}
              unit={unit}
              onCheckFeasibility={() => {
                setDetailOpen(false);
                onUnlockProFeasibility?.();
              }}
            />
          </View>
        </AnimatedModalOverlay>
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
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  heroLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flex: 1,
    minWidth: 0,
    flexWrap: 'nowrap',
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 0,
  },
  metricsRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: 10,
    marginTop: 4,
  },
  heroValueCol: {
    flex: 1,
    minWidth: 0,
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
  secondaryCol: {
    alignItems: 'flex-end',
    justifyContent: 'flex-end',
    gap: 3,
    flexShrink: 1,
    maxWidth: '58%',
  },
  secLabel: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.5,
    flexShrink: 1,
  },
  secVal: {
    fontSize: 16,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
    includeFontPadding: false,
    flexShrink: 0,
  },
  secRowInline: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 5,
    maxWidth: '100%',
  },
  secValSmall: {
    fontSize: 13,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
    includeFontPadding: false,
    flexShrink: 0,
  },
  copyBtn: {
    width: 26,
    height: 26,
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
