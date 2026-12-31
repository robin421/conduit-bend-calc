import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { useState } from 'react';
import { Platform, useWindowDimensions } from 'react-native';

import AppBrandBar from '../components/appBrandBar';
import { useI18n } from '../i18n';
import { takeStartupCalcRoute } from '../lib/startupPreload';
import { useReduceMotion } from '../lib/useReduceMotion';
import { isMobileNavViewport } from '../seo/calculatorNav';
import { PRODUCT_NAME } from '../seo/brand';
import type { HistoryParams } from '../lib/historyStore';
import type { ConduitType } from '../lib/profile';
import BenderScreen from '../screens/benderScreen';
import CalcHomeScreen from '../screens/calcHomeScreen';
import CalculatorPlaceholderScreen from '../screens/calculatorPlaceholderScreen';
import CalibrationScreen from '../screens/calibrationScreen';
import ConduitFillScreen from '../screens/conduitFillScreen';
import FourPointSaddleScreen from '../screens/fourPointSaddleScreen';
import GuidedCalibrationScreen from '../screens/guidedCalibrationScreen';
import Kicked90Screen from '../screens/kicked90Screen';
import OffsetScreen from '../screens/offsetScreen';
import PaywallScreen from '../screens/paywallScreen';
import RollingOffsetScreen from '../screens/rollingOffsetScreen';
import StubScreen from '../screens/stubScreen';
import ThreePointSaddleScreen from '../screens/threePointSaddleScreen';
import VoltageDropScreen from '../screens/voltageDropScreen';
import WireSizeScreen from '../screens/wireSizeScreen';
import WorkbenchScreen from '../screens/workbenchScreen';
import { useTheme } from '../theme';
import type { BenderListSurface } from '../lib/benderListEntry';
import type { ProEntryPoint, ProIntent } from '../lib/proFlow';
import { withInPlaceBendSwap } from './bendRouteSwap';

export type CalcStackParamList = {
  CalcHome: undefined;
  Offset: { backfill?: HistoryParams; expandDiagram?: boolean; showComparison?: boolean } | undefined;
  Stub: { backfill?: HistoryParams } | undefined;
  ThreePointSaddle: { backfill?: HistoryParams } | undefined;
  FourPointSaddle: { backfill?: HistoryParams } | undefined;
  RollingOffset: { backfill?: HistoryParams } | undefined;
  Kicked90: { backfill?: HistoryParams } | undefined;
  ConduitFill: undefined;
  VoltageDrop: undefined;
  WireSize: undefined;
  GuidedCalibration: { entrySource?: string } | undefined;
  Calibration: { entrySource?: string } | undefined;
  Bender: { conduitTypeFilter?: ConduitType; createCustom?: boolean } | undefined;
  Paywall: {
    triggerSource?: string;
    intent?: ProIntent;
    pendingTaskId?: string;
    /** 只供埋点区分真实入口；不传时按 triggerSource 推断。 */
    entryPoint?: ProEntryPoint;
    /** 从弯管器列表进来时，未购买就返回要重新打开列表。 */
    returnToBenderList?: BenderListSurface;
  } | undefined;
  Placeholder: { title: string };
};

const Stack = createNativeStackNavigator<CalcStackParamList>();

/** 计算栈与手机端最外层的付费、校准页共用同一套标题栏样式。 */
export function stackHeaderOptions(theme: ReturnType<typeof useTheme>) {
  return {
    headerStyle: { backgroundColor: theme.colors.primary },
    headerTintColor: theme.colors.onPrimary,
    headerTitleAlign: 'left',
    headerTitleStyle: {
      fontFamily: Platform.OS === 'android' ? 'IBM Plex Sans Bold' : theme.fonts.sans,
      fontSize: 18,
      fontWeight: '700',
    },
    headerShadowVisible: false,
    contentStyle: { backgroundColor: theme.colors.background },
  } as const;
}

