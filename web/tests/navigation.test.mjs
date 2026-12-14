import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

const compiled = ts.transpileModule(readFileSync('viewer/lib/routes.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 },
}).outputText;
const { visiblePages, dockPages, resolvePage } = await import('data:text/javascript;base64,' + Buffer.from(compiled).toString('base64'));
const none = { lights: false, camera: false, tv: false, location: false, notifications: false, alerts: false };
const access = (features = none, viewRules = false) => ({ admin: false, features, viewRules });

test('opening restricted links preserves overview and settings even with no modules', () => {
  const member = access();
  for (const route of ['devices', 'family', 'events']) {
    assert.equal(resolvePage(`#${route}`, member), 'overview');
    assert.equal(visiblePages(member).includes(route), false);
  }
  assert.deepEqual(visiblePages(member), ['overview', 'profile', 'settings']);
  assert.deepEqual(dockPages(member), ['overview', 'profile', 'settings']);
  assert.equal(resolvePage('#settings', member), 'settings');
});

test('revocation, history and restored permissions follow the effective profile', () => {
  for (const [flag, route] of Object.entries({
    camera: 'devices', tv: 'devices', lights: 'devices', location: 'family', notifications: 'events',
  })) {
    const enabled = access({ ...none, [flag]: true });
    assert.equal(resolvePage(`#${route}`, enabled), route);
    assert.equal(visiblePages(enabled).includes(route), true);
    const revoked = access();
    assert.equal(resolvePage(`#${route}`, revoked), 'overview');
    assert.equal(visiblePages(revoked).includes(route), false);
    // Ao restaurar, a rota revogada continua na visão geral: nada salta sozinho.
    assert.equal(resolvePage('#overview', enabled), 'overview');
    assert.equal(visiblePages(enabled).includes(route), true);
  }
});
