import { useCallback, type ComponentProps, type ComponentType } from 'react';
import { Linking, Platform, Pressable, StyleSheet, Text, View, type StyleProp, type TextStyle } from 'react-native';

import { useI18n } from '../i18n';
import { logAmplitudeEvent } from '../lib/amplitude';
import { trackEvent } from '../lib/analytics';
import { buildGooglePlayUrl } from '../lib/homeContent';
import { isIosWeb } from '../lib/webClient';
import { useTheme } from '../theme';

/** react-native-web 把带 href 的 Text 渲染成真 <a>，新标签打开不受弹窗拦截。 */
const AnchorText = Text as unknown as ComponentType<
  ComponentProps<typeof Text> & {
    href?: string;
    hrefAttrs?: { target?: string; rel?: string };
  }
>;

export interface PlayStoreCtaProps {
  /** 埋点 source（低基数），如 'home_cta' / 'seo_tool_inline'。 */
  source: string;
  /** 页面标识，进 utm_campaign 与 page_slug。 */
  pageSlug: string;
  /** utm_medium。 */
  medium: string;
  /** utm_content / cta_placement。 */
  placement: string;
  /** 工具页的 GA4 tool_name。 */
  toolName?: string;
}

/**
 * Play 链接与点击上报的唯一实现。`play_utm_*` 是写进商店链接的参数，
 * 事件里的 `utm_*` 始终是访客进站时的首触来源，两者不混用。
 */
export function usePlayCta({ source, pageSlug, medium, placement, toolName }: PlayStoreCtaProps) {
  const playUrl = buildGooglePlayUrl({ source: 'web_seo', medium, campaign: pageSlug, content: placement });
  const onPress = useCallback(() => {
    trackEvent('google_play_click', { source, ...(toolName ? { tool_name: toolName } : {}) });
    logAmplitudeEvent('google_play_cta_clicked', {
      source,
      page_slug: pageSlug,
      cta_placement: placement,
      play_utm_source: 'web_seo',
      play_utm_medium: medium,
      play_utm_campaign: pageSlug,
      play_utm_content: placement,
    });
  }, [medium, pageSlug, placement, source, toolName]);
  return { playUrl, onPress };
}

/**
 * Web 端 Google Play 安装卡（首页用）：与工具页 SeoAppCtaCard 同一套 appCta.* 文案，
 * 主按钮直达 Play（带 UTM），不是评分入口。没有 iOS 版，iPhone / iPad 不渲染。
 */
export function PlayStoreCtaCard(props: PlayStoreCtaProps) {
  const theme = useTheme();
  const { t } = useI18n();
  const { playUrl, onPress } = usePlayCta(props);
  if (isIosWeb()) return null;
  const bullets = [t('appCta.bullet1'), t('appCta.bullet2'), t('appCta.bullet3')];
  const buttonStyle = [
    styles.button,
    styles.buttonText,
    { backgroundColor: theme.colors.accent, color: theme.colors.onAccent, borderRadius: theme.radius },
  ] as StyleProp<TextStyle>;
  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: theme.colors.card,
          borderColor: theme.colors.border,
          borderRadius: theme.radius,
          padding: theme.spacing.md,
          gap: theme.spacing.sm,
        },
      ]}
    >
      <Text style={{ color: theme.colors.accentText, fontSize: 12, fontWeight: theme.fontWeight.semibold, letterSpacing: 0.4 }}>
        {t('appCta.eyebrow')}
      </Text>
      <Text accessibilityRole="header" style={{ color: theme.colors.textPrimary, fontSize: 18, fontWeight: theme.fontWeight.semibold }}>
        {t('appCta.title')}
      </Text>
      <View style={{ gap: 6 }}>
        {bullets.map((line) => (
          <View key={line} style={styles.bulletRow}>
            <Text style={{ color: theme.colors.accentText, fontSize: theme.fontSize.secondary, fontWeight: theme.fontWeight.semibold }}>•</Text>
            <Text style={{ flex: 1, color: theme.colors.textSecondary, fontSize: theme.fontSize.secondary, lineHeight: 20 }}>{line}</Text>
          </View>
        ))}
      </View>
      {Platform.OS === 'web' ? (
        <AnchorText
          accessibilityRole="link"
          href={playUrl}
          hrefAttrs={{ target: '_blank', rel: 'noopener noreferrer' }}
          onPress={onPress}
          style={buttonStyle}
        >
          {t('appCta.button')}
        </AnchorText>
      ) : (
        <Pressable
          accessibilityRole="link"
          onPress={() => { onPress(); void Linking.openURL(playUrl).catch(() => undefined); }}
          style={[styles.button, { backgroundColor: theme.colors.accent, borderRadius: theme.radius }]}
        >
          <Text style={[styles.buttonText, { color: theme.colors.onAccent }]}>{t('appCta.button')}</Text>
        </Pressable>
      )}
    </View>
  );
}