export default function CalcStack() {
  const theme = useTheme();
  const { t } = useI18n();
  const { width } = useWindowDimensions();
  const isWeb = Platform.OS === 'web';
  const reduceMotion = useReduceMotion();
  const hideWebDesktopHeader = isWeb && !isMobileNavViewport(width);
  // Native 直达上次的弯形（或小组件 / 提醒指定的页面）；启动预加载已读好，首帧就挂对页面。
  const [initialRoute] = useState<keyof CalcStackParamList>(takeStartupCalcRoute);

  // Native 端 6 个核心弯管屏使用统一的 BendWorkbenchHeader（48pt 品牌+弯管器胶囊 + 36pt 弯形快切条）
  const workbenchOptions = isWeb ? {} : { headerShown: false, animation: 'none' as const };

  return (
    <Stack.Navigator
      // 切换弯形时沿用同一块原生屏幕，避免 replace 重建造成整屏闪黑；网页保持原来的地址与后退规则。
      UNSTABLE_router={isWeb ? undefined : withInPlaceBendSwap}
      initialRouteName={initialRoute}
      screenOptions={{
        headerShown: !hideWebDesktopHeader,
        animation: isWeb || reduceMotion ? 'none' : 'slide_from_right',
        ...stackHeaderOptions(theme),
      }}
    >
      <Stack.Screen
        name="CalcHome"
        component={CalcHomeScreen}
        options={{
          title: PRODUCT_NAME,
          headerShown: !hideWebDesktopHeader,
          headerTitle: () => <AppBrandBar tone="header" />,
        }}
      />
      <Stack.Screen
        name="Offset"
        component={isWeb ? OffsetScreen : WorkbenchScreen}
        options={{ title: t('home.tool.offset.name'), ...workbenchOptions }}
      />
      <Stack.Screen
        name="Stub"
        component={isWeb ? StubScreen : WorkbenchScreen}
        options={{ title: t('home.tool.stub.name'), ...workbenchOptions }}
      />
      <Stack.Screen
        name="ThreePointSaddle"
        component={isWeb ? ThreePointSaddleScreen : WorkbenchScreen}
        options={{ title: t('home.tool.saddle3.name'), ...workbenchOptions }}
      />
      <Stack.Screen
        name="FourPointSaddle"
        component={isWeb ? FourPointSaddleScreen : WorkbenchScreen}
        options={{ title: t('home.tool.saddle4.name'), ...workbenchOptions }}
      />
      <Stack.Screen
        name="RollingOffset"
        component={isWeb ? RollingOffsetScreen : WorkbenchScreen}
        options={{ title: t('home.tool.rollingOffset.name'), ...workbenchOptions }}
      />
      <Stack.Screen
        name="Kicked90"
        component={isWeb ? Kicked90Screen : WorkbenchScreen}
        options={{ title: t('home.tool.kicked90.name'), ...workbenchOptions }}
      />
      <Stack.Screen name="ConduitFill" component={ConduitFillScreen} options={{ title: t('home.tool.conduitFill.name') }} />
      <Stack.Screen name="VoltageDrop" component={VoltageDropScreen} options={{ title: t('home.tool.voltageDrop.name') }} />
      <Stack.Screen
        name="WireSize"
        component={WireSizeScreen}
        options={{ title: t('home.tool.wireSize.name') }}
      />
      <Stack.Screen
        name="GuidedCalibration"
        component={GuidedCalibrationScreen}
        options={{ title: t('home.tool.guidedCalibration.name') }}
      />
      <Stack.Screen
        name="Calibration"
        component={CalibrationScreen}
        options={{ title: t('nav.fullFingerprint') }}
      />
      <Stack.Screen
        name="Bender"
        component={BenderScreen}
        options={{ title: t('nav.benderSetup') }}
      />
      {/* 手机端的付费页在最外层（见 rootStack.tsx），直接盖住底栏；这里只给网页用。 */}
      {isWeb ? (
        <Stack.Screen
          name="Paywall"
          component={PaywallScreen}
          options={{ title: PRODUCT_NAME, headerShown: false, presentation: 'modal' }}
        />
      ) : null}
      <Stack.Screen
        name="Placeholder"
        component={CalculatorPlaceholderScreen}
        options={({ route }) => ({ title: route.params.title })}
      />
    </Stack.Navigator>
  );
}
