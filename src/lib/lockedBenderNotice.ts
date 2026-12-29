import { displaySpecName } from '../calculators/geometry/benderSpecs';
import { getLang, translate } from '../i18n';
import { showAppToast } from './appToast';
import { allProfiles, getProfileState, lockedProfileForSpecKey, profileToSpec } from './benderProfileStore';

/** 重开的历史用的是通行证到期后锁住的弯管器：结果会和当时不同，要说清楚这次用的是哪个。 */
export function noticeIfHistoryBenderLocked(specKey: string | undefined): void {
  const locked = lockedProfileForSpecKey(specKey);
  const state = getProfileState();
  const current = allProfiles(state?.userProfiles ?? []).find((profile) => profile.id === state?.activeId);
  if (!locked || !current) return;
  showAppToast(
    translate(getLang(), 'proPass.historyUsesStandard', {
      name: locked.name,
      current: displaySpecName(profileToSpec(current)),
    }),
    5000,
  );
}
