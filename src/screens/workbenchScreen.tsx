import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { ComponentType } from 'react';
import { StyleSheet, View } from 'react-native';

import BendWorkbenchHeader from '../components/bendWorkbenchHeader';
import type { BendWorkbenchRoute } from '../lib/lastBendStore';
import type { CalcStackParamList } from '../navigation/calcStack';
import { useTheme } from '../theme';
import FourPointSaddleScreen from './fourPointSaddleScreen';
import Kicked90Screen from './kicked90Screen';
import OffsetScreen from './offsetScreen';
import RollingOffsetScreen from './rollingOffsetScreen';
import StubScreen from './stubScreen';
import ThreePointSaddleScreen from './threePointSaddleScreen';

type Props = NativeStackScreenProps<CalcStackParamList, BendWorkbenchRoute>;

// 每个弯形页的 route / navigation 类型只对应自己的路由名；这里按 route.name 取页面，配对由下表保证。
const BEND_PAGES: Record<BendWorkbenchRoute, ComponentType<never>> = {
  Offset: OffsetScreen,
  Stub: StubScreen,
  ThreePointSaddle: ThreePointSaddleScreen,
  FourPointSaddle: FourPointSaddleScreen,
  RollingOffset: RollingOffsetScreen,
  Kicked90: Kicked90Screen,
};

/**
 * Native 端 6 个弯形路由共用的页面：顶栏和快切条常驻，只换下面的弯形内容。
 * 配合 `withInPlaceBendSwap` 使用，切换弯形时整块屏幕不重建，标签条也不会先归零再跳回来。
 */
export default function WorkbenchScreen({ route, navigation }: Props) {
  const theme = useTheme();
  const Page = BEND_PAGES[route.name] as unknown as ComponentType<Props>;

  return (
    <View style={[styles.root, { backgroundColor: theme.colors.background }]}>
      <BendWorkbenchHeader activeRoute={route.name} />
      <View style={styles.page}>
        <Page key={route.name} route={route} navigation={navigation} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  page: {
    flex: 1,
  },
});
