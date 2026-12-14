import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

const compiled = ts.transpileModule(readFileSync('viewer/lib/dialog.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 },
}).outputText;
const { shouldClearDetails } = await import('data:text/javascript;base64,' + Buffer.from(compiled).toString('base64'));

test('close atrasado não limpa um diálogo que já foi reaberto', () => {
  // O comportamento antigo limpava sempre; aqui o diálogo reaberto continua
  // com o formulário novo.
  const oldBehavior = (_dialogOpen) => true;
  assert.equal(oldBehavior(true), true);
  assert.equal(shouldClearDetails(true), false);
});

test('close de verdade limpa o conteúdo quando o diálogo continua fechado', () => {
  assert.equal(shouldClearDetails(false), true);
});
