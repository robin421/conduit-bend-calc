/**
 * Web 固定下载 banner 的纯文案与持久化常量（不依赖 react-native，便于单测）。
 */

/** 下载 banner 文案 */
export interface DownloadBannerCopy {
  /** 主标题 */
  title: string;
  /** 副标题：一句话卖点 */
  subtitle: string;
  /** CTA 按钮文字 */
  button: string;
  /** 手机窄屏只显示一行的短标题 */
  mobileTitle: string;
}

/** Android 移动设备：强调 Google Play 离线版与配电房断网秒算 */
export const DOWNLOAD_BANNER_COPY: DownloadBannerCopy = {
  title: 'Conduit Bend Calc for Android',
  subtitle: 'Zero signal? Works 100% offline in electrical rooms & basements',
  button: 'GET APP',
  mobileTitle: 'Get Android Offline App',
};

/**
 * 桌面端：同样引导去 Google Play（Play 网页版可直接把 App 装到用户的安卓手机上），
 * 不再只提示加书签。
 */
export const DOWNLOAD_BANNER_COPY_DESKTOP: DownloadBannerCopy = {
  title: 'Conduit Bend Calc for Android',
  subtitle: 'Install free from Google Play to your phone. Works 100% offline on job sites',
  button: 'GET APP',
  mobileTitle: 'Get Android Offline App',
};

export const DOWNLOAD_BANNER_COPY_ES: DownloadBannerCopy = {
  title: 'Conduit Bend Calc para Android',
  subtitle: '¿Sin señal? Funciona 100% sin conexión en cuartos eléctricos y sótanos',
  button: 'OBTENER',
  mobileTitle: 'App Android sin conexión',
};

export const DOWNLOAD_BANNER_COPY_DESKTOP_ES: DownloadBannerCopy = {
  title: 'Conduit Bend Calc para Android',
  subtitle: 'Instálala gratis desde Google Play en tu teléfono. Funciona 100% sin conexión en obra',
  button: 'OBTENER',
  mobileTitle: 'App Android sin conexión',
};

export type ClientDeviceType = 'android' | 'desktop';

/** 根据 userAgent 判定当前访客设备类型（iOS 不展示 banner，由调用方提前排除）。 */
export function detectClientDevice(userAgent?: string): ClientDeviceType {
  const ua = (
    userAgent ||
    (typeof navigator !== 'undefined' ? navigator.userAgent : '') ||
    ''
  ).toLowerCase();
  if (/android/i.test(ua)) return 'android';
  return 'desktop';
}

/** 获取对应设备类型 + 语言的横幅文案 */
export function getDownloadBannerCopy(device: ClientDeviceType, lang: 'en' | 'es' = 'en'): DownloadBannerCopy {
  const es = lang === 'es';
  switch (device) {
    case 'android':
      return es ? DOWNLOAD_BANNER_COPY_ES : DOWNLOAD_BANNER_COPY;
    case 'desktop':
      return es ? DOWNLOAD_BANNER_COPY_DESKTOP_ES : DOWNLOAD_BANNER_COPY_DESKTOP;
  }
}

/** 关闭后写入 localStorage 的 key：存关闭时间戳 */
export const DOWNLOAD_BANNER_DISMISS_KEY = 'cbc_banner_dismissed';

/** 关闭后多少天内不再展示 */
export const DOWNLOAD_BANNER_DISMISS_DAYS = 7;
