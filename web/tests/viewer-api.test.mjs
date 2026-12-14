import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

const compiled = ts.transpileModule(readFileSync('viewer/lib/api.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 },
}).outputText;
const { API, cameraPayload, defaultAlertPresentation, rulePayload } = await import('data:text/javascript;base64,' + Buffer.from(compiled).toString('base64'));

function captured() {
  const calls = [];
  const original = globalThis.fetch;
  globalThis.fetch = async (url, options = {}) => {
    calls.push({ url, options, body: options.body ? JSON.parse(options.body) : undefined });
    return Response.json({ success: true, data: { id: 'ok' } });
  };
  return { calls, restore: () => { globalThis.fetch = original; } };
}

test('o painel usa os mesmos paths, verbos e payloads do aplicativo', async () => {
  const { calls, restore } = captured();
  try {
    const api = new API();
    api.token = 'cookie';
    await api.createCamera({ name: 'Sala', host: '192.168.0.20', username: 'u', password: 'p' });
    await api.updateCamera('c 1', { name: 'Sala', host: '192.168.0.21', username: '', password: '' });
    await api.controlLight('l 1', { power: true, brightness: 50 });
    await api.ptz('c1', 'move', 0.5, -0.4, 0.1);
    await api.gotoPreset('c1', 'p/1');
    await api.acknowledgeEvent('e1');
    await api.acknowledgeAllEvents();
    await api.favorite('camera', 'c1', true);
    await api.remoteText('r1', 'olá');
    await api.recipients('r1', ['u1', 'u2']);
    await api.savePersonalFeatures({ notifications: false });
    await api.saveFirebaseServiceAccount('eyJ4IjoxfQ==');
    await api.startServerUpdate();

    assert.equal(calls[0].url, '/api/v1/cameras');
    assert.equal(calls[0].options.method, 'POST');
    assert.equal(calls[0].options.headers['X-Valky-Viewer'], '1');
    assert.deepEqual(calls[0].body, { name: 'Sala', host: '192.168.0.20', username: 'u', password: 'p', alerts: defaultAlertPresentation });
    assert.equal('rtspUri' in calls[0].body, false);
    assert.equal(calls[1].url, '/api/v1/cameras/c%201');
    assert.equal(calls[1].options.method, 'PUT');
    assert.deepEqual(calls[1].body.alerts, defaultAlertPresentation);
    assert.equal(calls[2].url, '/api/v1/lights/l%201/state');
    assert.equal(calls[2].options.method, 'PUT');
    assert.deepEqual(calls[2].body, { power: true, brightness: 50 });
    assert.equal(calls[3].url, '/api/v1/cameras/c1/ptz');
    assert.deepEqual(calls[3].body, { action: 'move', pan: 0.5, tilt: -0.4, zoom: 0.1 });
    assert.equal(calls[4].url, '/api/v1/cameras/c1/ptz/presets/p%2F1/goto');
    assert.equal(calls[5].url, '/api/v1/events/e1/acknowledge');
    assert.equal(calls[5].options.method, 'POST');
    assert.equal(calls[5].options.body, undefined);
    assert.equal(calls[6].url, '/api/v1/events/acknowledge-all');
    assert.equal(calls[7].url, '/api/v1/favorites/camera/c1');
    assert.deepEqual(calls[7].body, { favorite: true });
    assert.equal(calls[8].url, '/api/v1/remotes/r1/text');
    assert.deepEqual(calls[8].body, { text: 'olá' });
    assert.equal(calls[9].url, '/api/v1/rules/r1/recipients');
    assert.deepEqual(calls[9].body, { recipientUserIds: ['u1', 'u2'] });
    assert.equal(calls[10].url, '/api/v1/settings/features/personal');
    assert.equal(calls[11].url, '/api/v1/settings/push');
    assert.deepEqual(calls[11].body, { serviceAccountBase64: 'eyJ4IjoxfQ==' });
    assert.equal(calls[12].url, '/api/v1/system/update');
  } finally { restore(); }
});

test('payload de câmera espelha CreateCameraRequest, sem rtspUri', () => {
  const alerts = { ...defaultAlertPresentation, alarmSound: 'ringtone', vibrate: false };
  const create = cameraPayload({ name: 'Sala', host: '192.168.0.20', username: 'u', password: 'p' });
  assert.deepEqual(create.alerts, defaultAlertPresentation);
  assert.equal('rtspUri' in create, false);
  const update = cameraPayload({ name: 'Sala', host: '192.168.0.21', username: '', password: '', alerts });
  assert.equal(update.alerts, alerts);
  assert.equal('rtspUri' in update, false);
});

test('payload de regra não inventa campos que o aplicativo não envia', () => {
  const payload = rulePayload({
    id: 'r1', name: 'Sala', cameraId: 'c1', detectorTypes: ['motion'],
    confirmations: 1, cooldownSeconds: 60, enabled: true,
    schedule: { days: [1], start: '08:00', end: '18:00', timezone: 'America/Sao_Paulo' },
    actions: { record: true, notify: true, alarm: false, recipientUserIds: ['u1'] },
  });
  assert.equal(payload.cameraId, 'c1');
  assert.deepEqual(payload.actions, {
    record: true, notify: true, alarm: false,
    alerts: { notificationTitle: '', notificationBody: '', alarmTitle: '', alarmBody: '', alarmSound: 'alarm', vibrate: true, fullScreen: true },
  });
  assert.equal('recipientUserIds' in payload.actions, false);
  assert.equal('enabled' in payload, false);
  const all = rulePayload({
    id: 'r1', name: 'Sala', cameraId: 'c1', detectorTypes: ['motion'],
    confirmations: 1, cooldownSeconds: 60, enabled: true,
    schedule: { days: [], start: '', end: '', timezone: '' },
    actions: { record: true, notify: true, alarm: false, recipientUserIds: null },
  }, true);
  assert.equal(all.actions.recipientUserIds, null);
});
