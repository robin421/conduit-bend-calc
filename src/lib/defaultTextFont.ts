import { useContext, type Context, type ReactNode, type Ref } from 'react';
import { Text, type TextProps } from 'react-native';

import { fonts } from '../theme';

/**
 * 给没写 fontFamily 的 Text 补上应用字体。
 *
 * 主题（styles.xml）把系统控件字体换成了 IBM Plex Sans，但新架构量文字宽度时不看主题，
 * 用的是更窄的系统字体，画出来就会被切掉末尾（`50mm` 变成 `50m`）。
 * 写明字体后，测量和绘制用的才是同一种。嵌套的 Text 不补，继续继承外层字体。
 */
const TextAncestor: Context<boolean> = require('react-native/Libraries/Text/TextAncestor').default;
const BASE_STYLE = { fontFamily: fonts.sans };

type TextRender = (props: TextProps, ref: Ref<Text>) => ReactNode;

const target = Text as unknown as { render?: TextRender };
const originalRender = target.render;

if (originalRender) {
  target.render = function TextWithAppFont(props, ref) {
    const nested = useContext(TextAncestor);
    return originalRender(nested ? props : { ...props, style: [BASE_STYLE, props.style] }, ref);
  };
}
