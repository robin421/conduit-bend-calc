import { NavigationContainer, useNavigationContainerRef } from '@react-navigation/native';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef, useState } from 'react';
import { AppState, Platform, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import {
  handleAmplitudeForeground,
  initAmplitude,
  logAmplitudeScreenView,
  setAmplitudeUserProperties,
} from './src/lib/amplitude';
import { getLang } from './src/i18n';
import { subscribeDeepLinkRoute } from './src/lib/jobReminder';
import { isBendWorkbenchRoute, saveLastBendRoute } from './src/lib/lastBendStore';
import { releaseLaunchScreen, resetLaunchScreen } from './src/lib/launchScreen';
import { GATE_NAVIGATION_ON_PRELOAD, preloadStartupState } from './src/lib/startupPreload';
import {
  applyWebDocumentTitle,
  getWebDocumentTitle,
  shouldApplyWebDocumentTitle,
} from './src/lib/documentTitle';
import { applySeoHead } from './src/lib/seoHead';
import { initFirebase, logFirebaseScreenView } from './src/lib/firebase';
import { initPro, observeProResume } from './src/lib/proInit';
import { initInAppReview } from './src/lib/inAppReview';
import { registerServiceWorker } from './src/lib/serviceWorker';
import AppToastHost from './src/components/appToastHost';
import DownloadBanner from './src/components/downloadBanner';
import RootStack, { rootLinking, type RootStackParamList } from './src/navigation/rootStack';
import { getNavigationTheme, useTheme } from './src/theme';

/**
 * 占位路由不报 screen_view，等真实屏幕挂载后由 onStateChange 上报：
 * Native 是恢复上次弯形前的 CalcHome；Web 是懒加载完成前的 RootTabs（否则首页每次访问记两次）。
 */
function isPlaceholderRoute(name: string): boolean {
  return name === (Platform.OS === 'web' ? 'RootTabs' : 'CalcHome');
}

/** 弯形首屏自己会在标签条就位后通知收起启动图；这里只兜底，防止漏通知。 */
const LAUNCH_RELEASE_FALLBACK_MS = 600;

export default function App() {
  const theme = useTheme();
  const navigationRef = useNavigationContainerRef<RootStackParamList>();
  const currentRouteRef = useRef<string | undefined>(undefined);
  const [navigationReady, setNavigationReady] = useState(!GATE_NAVIGATION_ON_PRELOAD);
  const currentPagePath = (): string | undefined => {
    const state = navigationRef.getRootState();
    return Platform.OS === 'web' && state
      ? rootLinking.getPathFromState?.(state, rootLinking.config)
      : undefined;
  };
  useEffect(() => {
    // Pro 内购初始化：fire-and-forget，内部 fail-closed（未验证购买一律 locked），异常直接吞掉。
    // Web 端经 proInit.web.ts no-op，避免把 react-native-iap 打进首屏。
    initPro().catch(() => undefined);
    void initInAppReview().catch(() => undefined);
    const stopProResume = observeProResume();
    // Firebase 与 Amplitude 初始化：首屏渲染后执行，避免拖慢冷启动；dev 下 Crashlytics 关闭。
    initFirebase();
    setAmplitudeUserProperties({ app_lang: getLang() });
    resetLaunchScreen();
    let mounted = true;
    void preloadStartupState()
      .catch(() => undefined)
      .then(() => {
        if (mounted) setNavigationReady(true);
      });
    void initAmplitude().catch(() => undefined);
    // Web 端注册 service worker：首屏关键资源离线缓存（工地断网也能开）。
    registerServiceWorker(Platform.OS === 'web');
    // Web 端固定 SEO 标题；Native 端不受影响。
    // SEO 工具页保留静态 shell 的页面级 <title>，不被首页标题覆盖。
    if (
      Platform.OS === 'web' &&
      typeof document !== 'undefined' &&
      typeof window !== 'undefined' &&
      shouldApplyWebDocumentTitle(window.location.pathname)
    ) {
      applyWebDocumentTitle(true, document, getWebDocumentTitle(getLang()));
    }
    const appStateRef = { current: AppState.currentState };
    const appStateSub = AppState.addEventListener('change', (nextState) => {
      const prev = appStateRef.current;
      appStateRef.current = nextState;
      if (prev !== 'active' && nextState === 'active') {
        void handleAmplitudeForeground().catch(() => undefined);
      }
    });
    const deepLinkSub = subscribeDeepLinkRoute((targetRoute) => {
      if (isBendWorkbenchRoute(targetRoute)) {
        saveLastBendRoute(targetRoute);
      }
      if (navigationRef.isReady()) {
        navigationRef.navigate('RootTabs', {
          screen: 'CalcHome',
          params: { screen: targetRoute },
        });
      }
    });
    return () => {
      mounted = false;
      stopProResume();
      appStateSub.remove();
      deepLinkSub();
    };
  }, []);
  // Native：本地设置读完前不挂载导航，否则首屏会先按默认值画一遍再逐项跳变（此时系统启动图还盖着）。
  if (!navigationReady) {
    return <View style={{ flex: 1, backgroundColor: theme.colors.background }} />;
  }
  return (
    <SafeAreaProvider>
      {/* Web 固定下载 banner：挂在导航之外才能压过导航头；Native 不渲染 */}
      <DownloadBanner />
      <NavigationContainer
        ref={navigationRef}
        theme={getNavigationTheme(theme)}
        linking={Platform.OS === 'web' ? rootLinking : undefined}
        documentTitle={{ enabled: false }}
        onReady={() => {
          const initial = navigationRef.getCurrentRoute()?.name;
          if (isBendWorkbenchRoute(initial)) {
            setTimeout(releaseLaunchScreen, LAUNCH_RELEASE_FALLBACK_MS);
          } else {
            releaseLaunchScreen();
          }
          if (!initial || isPlaceholderRoute(initial)) {
            return;
          }
          currentRouteRef.current = initial;
          logFirebaseScreenView(initial);
          logAmplitudeScreenView(initial, currentPagePath());
        }}
        onStateChange={() => {
          const next = navigationRef.getCurrentRoute()?.name;
          if (!next || isPlaceholderRoute(next)) {
            return;
          }
          if (next !== currentRouteRef.current) {
            currentRouteRef.current = next;
            logFirebaseScreenView(next);
            logAmplitudeScreenView(next, currentPagePath());
            if (Platform.OS === 'web' && typeof window !== 'undefined' && window.location) {
              applySeoHead(getLang(), window.location.pathname);
            }
          }
        }}
      >
        <RootStack />
      </NavigationContainer>
      <AppToastHost />
      <StatusBar style="light" translucent={false} />
    </SafeAreaProvider>
  );
}
