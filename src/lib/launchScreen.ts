/**
 * 启动图收起时机：原生端在收到通知前不画窗口，系统启动图会一直盖着，
 * 所以用户看到的第一帧就是排好版的首屏，中间没有灰屏和空页。
 * 原生端自带超时兜底，JS 没来得及通知也不会一直停在启动图。
 */

import { NativeModules, Platform } from 'react-native';

interface NativeLaunchScreenModule {
  contentReady?(): void;
}

let released = false;

/** 新的一次界面启动（App 组件重新挂载）开始时调用。 */
export function resetLaunchScreen(): void {
  released = false;
}

/** 首屏内容已排好：再等两帧，确保最后一次原生布局已经落地。重复调用无副作用。 */
export function releaseLaunchScreen(): void {
  if (released || Platform.OS !== 'android') return;
  released = true;
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      const mod = (NativeModules as { LaunchScreenModule?: NativeLaunchScreenModule })
        .LaunchScreenModule;
      mod?.contentReady?.();
    });
  });
}
