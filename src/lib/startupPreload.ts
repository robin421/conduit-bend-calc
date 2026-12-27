/**
 * Native 冷启动预加载：首屏要用的本地设置全部读完，再挂载导航。
 * 否则首屏会先按默认值画一遍，随后语言、单位、标签顺序、弯管器和输入逐个跳变。
 * Web 端见 startupPreload.web.ts（不挡首屏，也不把计算模块带进首屏包）。
 */

import AsyncStorage from '@react-native-async-storage/async-storage';

import { configureAsyncLangStorage, hydrateStoredLang } from '../i18n';
import { setAmplitudeUserProperties } from './amplitude';
import { loadBenderProfiles } from './benderProfileStore';
import { loadBendTabOrderState } from './bendTabOrderStore';
import { loadHistory } from './history';
import { loadHomeStarterState } from './homeStarter';
import {
  consumePendingDeepLinkRoute,
  getJobReminderStatus,
  type DeepLinkCalcRoute,
} from './jobReminder';
import {
  getCachedLastBendRoute,
  isBendWorkbenchRoute,
  loadLastBendRoute,
  saveLastBendRoute,
} from './lastBendStore';
import { preloadScreenMemory } from './screenMemory';
import { runStartupTasks } from './startupGate';
import { loadUnitSystem } from './unitStore';

/** 导航是否要等预加载完成后再挂载。 */
export const GATE_NAVIGATION_ON_PRELOAD = true;

let pendingRoute: DeepLinkCalcRoute | null = null;

export async function preloadStartupState(): Promise<void> {
  configureAsyncLangStorage(AsyncStorage);
  await runStartupTasks([
    async () => {
      setAmplitudeUserProperties({ app_lang: await hydrateStoredLang() });
    },
    loadUnitSystem,
    loadBendTabOrderState,
    loadBenderProfiles,
    preloadScreenMemory,
    getJobReminderStatus,
    async () => {
      await loadLastBendRoute();
      pendingRoute = await consumePendingDeepLinkRoute();
      if (isBendWorkbenchRoute(pendingRoute)) saveLastBendRoute(pendingRoute);
    },
  ]);
  // 不挡首屏，但提前读好：第一次点开“历史”或工具首页就直接是完整内容。
  void loadHistory().catch(() => undefined);
  void loadHomeStarterState(AsyncStorage);
}

/** Native 首屏：小组件 / 快捷方式 / 提醒带来的页面优先，否则回到上次的弯形。只取一次。 */
export function takeStartupCalcRoute(): DeepLinkCalcRoute {
  const route = pendingRoute ?? getCachedLastBendRoute();
  pendingRoute = null;
  return route;
}
