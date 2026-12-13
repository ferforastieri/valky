import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

const compiled = ts.transpileModule(readFileSync('viewer/lib/navigation.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 },
}).outputText;
const { navigation } = await import('data:text/javascript;base64,' + Buffer.from(compiled).toString('base64'));
const none = { lights: false, camera: false, tv: false, location: false, notifications: false, alerts: false };

test('opening restricted links preserves overview and system even with no modules', () => {
  for (const route of ['devices', 'family', 'events']) {
    const result = navigation(route, none);
    assert.equal(result.page, 'overview');
    assert.equal(result.empty, true);
    assert.deepEqual(Object.keys(result.visible).filter(key => result.visible[key]), ['overview', 'system']);
  }
  assert.equal(navigation('system', none).page, 'system');
});

test('revocation, history and restored permissions follow the effective profile', () => {
  for (const [flag, route] of Object.entries({
    camera: 'devices', tv: 'devices', lights: 'devices', location: 'family', notifications: 'events',
  })) {
    const enabled = { ...none, [flag]: true };
    const open = navigation(route, enabled);
    assert.equal(open.page, route);
    assert.equal(open.empty, false);
    const revoked = navigation(open.page, none);
    assert.equal(revoked.page, 'overview');
    assert.equal(navigation(route, none).visible[route], false);
    const restored = navigation(revoked.page, enabled);
    assert.equal(restored.page, 'overview');
    assert.equal(restored.visible[route], true);
  }
});