/**
 * 一行式 Play 链接：紧贴结果区下方（工具页），桌面在右栏首屏内可见，
 * 手机在结果卡后立刻可见，不用滚过说明区。只在 Web 渲染。
 */
export function PlayStoreInlineLink(props: PlayStoreCtaProps) {
  const theme = useTheme();
  const { t } = useI18n();
  const { playUrl, onPress } = usePlayCta(props);
  if (Platform.OS !== 'web' || isIosWeb()) return null;
  return (
    <AnchorText
      accessibilityRole="link"
      href={playUrl}
      hrefAttrs={{ target: '_blank', rel: 'noopener noreferrer' }}
      onPress={onPress}
      style={
        [
          styles.inline,
          { color: theme.colors.accentText, fontSize: theme.fontSize.secondary, fontWeight: theme.fontWeight.semibold },
        ] as StyleProp<TextStyle>
      }
    >
      {t('appCta.inline')}
    </AnchorText>
  );
}

/**
 * 算出结果后出现在结果正下方的安装卡。由用户输入同步触发，和结果同一帧出现，
 * 不弹窗、不遮挡；没有 iOS 版，iPhone / iPad 不渲染。
 */
export function PostCalcCtaCard({ pageSlug }: { pageSlug: string }) {
  const theme = useTheme();
  const { t } = useI18n();
  const { playUrl, onPress } = usePlayCta({
    source: 'post_calc_card',
    pageSlug,
    medium: 'post_calc',
    placement: 'post_calc_result',
  });
  if (Platform.OS !== 'web' || isIosWeb()) return null;
  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: theme.colors.card,
          borderColor: theme.colors.border,
          borderRadius: theme.radius,
          padding: theme.spacing.md,
          gap: theme.spacing.xs,
        },
      ]}
    >
      <Text style={{ color: theme.colors.textPrimary, fontSize: theme.fontSize.secondary, lineHeight: 20 }}>
        {t('appCta.postCalc')}
      </Text>
      <AnchorText
        accessibilityRole="link"
        href={playUrl}
        hrefAttrs={{ target: '_blank', rel: 'noopener noreferrer' }}
        onPress={onPress}
        style={
          [
            styles.button,
            styles.buttonText,
            { backgroundColor: theme.colors.accent, color: theme.colors.onAccent, borderRadius: theme.radius },
          ] as StyleProp<TextStyle>
        }
      >
        {t('appCta.button')}
      </AnchorText>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderWidth: 1,
  },
  bulletRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
  },
  button: {
    minHeight: 48,
    paddingHorizontal: 16,
    paddingVertical: 8,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'flex-start',
    marginTop: 4,
    display: 'flex' as unknown as TextStyle['display'],
    textAlign: 'center',
  },
  buttonText: {
    fontSize: 15,
    fontWeight: '600',
  },
  inline: {
    minHeight: 44,
    paddingVertical: 12,
    display: 'flex' as unknown as TextStyle['display'],
    alignItems: 'center',
  },
});
