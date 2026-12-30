import { useNavigation } from '@react-navigation/native';
import { useEffect } from 'react';
import { Alert, Platform } from 'react-native';

import { displaySpecName } from '../calculators/geometry/benderSpecs';
import { useI18n } from '../i18n';
import { showAppToast } from '../lib/appToast';
import { acknowledgePassNotice, profileToSpec, setProfilePassMode, type PassMode } from '../lib/benderProfileStore';
import { suspendSessionPrompts } from '../lib/inAppReview';
import { useProAccess } from '../lib/proStore';
import { openPassPaywall } from '../navigation/openPaywall';

/**
 * 让已保存的弯管器跟随通行证状态，并把变化明确告诉用户。
 * 到期后计算会换回标准值，必须弹出说明，不能悄悄改变结果。
 */
export default function ProPassWatcher() {
  const { t } = useI18n();
  const navigation = useNavigation();
  const { plan, passExpired, entitlementLoaded } = useProAccess();
  const mode: PassMode = plan === 'pass' ? 'active' : plan === null && passExpired ? 'expired' : 'off';

  useEffect(() => {
    if (Platform.OS === 'web' || !entitlementLoaded) return;
    void setProfilePassMode(mode).then((change) => {
      if (!change) return;
      if (change.switchedBack) {
        showAppToast(t('proPass.benderBack', { name: change.switchedBack.name }));
        return;
      }
      // 换新手机恢复到一张早已过期的通行证时，没有东西被收走，不必打扰。
      if (change.to !== 'expired' || (change.from !== 'active' && !change.switchedOff)) return;
      suspendSessionPrompts();
      Alert.alert(
        t('proPass.endedTitle'),
        change.switchedOff
          ? t('proPass.endedSwitchedBody', {
              name: change.switchedOff.profile.name,
              standard: displaySpecName(profileToSpec(change.switchedOff.standard)),
            })
          : t('proPass.endedBody'),
        [
          { text: t('proPass.keepFree'), style: 'cancel', onPress: acknowledgePassNotice },
          {
            text: t('proPass.seePlans'),
            onPress: () => {
              acknowledgePassNotice();
              openPassPaywall(navigation, 'pass_expired');
            },
          },
        ],
      );
    }).catch(() => undefined);
  }, [mode, entitlementLoaded]);

  return null;
}
