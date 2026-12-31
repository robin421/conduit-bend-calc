import type { ReactNode } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
} from 'react-native';

import type { BendWorkbenchRoute } from '../lib/lastBendStore';
import {
  isWideDesktopViewport,
  workspaceMaxWidth,
} from '../seo/calculatorNav';
import { useTheme } from '../theme';
import BendWorkbenchHeader from './bendWorkbenchHeader';
import JobReminderChip from './jobReminderChip';
import QuickUnitToggle from './quickUnitToggle';
import { WebBreadcrumbBar } from './webCalcShell';

interface BendWorkbenchShellProps {
  activeRoute: BendWorkbenchRoute;
  title: string;
  /** 顶部高对比读数卡 */
  telemetry: ReactNode;
  /** 警告或紧凑状态条（可选） */
  warnings?: ReactNode;
  resultAction?: ReactNode;
  /** 中央常驻双视图 CAD 示意图 */
  diagram?: ReactNode;
  /** 底部拇指热区输入控制卡片 */
  controls: ReactNode;
  /** 额外可选折叠详情（极少用，不挤首屏） */
  extra?: ReactNode;
}

/**
 * 6 大核心弯管计算器统一工作台容器：
 * - Mobile / Native：顶部固定 BendWorkbenchHeader（品牌 + 弯管器胶囊 + 6 弯形快切；
 *   Native 由 WorkbenchScreen 常驻渲染，切换弯形时不重建）
 *   → 遥测读数卡 → 常驻双视图 CAD 图解 → 底部单手输入区，标准竖屏 0 滚动一屏全齐；
 * - Web Desktop (>= 1024px)：左输入控制 + 右固定遥测读数与双视图 CAD 图解。
 */
export default function BendWorkbenchShell({
  activeRoute,
  title,
  telemetry,
  warnings,
  resultAction,
  diagram,
  controls,
  extra,
}: BendWorkbenchShellProps) {
  const theme = useTheme();
  const { width } = useWindowDimensions();
  const isWeb = Platform.OS === 'web';
  const wideDesktop = isWeb && isWideDesktopViewport(width);
  const maxWidth = wideDesktop ? workspaceMaxWidth(width) : 640;

  return (
    <View style={[styles.root, { backgroundColor: theme.colors.background }]}>
      {wideDesktop ? (
        <WebBreadcrumbBar title={title} />
      ) : isWeb ? (
        <BendWorkbenchHeader activeRoute={activeRoute} />
      ) : null}

      <KeyboardAvoidingView
        style={styles.scroll}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          style={styles.scroll}
          contentContainerStyle={[
            styles.content,
            {
              maxWidth,
              paddingHorizontal: wideDesktop ? 24 : 10,
              paddingTop: wideDesktop ? 18 : 8,
              paddingBottom: wideDesktop ? 28 : 14,
              gap: wideDesktop ? 16 : 8,
            },
          ]}
          keyboardShouldPersistTaps="handled"
          automaticallyAdjustKeyboardInsets={Platform.OS === 'ios'}
          showsVerticalScrollIndicator={false}
        >
          {wideDesktop ? (
            <View style={styles.desktopRow}>
              <View style={styles.desktopLeft}>
                {controls}
                <View
                  style={[
                    styles.unitBar,
                    {
                      backgroundColor: theme.colors.card,
                      borderColor: theme.colors.border,
                      borderRadius: theme.radius,
                    },
                  ]}
                >
                  <QuickUnitToggle />
                </View>
                {extra}
              </View>
              <View style={styles.desktopRight}>
                {telemetry}
                {warnings}
                {diagram}
              </View>
            </View>
          ) : (
            <>
              {telemetry}
              {warnings}
              {resultAction}
              {diagram}
              {controls}
              <View
                style={[
                  styles.unitBar,
                  {
                    backgroundColor: theme.colors.card,
                    borderColor: theme.colors.border,
                    borderRadius: theme.radius,
                  },
                ]}
              >
                <QuickUnitToggle />
              </View>
              {extra}
              {!isWeb ? <JobReminderChip route={activeRoute} summary={title} /> : null}
            </>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  scroll: {
    flex: 1,
  },
  content: {
    flexGrow: 1,
    width: '100%',
    alignSelf: 'center',
  },
  desktopRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 20,
    width: '100%',
  },
  desktopLeft: {
    flex: 46,
    gap: 12,
    minWidth: 0,
  },
  desktopRight: {
    flex: 54,
    gap: 12,
    minWidth: 0,
  },
  unitBar: {
    borderWidth: 1,
    paddingHorizontal: 11,
    paddingVertical: 7,
  },
});
