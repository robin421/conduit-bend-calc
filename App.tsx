import AsyncStorage from '@react-native-async-storage/async-storage';
import { NavigationContainer, useNavigationContainerRef } from '@react-navigation/native';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef } from 'react';
import { AppState, Platform } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import {
  handleAmplitudeForeground,
  initAmplitude,
  logAmplitudeScreenView,
  setAmplitudeUserProperties,
} from './src/lib/amplitude';
import { configureAsyncLangStorage, getLang, hydrateStoredLang } from './src/i18n';
import { subscribeDeepLinkRoute } from './src/lib/jobReminder';
import { loadBendTabOrderState } from './src/lib/bendTabOrderStore';
import { isBendWorkbenchRoute, saveLastBendRoute } from './src/lib/lastBendStore';
import { loadUnitSystem } from './src/lib/unitStore';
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

export default function App() {
  const theme = useTheme();
  const navigationRef = useNavigationContainerRef<RootStackParamList>();
  const currentRouteRef = useRef<string | undefined>(undefined);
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
    if (Platform.OS !== 'web') {
      configureAsyncLangStorage(AsyncStorage);
      void hydrateStoredLang()
        .then((lang) => {
          setAmplitudeUserProperties({ app_lang: lang });
        })
        .catch(() => undefined);
    }
    void loadUnitSystem().catch(() => undefined);
    void loadBendTabOrderState().catch(() => undefined);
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
      stopProResume();
      appStateSub.remove();
      deepLinkSub();
    };
  }, []);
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
