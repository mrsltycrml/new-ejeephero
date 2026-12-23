import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import ts from 'typescript';

test('an existing unverified account can request a code and refresh its profile after verification', async () => {
  const source = readFileSync(new URL('../src/screens/auth/VerifyEmailScreen.tsx', import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source, { compilerOptions: {
    jsx: ts.JsxEmit.React, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true,
  } });
  let cursor = 0;
  const state: unknown[] = [];
  const react = {
    createElement: (type: unknown, props: unknown, ...children: unknown[]) => ({ type, props, children }),
    useRef: (current: unknown) => state[cursor++] ??= { current },
    useState: (initial: unknown) => {
      const index = cursor++;
      return [state[index] ?? initial, (value: unknown) => { state[index] = value; }];
    },
  };
  const exports: Record<string, any> = {};
  const modules: Record<string, unknown> = {
    react,
    'react-native': { View: 'View', Platform: { OS: 'web' } },
    'react-i18next': { useTranslation: () => ({ t: (key: string) => key }) },
    './AuthUI': { AuthPage: 'Page', AuthNotice: 'Notice', AuthField: 'Field', AuthAction: 'Action', AuthLink: 'Link', authStyles: {} },
  };
  new Function('require', 'exports', outputText)((name: string) => modules[name], exports);

  const requests: unknown[] = [];
  let outcome = 'unverified';
  const address = {
    emailAddress: 'test@example.com',
    async prepareVerification(params: unknown) { requests.push(params); },
    async attemptVerification(params: unknown) { requests.push(params); return { verification: { status: outcome } }; },
  };
  function find(node: any, kind: string): any {
    if (!node || typeof node !== 'object') return undefined;
    return node.type === kind ? node.props : node.children?.map((child: any) => find(child, kind)).find(Boolean);
  }
  function control(kind: string) {
    cursor = 0;
    return find(exports.default({ address, refreshProfile: async (fresh: boolean) => requests.push({ fresh }), signOut: async () => {} }), kind);
  }

  assert.equal(control('Field'), undefined);
  await control('Action').onPress();
  assert.deepEqual(requests, [{ strategy: 'email_code' }]);
  control('Field').onChangeText('123456');
  await control('Action').onPress();
  assert.deepEqual(requests.at(-1), { code: '123456' });
  assert.equal(requests.length, 2);
  outcome = 'verified';
  await control('Action').onPress();
  assert.deepEqual(requests.slice(-2), [{ code: '123456' }, { fresh: true }]);
});
