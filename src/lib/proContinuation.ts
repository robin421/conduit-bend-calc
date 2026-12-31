import { Share } from 'react-native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';

import { getLang, translate } from '../i18n';
import type { CalcStackParamList } from '../navigation/calcStack';
import { isAboveTabs, popFinishedCalibration, routeNameUnderneath, TABS_ROUTE } from '../navigation/paywallHost';
import type { RootStackParamList } from '../navigation/rootStackTypes';
import type { RootTabParamList } from '../navigation/rootTabs';
import { showAppToast } from './appToast';
import {
  loadBenderProfiles,
  setActiveProfile,
  specToProfile,
  upsertProfile,
} from './benderProfileStore';
import { saveBenderSpec } from './benderSpecStore';
import { formatHistoryTime, loadHistory } from './history';
import { localizeHistoryEntry } from './historyPresentation';
import { formatHistoryExportText } from './historyStore';
import {
  applyPendingCalibrationDraft,
  clearPendingCalibrationDraft,
  computePostCalibrationPopCount,
  loadPendingCalibrationDraft,
} from './pendingCalibrationDraftStore';
import { clearPendingProTask } from './pendingProIntent';
import { getCurrentProAccess } from './proStore';
import type { ProIntent } from './proFlow';
import { trackGrowthEvent } from './growth';
import type { GrowthEventParams } from './growthEvents';
import { exportHistoryWhenActive } from './historyExport';

export function exportRecentHistory(isActive = () => true): Promise<boolean> {
  return exportHistoryWhenActive({
    isUnlocked: () => getCurrentProAccess() === 'unlocked', isActive,
    readText: async () => {
      const entries = await loadHistory();
      const lang = getLang();
      return formatHistoryExportText(
        entries.map(entry => localizeHistoryEntry(entry, lang)),
        formatHistoryTime,
        translate(lang, 'history.exportHeading'),
      );
    },
    share: async (message) => { await Share.share({ title: translate(getLang(), 'history.exportHeading'), message }); },
  });
}

/** 由用户点击继续按钮调用；唯一的例外是为添加弯管器而购买，买成后付费页会直接调用。 */
export async function continueProTask(
  navigation: NativeStackNavigationProp<CalcStackParamList>, intent: ProIntent, taskId?: string,
  context: GrowthEventParams = {},
): Promise<void> {
  if (getCurrentProAccess() !== 'unlocked') throw new Error('Your Pro purchase is not complete yet.');
  trackGrowthEvent('pro_next_step_started', { ...context, action: intent.kind });
  if (intent.kind === 'export' && !await exportRecentHistory(() => navigation.isFocused())) return;
  if (taskId) await clearPendingProTask(taskId);
  if (!navigation.isFocused()) return;
  const state = navigation.getState();
  const previous = routeNameUnderneath(state);
  // 手机端付费页盖在标签页外面，要去标签页里的某一页得先回到标签页；网页端为 null。
  const tabs = isAboveTabs(state)
    ? (navigation as unknown as NativeStackNavigationProp<RootStackParamList>)
    : null;
  switch (intent.kind) {
    case 'calibration': {
      const applied = await applyPendingCalibrationDraft({
        loadDraft: loadPendingCalibrationDraft,
        clearDraft: clearPendingCalibrationDraft,
        ensureProfilesLoaded: loadBenderProfiles,
        applyGuidedProfile: (profile) => {
          upsertProfile(profile);
          setActiveProfile(profile.id);
        },
        applyManualSpec: (spec, profileName) => {
          const profile = specToProfile(spec, {
            source: 'custom',
            id: `custom|${spec.customName ?? profileName}`,
            name: spec.customName ?? profileName,
          });
          upsertProfile(profile);
          setActiveProfile(profile.id);
          saveBenderSpec(spec);
        },
        trackAutoApplied: (source, mode) => {
          trackGrowthEvent('calibration_draft_auto_applied', { source, mode });
        },
        trackCalibrated: (source) => {
          trackGrowthEvent('bender_calibrated', { source });
        },
        showToast: (profileName) => {
          showAppToast(translate(getLang(), 'calibration.draftAppliedToast', { name: profileName }));
        },
      });
      if (!navigation.isFocused()) return;
      if (applied) {
        const popWizard = popFinishedCalibration(state);
        if (popWizard) navigation.dispatch(popWizard);
        const popCount = computePostCalibrationPopCount(
          state.routes.map((route) => route.name),
          state.index,
        );
        if (popCount && popCount > 0) {
          navigation.pop(popCount);
        } else {
          navigation.navigate('CalcHome');
        }
        break;
      }
      navigation.replace('GuidedCalibration');
      break;
    }
    case 'angle_compare':
      // 当页的预览在付费页下方仍然展开。跨会话恢复只请求展开，绝不回填旧尺寸。
      if (previous === 'Offset' && context.entry_point === 'angle_compare') navigation.goBack();
      else if (tabs) tabs.popTo(TABS_ROUTE, {
        screen: 'CalcHome', params: { screen: 'Offset', params: { showComparison: true } },
      });
      else navigation.replace('Offset', { showComparison: true });
      break;
    case 'feasibility':
      if (previous === intent.screen) navigation.goBack();
      else if (tabs) tabs.popTo(TABS_ROUTE, { screen: 'CalcHome', params: { screen: intent.screen } });
      else navigation.replace(intent.screen);
      break;
    case 'bender':
      if (previous === 'Bender') navigation.goBack();
      else navigation.replace('Bender', { conduitTypeFilter: intent.conduitTypeFilter, createCustom: true });
      break;
    case 'history':
    case 'export':
      if (tabs) {
        tabs.popTo(TABS_ROUTE, { screen: 'History' });
        break;
      }
      if (navigation.canGoBack()) navigation.goBack();
      navigation.getParent<BottomTabNavigationProp<RootTabParamList>>()?.navigate('History');
      break;
  }
}
