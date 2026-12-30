import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../../', import.meta.url).href);
const read = (path: string) => readFileSync(`${ROOT}${path}`, 'utf8');

// 补字体靠替换 Text 的 render。升级 React Native 后如果 Text 不再是 forwardRef，
// 替换会悄悄失效，文字又会被切掉，所以在这里拦住。
test('React Native 的 Text 仍可补默认字体', () => {
  const source = read('node_modules/react-native/Libraries/Text/Text.js');
  assert.match(source, /const Text:[\s\S]{0,200}?= React\.forwardRef\(/);
  assert.match(source, /useContext\(TextAncestor\)/);
  assert.match(read('node_modules/react-native/Libraries/Text/TextAncestor.js'), /export default/);
});

test('入口在加载界面之前补字体', () => {
  const entry = read('index.ts');
  const font = entry.indexOf("import './src/lib/defaultTextFont';");
  assert.ok(font >= 0 && font < entry.indexOf("import App from './App';"));
});
