import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const source = await readFile(new URL('../src/shared/ui/math-text.tsx', import.meta.url), 'utf8');
const js = ts
  .transpileModule(source, {
    compilerOptions: {
      jsx: ts.JsxEmit.ReactJSX,
      module: ts.ModuleKind.ESNext,
      target: ts.ScriptTarget.ES2022,
    },
  })
  .outputText.replace(
    /from ['"]([^'"]+)['"]/g,
    (_all, specifier) => `from "${import.meta.resolve(specifier)}"`,
  );
const { MathText } = await import(
  'data:text/javascript;base64,' + Buffer.from(js).toString('base64')
);
function render(text) {
  return renderToStaticMarkup(React.createElement(MathText, null, text));
}

test('physics subscripts and their powers render as MathML rather than literal underscores', () => {
  const html = render('竖直分速度 v_y：由 v_y²=2g(h₁−h₂)，得 v_y=6.0m/s。');
  assert.match(html, /<msub>/);
  assert.match(html, /<msubsup>/);
  assert.doesNotMatch(html, /v_y/);
  assert.doesNotMatch(html, /<mfrac>/);
  assert.match(html, />\/<\/m[io]>/);
});

test('numeric, braced subscripts and ordinary mathematical fractions remain supported', () => {
  assert.match(render('v_0=8.0 km/h，v_{y}=6 m/s²'), /<msub>/);
  assert.match(render('体积为 1/3'), /<mfrac>/);
});

test('bare model LaTeX fractions and units render together without corrupting commands', () => {
  const html = render(String.raw`（2）\frac{5}{7}\\ \text{m}/s^2（约0.71 m/s²）`);
  assert.match(html, /<mfrac>/);
  assert.match(html, /<msup>/);
  assert.doesNotMatch(html, /katex-error/);
  assert.doesNotMatch(html.replace(/<annotation[\s\S]*?<\/annotation>/g, ''), /\\frac|\\text/);
});

test('standard LaTeX delimiters, existing dollar math and code stay intact', () => {
  for (const text of [
    String.raw`速度 \(v_y=\frac{5}{7}\,\mathrm{m}/s^2\)`,
    String.raw`$v_y=\frac{5}{7}$`,
  ]) {
    const html = render(text);
    assert.match(html, /<mfrac>/);
    assert.match(html, /<msub>/);
    assert.doesNotMatch(html, /katex-error/);
  }
  assert.match(render('代码 `v_y`'), /<code>v_y<\/code>/);
  assert.match(
    render('a_rel=0.8'),
    /<mrow><mi class="math-variable">r<\/mi><mi class="math-variable">e<\/mi><mi class="math-variable">l<\/mi><\/mrow>/,
  );
});
