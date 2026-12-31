import type { NavigatorScreenParams } from '@react-navigation/native';

import type { CalcStackParamList } from './calcStack';
import type { RootTabParamList } from './rootTabs';

/** 手机端覆盖在当前标签页上方的页面，返回时保留原标签和滚动位置。 */
export type NativeTopLevelParamList = Pick<
  CalcStackParamList,
  'Paywall' | 'GuidedCalibration' | 'Calibration' | 'Bender' | 'ConduitFill' | 'VoltageDrop' | 'WireSize'
>;

/**
 * 根导航参数表（单独成文件，供 native / web 两份 rootStack 与 rootLinking 共用，
 * 避免 web 端 lazy 版本为了取一个类型而把 native 静态版本一并拉进 bundle）。
 */
export type RootStackParamList = {
  RootTabs: NavigatorScreenParams<RootTabParamList> | undefined;
  SeoOffset: undefined;
  SeoStubUp: undefined;
  SeoSaddle3: undefined;
  SeoConduitFill: undefined;
  SeoSaddle4: undefined;
  SeoShrink: undefined;
  SeoRollingOffset: undefined;
  SeoKicked90: undefined;
  SeoWireSize: undefined;
  SeoVoltageDrop: undefined;
  Feedback: undefined;
} & NativeTopLevelParamList;
