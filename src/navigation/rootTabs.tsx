import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import {
  getFocusedRouteNameFromRoute,
  useNavigation,
  type NavigationProp,
  type NavigatorScreenParams,
} from '@react-navigation/native';
import { useState } from 'react';
import {
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';

import AnimatedTabBar from '../components/animatedTabBar';
import AppBrandBar from '../components/appBrandBar';
import ProPassWatcher from '../components/proPassWatcher';
import { useI18n, type TranslationKey } from '../i18n';
import { trackGrowthEvent } from '../lib/growth';
import { scheduleWorkbenchReviewCheck } from '../lib/inAppReview';
import { getCachedLastBendRoute } from '../lib/lastBendStore';
import { useReduceMotion } from '../lib/useReduceMotion';
import HistoryScreen from '../screens/historyScreen';
import LookupScreen from '../screens/lookupScreen';
import SettingsScreen from '../screens/settingsScreen';
import { isMobileNavViewport, workspaceMaxWidth } from '../seo/calculatorNav';
import { useTheme } from '../theme';
import CalcStack from './calcStack';
import type { CalcStackParamList } from './calcStack';
import { CALC_HOME_ROUTE, handleCalcTabPress } from './calcTabReset';
import type { RootStackParamList } from './rootStackTypes';

export type RootTabParamList = {
  CalcHome: NavigatorScreenParams<CalcStackParamList>;
  Lookup: undefined;
  History: undefined;
  Settings: undefined;
};

const Tab = createBottomTabNavigator<RootTabParamList>();

const HIDDEN_TAB_BAR_ROUTES = new Set([
  'Paywall',
  'ConduitFill',
  'VoltageDrop',
  'WireSize',
  'GuidedCalibration',
  'Calibration',
  'Bender',
]);

const DESKTOP_TAB_ITEMS: ReadonlyArray<{
  key: keyof RootTabParamList;
  labelKey: TranslationKey;
}> = [
  { key: 'CalcHome', labelKey: 'tabs.bend' },
  { key: 'Lookup', labelKey: 'tabs.reference' },
  { key: 'History', labelKey: 'tabs.history' },
  { key: 'Settings', labelKey: 'tabs.settings' },
];

const TAB_ANALYTICS_NAME: Record<string, string> = {
  CalcHome: 'Bend',
  Lookup: 'Reference',
  History: 'History',
  Settings: 'Settings',
};

export default function RootTabs() {
  const theme = useTheme();
  const { t } = useI18n();
  const { width } = useWindowDimensions();
  const rootNavigation = useNavigation<NavigationProp<RootStackParamList>>();
  const [activeTab, setActiveTab] = useState<keyof RootTabParamList>('CalcHome');

  const isWeb = Platform.OS === 'web';
  const reduceMotion = useReduceMotion();
  const mobileNav = isMobileNavViewport(width);
  const desktopWebNav = isWeb && !mobileNav;
  const maxWidth = workspaceMaxWidth(width);

  const handleBottomTabSwitched = (fromRoute: string, toRoute: string) => {
    if (fromRoute === toRoute) return;
    trackGrowthEvent('bottom_tab_switched', {
      from: TAB_ANALYTICS_NAME[fromRoute] ?? fromRoute,
      to: TAB_ANALYTICS_NAME[toRoute] ?? toRoute,
    });
    if (toRoute !== 'CalcHome') {
      // 用户完成弯管计算后切换到 Reference / History / Settings 属于理想空闲节点
      scheduleWorkbenchReviewCheck('tab_idle', 450);
    }
  };

  const handleDesktopSelect = (tabKey: keyof RootTabParamList) => {
    setActiveTab(tabKey);
    if (tabKey === 'CalcHome') {
      rootNavigation.navigate('RootTabs', {
        screen: 'CalcHome',
        params: { screen: 'CalcHome' },
      });
      return;
    }
    rootNavigation.navigate('RootTabs', { screen: tabKey });
  };

  const tabNavigator = (
    <Tab.Navigator
      tabBar={
        desktopWebNav
          ? () => null
          : (props) => (
              <AnimatedTabBar
                {...props}
                onTabSwitched={handleBottomTabSwitched}
              />
            )
      }
      screenListeners={{
        state: (event) => {
          const state = event.data?.state;
          const current = state?.routes?.[state.index]?.name as
            | keyof RootTabParamList
            | undefined;
          if (isWeb && current) {
            setActiveTab(current);
          }
        },
      }}
      screenOptions={{
        headerStyle: {
          backgroundColor: theme.colors.primary,
          borderBottomWidth: 1,
          borderBottomColor: theme.colors.border,
          elevation: 0,
          shadowOpacity: 0,
        },
        headerTintColor: theme.colors.onPrimary,
        headerTitleAlign: 'left',
        headerTitleStyle: {
          fontFamily: theme.fonts.sans,
          fontSize: 21,
          fontWeight: '700',
        },
        // Android 只移动底栏指示条，避免切页时同时合成两整屏。
        animation: isWeb || Platform.OS === 'android' || reduceMotion ? 'none' : 'fade',
        tabBarHideOnKeyboard: true,
        tabBarStyle: desktopWebNav ? { display: 'none' } : undefined,
        sceneStyle: { backgroundColor: theme.colors.background },
      }}
    >
      <Tab.Screen
        name="CalcHome"
        component={CalcStack}
        options={({ route }) => ({
          title: t('tabs.bend'),
          headerShown: false,
          ...(HIDDEN_TAB_BAR_ROUTES.has(getFocusedRouteNameFromRoute(route) ?? '')
            ? { tabBarStyle: { display: 'none' as const } }
            : {}),
        })}
        listeners={({ navigation }) => ({
          tabPress: (event) => {
            const state = navigation.getState();
            const from = state.routes[state.index].name;
            if (from !== 'CalcHome') {
              handleBottomTabSwitched(from, 'CalcHome');
            }
            if (isWeb) {
              handleCalcTabPress(navigation, event);
            } else {
              event.preventDefault();
              navigation.navigate(CALC_HOME_ROUTE, {
                screen: getCachedLastBendRoute(),
              });
            }
          },
        })}
      />
      <Tab.Screen
        name="Lookup"
        component={LookupScreen}
        options={{
          title: t('tabs.reference'),
          headerShown: !desktopWebNav,
        }}
      />
      <Tab.Screen
        name="History"
        component={HistoryScreen}
        options={{
          title: t('tabs.history'),
          headerShown: !desktopWebNav,
        }}
      />
      <Tab.Screen
        name="Settings"
        component={SettingsScreen}
        options={{
          title: t('tabs.settings'),
          headerShown: !desktopWebNav,
        }}
      />
    </Tab.Navigator>
  );

  if (!desktopWebNav) {
    return (
      <>
        {tabNavigator}
        <ProPassWatcher />
      </>
    );
  }

  return (
    <View style={styles.webRoot}>
      <View
        accessibilityRole="header"
        style={[styles.topNavBar, { backgroundColor: theme.colors.primary }]}
      >
        <View style={[styles.topNavInner, { maxWidth }]}>
          <Pressable
            accessibilityRole="button"
            onPress={() => handleDesktopSelect('CalcHome')}
            style={(state) => {
              const { focused } = state as { focused?: boolean };
              return [
                styles.brandTrigger,
                focused
                  ? ({
                      outlineStyle: 'solid',
                      outlineWidth: 2,
                      outlineColor: theme.colors.accent,
                    } as object)
                  : null,
              ];
            }}
          >
            <AppBrandBar tone="header" />
          </Pressable>
          <View style={styles.topNavLinks}>
            {DESKTOP_TAB_ITEMS.map((item) => {
              const selected = activeTab === item.key;
              return (
                <Pressable
                  key={item.key}
                  accessibilityRole="tab"
                  accessibilityState={{ selected }}
                  onPress={() => handleDesktopSelect(item.key)}
                  style={(state) => {
                    const { hovered, focused } = state as {
                      hovered?: boolean;
                      focused?: boolean;
                    };
                    return [
                      styles.topNavItem,
                      hovered
                        ? { backgroundColor: 'rgba(255,255,255,0.08)' }
                        : null,
                      focused
                        ? ({
                            outlineStyle: 'solid',
                            outlineWidth: 2,
                            outlineColor: theme.colors.accent,
                          } as object)
                        : null,
                    ];
                  }}
                >
                  <Text
                    style={{
                      color: selected
                        ? theme.colors.onPrimary
                        : 'rgba(255,255,255,0.78)',
                      fontFamily: theme.fonts.sans,
                      fontSize: 15,
                      fontWeight: selected ? '600' : '500',
                    }}
                  >
                    {t(item.labelKey)}
                  </Text>
                  {selected ? (
                    <View
                      style={[
                        styles.topNavIndicator,
                        { backgroundColor: theme.colors.accent },
                      ]}
                    />
                  ) : null}
                </Pressable>
              );
            })}
          </View>
        </View>
      </View>
      <View style={styles.webContent}>{tabNavigator}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  webRoot: {
    flex: 1,
  },
  webContent: {
    flex: 1,
  },
  topNavBar: {
    height: 56,
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  topNavInner: {
    width: '100%',
    height: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 24,
  },
  brandTrigger: {
    minHeight: 44,
    justifyContent: 'center',
    borderRadius: 8,
    paddingHorizontal: 4,
  },
  topNavLinks: {
    flexDirection: 'row',
    alignItems: 'stretch',
    height: '100%',
    gap: 8,
  },
  topNavItem: {
    minHeight: 44,
    paddingHorizontal: 14,
    justifyContent: 'center',
    alignItems: 'center',
    position: 'relative',
    borderRadius: 8,
  },
  topNavIndicator: {
    position: 'absolute',
    left: 10,
    right: 10,
    bottom: 0,
    height: 3,
  },
});
