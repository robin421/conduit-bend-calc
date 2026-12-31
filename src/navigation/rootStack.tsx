import { createNativeStackNavigator, type NativeStackScreenProps } from '@react-navigation/native-stack';
import type { ComponentType } from 'react';

import ConduitFillToolScreen from '../screens/seoTools/conduitFillToolScreen';
import FourPointSaddleToolScreen from '../screens/seoTools/fourPointSaddleToolScreen';
import Kicked90ToolScreen from '../screens/seoTools/kicked90ToolScreen';
import OffsetToolScreen from '../screens/seoTools/offsetToolScreen';
import RollingOffsetToolScreen from '../screens/seoTools/rollingOffsetToolScreen';
import ShrinkToolScreen from '../screens/seoTools/shrinkToolScreen';
import StubUpToolScreen from '../screens/seoTools/stubUpToolScreen';
import ThreePointSaddleToolScreen from '../screens/seoTools/threePointSaddleToolScreen';
import VoltageDropToolScreen from '../screens/seoTools/voltageDropToolScreen';
import WireSizeToolScreen from '../screens/seoTools/wireSizeToolScreen';
import ConduitFillScreen from '../screens/conduitFillScreen';
import VoltageDropScreen from '../screens/voltageDropScreen';
import WireSizeScreen from '../screens/wireSizeScreen';
import FeedbackScreen from '../screens/feedbackScreen';
import BenderScreen from '../screens/benderScreen';
import CalibrationScreen from '../screens/calibrationScreen';
import GuidedCalibrationScreen from '../screens/guidedCalibrationScreen';
import PaywallScreen from '../screens/paywallScreen';
import { useI18n } from '../i18n';
import { useReduceMotion } from '../lib/useReduceMotion';
import { PRODUCT_NAME } from '../seo/brand';
import { useTheme } from '../theme';
import { stackHeaderOptions, type CalcStackParamList } from './calcStack';
import { rootLinking } from './rootLinking';
import type { RootStackParamList } from './rootStackTypes';
import RootTabs from './rootTabs';

export { rootLinking };
export type { RootStackParamList };

const Stack = createNativeStackNavigator<RootStackParamList>();

// 这几个页面在计算栈和最外层各注册一次，两边路由名和参数相同，页面只按计算栈的类型写。
type TopLevelScreen<Name extends keyof CalcStackParamList & keyof RootStackParamList> = ComponentType<
  NativeStackScreenProps<RootStackParamList, Name>
>;
const Paywall = PaywallScreen as unknown as TopLevelScreen<'Paywall'>;
const GuidedCalibration = GuidedCalibrationScreen as unknown as TopLevelScreen<'GuidedCalibration'>;
const Calibration = CalibrationScreen as unknown as TopLevelScreen<'Calibration'>;
const Bender = BenderScreen as unknown as TopLevelScreen<'Bender'>;

export default function RootStack() {
  const theme = useTheme();
  const { t } = useI18n();
  const reduceMotion = useReduceMotion();
  const headerOptions = { headerShown: true, ...stackHeaderOptions(theme) };
  const slideRight = reduceMotion ? ('none' as const) : ('slide_from_right' as const);
  return (
    <Stack.Navigator
      initialRouteName="RootTabs"
      screenOptions={{
        headerShown: false,
        animation: slideRight,
        contentStyle: { backgroundColor: theme.colors.background },
      }}
    >
      <Stack.Screen name="RootTabs" component={RootTabs} />
      <Stack.Screen name="SeoOffset" component={OffsetToolScreen} />
      <Stack.Screen name="SeoStubUp" component={StubUpToolScreen} />
      <Stack.Screen name="SeoSaddle3" component={ThreePointSaddleToolScreen} />
      <Stack.Screen name="SeoConduitFill" component={ConduitFillToolScreen} />
      <Stack.Screen name="SeoSaddle4" component={FourPointSaddleToolScreen} />
      <Stack.Screen name="SeoShrink" component={ShrinkToolScreen} />
      <Stack.Screen name="SeoRollingOffset" component={RollingOffsetToolScreen} />
      <Stack.Screen name="SeoKicked90" component={Kicked90ToolScreen} />
      <Stack.Screen name="SeoWireSize" component={WireSizeToolScreen} />
      <Stack.Screen name="SeoVoltageDrop" component={VoltageDropToolScreen} />
      <Stack.Screen name="Feedback" component={FeedbackScreen} />
      {/* 从参考页进入时留在原标签上方，系统返回和标题栏返回均直接回到参考列表。 */}
      <Stack.Screen name="ConduitFill" component={ConduitFillScreen} options={{ ...headerOptions, title: t('home.tool.conduitFill.name') }} />
      <Stack.Screen name="VoltageDrop" component={VoltageDropScreen} options={{ ...headerOptions, title: t('home.tool.voltageDrop.name') }} />
      <Stack.Screen name="WireSize" component={WireSizeScreen} options={{ ...headerOptions, title: t('home.tool.wireSize.name') }} />
      {/* 付费页以沉浸式底部滑入模态盖住整个标签页；无返回头，右上角提供关闭按钮。 */}
      <Stack.Screen
        name="Paywall"
        component={Paywall}
        options={{
          title: PRODUCT_NAME,
          headerShown: false,
          presentation: 'modal',
          animation: reduceMotion ? 'none' : 'slide_from_bottom',
          animationDuration: 260,
        }}
      />
      <Stack.Screen
        name="GuidedCalibration"
        component={GuidedCalibration}
        options={{ ...headerOptions, title: t('home.tool.guidedCalibration.name'), animation: slideRight }}
      />
      <Stack.Screen
        name="Calibration"
        component={Calibration}
        options={{ ...headerOptions, title: t('nav.fullFingerprint'), animation: slideRight }}
      />
      <Stack.Screen
        name="Bender"
        component={Bender}
        options={{ ...headerOptions, title: t('nav.benderSetup'), animation: slideRight }}
      />
    </Stack.Navigator>
  );
}
