import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

const compiled = ts.transpileModule(readFileSync('viewer/lib/routes.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 },
}).outputText;
const routes = await import('data:text/javascript;base64,' + Buffer.from(compiled).toString('base64'));
const { moduleAccess, visiblePages, dockPages, resolvePage, pageAllowed } = routes;

const access = (overrides = {}) => ({
  admin: false,
  viewRules: false,
  features: {
    lights: false, tv: false, camera: false, location: false,
    notifications: false, alerts: false, ...overrides,
  },
});

test('administrador recebe todos os módulos mesmo com chaves desligadas', () => {
  const value = moduleAccess(true, { lights: false, tv: false, camera: false, location: false, notifications: false, alerts: false });
  assert.deepEqual(value, { lights: true, tv: true, camera: true, location: true, notifications: true, alerts: true });
});

test('membro sem módulos mantém início, perfil e configurações', () => {
  const member = access();
  assert.deepEqual(visiblePages(member), ['overview', 'profile', 'settings']);
  assert.deepEqual(dockPages(member), ['overview', 'profile', 'settings']);
  assert.equal(pageAllowed('devices', member), false);
  assert.equal(resolvePage('#devices', member), 'overview');
  assert.equal(resolvePage('#events', member), 'overview');
  assert.equal(resolvePage('#family', member), 'overview');
});

test('módulos aparecem na ordem do app e desaparecem sem lacunas', () => {
  const member = access({ camera: true, lights: true, location: true, notifications: true });
  assert.deepEqual(visiblePages(member), ['overview', 'devices', 'events', 'family', 'profile', 'settings']);
  assert.deepEqual(dockPages(member), ['overview', 'family', 'profile', 'settings']);
  const onlyTv = access({ tv: true });
  assert.deepEqual(visiblePages(onlyTv), ['overview', 'devices', 'profile', 'settings']);
  assert.deepEqual(dockPages(onlyTv), ['overview', 'profile', 'settings']);
});

test('rota revogada volta para a visão geral e aliases continuam válidos', () => {
  const member = access({ camera: true, lights: true });
  assert.equal(resolvePage('#cameras', member), 'devices');
  assert.equal(resolvePage('#lights', member), 'devices');
  assert.equal(resolvePage('#system', member), 'settings');
  assert.equal(resolvePage('#places', access({ location: true })), 'family');
  assert.equal(resolvePage('#events', member), 'overview');
  assert.equal(resolvePage('#rules', member), 'overview');
  assert.equal(resolvePage('#nao-existe', member), 'overview');
});

test('regras seguem a permissão de visualização, separada dos módulos', () => {
  const member = access();
  member.viewRules = true;
  assert.ok(visiblePages(member).includes('rules'));
  assert.equal(resolvePage('#rules', member), 'rules');
  assert.equal(pageAllowed('rules', { ...member, viewRules: false }), false);
});
