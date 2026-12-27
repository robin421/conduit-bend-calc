import { Image, Linking, Pressable, StyleSheet, Text, View } from 'react-native';

import { useI18n } from '../i18n';
import { trackGrowthEvent } from '../lib/growth';
import { WATTFLOW_TRADE_TOOLS, buildTradeToolPlayUrl } from '../lib/tradeToolsMatrix';
import { isIosWeb } from '../lib/webClient';
import { useTheme } from '../theme';
import Card from './card';
import { ChevronRightIcon } from './toolIcons';
import { TRADE_TOOL_ICON_URIS } from './tradeToolIcons';

export default function TradeToolsCard({ source }: { source: 'home' | 'reference' | 'settings' }) {
  const theme = useTheme();
  const { t } = useI18n();
  // 全是 Google Play 上的 App，iPhone / iPad 网页访客装不了。
  if (isIosWeb()) return null;

  return (
    <Card style={{ gap: theme.spacing.sm }}>
      <View style={{ gap: 2 }}>
        <Text
          accessibilityRole="header"
          style={{
            color: theme.colors.textPrimary,
            fontFamily: theme.fonts.sans,
            fontSize: theme.fontSize.body,
            fontWeight: '700',
          }}
        >
          {t('tradeTools.title')}
        </Text>
        <Text
          style={{
            color: theme.colors.textSecondary,
            fontFamily: theme.fonts.sans,
            fontSize: 13,
            lineHeight: 18,
          }}
        >
          {t('tradeTools.subtitle')}
        </Text>
      </View>

      <View>
        {WATTFLOW_TRADE_TOOLS.map((tool, index) => {
          const iconUri = TRADE_TOOL_ICON_URIS[tool.id];
          return (
            <Pressable
              key={tool.id}
              accessibilityRole="link"
              accessibilityLabel={t('tradeTools.openA11y', { name: tool.title })}
              onPress={() => {
                trackGrowthEvent('cross_promo_tapped', {
                  source,
                  product_id: tool.packageId,
                });
                void Linking.openURL(buildTradeToolPlayUrl(tool.packageId)).catch(() => undefined);
              }}
              style={({ pressed }) => [
                styles.row,
                index > 0 ? { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.colors.border } : null,
                pressed ? { opacity: 0.7 } : null,
              ]}
            >
              <View
                style={[
                  styles.iconWrap,
                  {
                    backgroundColor: theme.colors.surfaceElevated,
                    borderColor: theme.colors.border,
                  },
                ]}
              >
                {iconUri ? (
                  <Image
                    source={{ uri: iconUri }}
                    resizeMode="cover"
                    fadeDuration={0}
                    accessibilityIgnoresInvertColors
                    accessible={false}
                    style={styles.appIcon}
                  />
                ) : null}
              </View>
              <View style={styles.textBlock}>
                <Text
                  numberOfLines={1}
                  style={{
                    color: theme.colors.textPrimary,
                    fontFamily: theme.fonts.sans,
                    fontSize: 14,
                    fontWeight: '700',
                  }}
                >
                  {tool.title}
                </Text>
                <Text
                  numberOfLines={2}
                  style={{
                    color: theme.colors.textSecondary,
                    fontFamily: theme.fonts.sans,
                    fontSize: 12.5,
                    lineHeight: 17,
                    marginTop: 2,
                  }}
                >
                  {t(tool.descriptionKey)}
                </Text>
              </View>
              <ChevronRightIcon size={16} color={theme.colors.textSecondary} />
            </Pressable>
          );
        })}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 11,
    minHeight: 54,
    paddingVertical: 10,
  },
  iconWrap: {
    width: 40,
    height: 40,
    borderRadius: 9,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
    flexShrink: 0,
  },
  appIcon: {
    width: '100%',
    height: '100%',
  },
  textBlock: {
    flex: 1,
    minWidth: 0,
  },
});
