import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

const compiled = ts.transpileModule(readFileSync('viewer/lib/camera-stats.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 },
}).outputText;
const { dayInterval, hourInterval } = await import('data:text/javascript;base64,' + Buffer.from(compiled).toString('base64'));

test('intervalo por dia mantém a contagem real da barra', () => {
  const bucket = dayInterval('2026-12-14', 3);
  assert.ok(bucket);
  assert.equal(bucket.start, '2026-12-14T00:00:00.000Z');
  assert.equal(bucket.end, '2026-12-15T00:00:00.000Z');
  assert.equal(bucket.count, 3);
  // O comportamento antigo criava o bucket com zero e o badge mostrava
  // "0 eventos" mesmo com eventos na lista.
  assert.notEqual(bucket.count, 0);
});

test('intervalo por hora mantém a contagem real da barra', () => {
  const bucket = hourInterval(9, 7, new Date('2026-12-14T15:30:00Z'));
  assert.equal(bucket.start, '2026-12-14T09:00:00.000Z');
  assert.equal(bucket.end, '2026-12-14T10:00:00.000Z');
  assert.equal(bucket.count, 7);
});

test('dia inválido não abre intervalo', () => {
  assert.equal(dayInterval('nao-e-data', 2), null);
});

test('gráfico entrega a contagem real ao bucket do intervalo', () => {
  const source = readFileSync('viewer/main.ts', 'utf8');
  assert.match(source, /data-day="\$\{e\(item\.date\)\}" data-count="\$\{item\.count\}"/);
  assert.match(source, /data-hour="\$\{hour\}" data-count="\$\{count\}"/);
  assert.match(source, /dayInterval\(button\.dataset\.day/);
  assert.match(source, /hourInterval\(hour, Number\(button\.dataset\.count/);
  assert.doesNotMatch(source, /count: 0/);
});
