import { strict as assert } from 'node:assert';
import { createHash } from 'node:crypto';

const draftRoot = 'fixtures/server/math-topic-drafts/';
const diagram = /\\(?:texfigure|includegraphics)(?:\[[^\]]*\])?\{[^{}]*\}/gu;
const blankMarker = /\\fillinblank\{\}/gu;
const sourceMath = (text) =>
  text
    .replace(/\\([()\[\]])/gu, (_, delimiter) => ('()'.includes(delimiter) ? '$' : '$$'))
    .replace(/\\(R|N|Z|Q)(?![A-Za-z])/gu, (_, symbol) => '\\mathbb{' + symbol + '}')
    .replace(/\\e(?![A-Za-z])/gu, '\\mathrm{e}')
    .replace(/\\circled\{([1-9])\}/gu, (_, digit) => '①②③④⑤⑥⑦⑧⑨'[Number(digit) - 1]);

function withoutFigureGroups(text) {
  const start = /\\examfiguregroup\{[^{}]+\}\{/gu;
  for (const match of text.matchAll(start)) {
    let end = match.index + match[0].length;
    let depth = 1;
    while (depth && end < text.length) {
      if (text[end] === '{') depth++;
      if (text[end] === '}') depth--;
      end++;
    }
    assert.equal(depth, 0, '题图分组未闭合');
    return text.slice(0, match.index) + withoutFigureGroups(text.slice(end));
  }
  return text;
}

function renderTable(_, columns, body) {
  const columnCount = (columns.match(/[clr]/gu) ?? []).length;
  const rows = body
    .replace(/\\(?:hline|cline\{[^{}]+\})/gu, '')
    .trim()
    .split(/\\\\(?:\[[^\]]*\])?/gu)
    .filter((row) => row.trim())
    .map((row) => {
      const cells = row.split('&').flatMap((cell) => {
        const span = cell.trim().match(/^\\multicolumn\{(\d+)\}\{[^{}]*\}\{([^{}]*)\}$/u);
        return span ? [span[2], ...Array(Number(span[1]) - 1).fill('')] : [cell.trim()];
      });
      assert.equal(cells.length, columnCount, '统计表单元格和列数不一致');
      return cells
        .map((cell) =>
          sourceMath(cell)
            .replace(/\$/gu, '')
            .replace(/[\p{Script=Han}，。；、：（）％]+/gu, (text) => '\\text{' + text + '}')
            .replace(blankMarker, '\\text{〔空〕}'),
        )
        .join(' & ');
    });
  return '\n\n$$\n\\begin{array}{' + columns + '}' + rows.join(' \\\\ ') + '\\end{array}\n$$\n\n';
}

function questionMarkdown(raw) {
  let blank = 0;
  let depth = 0;
  let insideMath = false;
  let questionNumber = 0;
  const content = withoutFigureGroups(raw)
    .replace(diagram, '')
    .replace(/\\(?:begin|end)\{center\}/gu, '')
    .replace(/\\renewcommand\{\\arraystretch\}\{[^{}]+\}/gu, '')
    .replace(/\\begin\{tabular\}\{([^{}]+)\}([\s\S]*?)\\end\{tabular\}/gu, renderTable)
    .replace(
      /\\(?:begin|end)\{(?:enumerate|circlelist)\}(?:\[[^\]]+\])?|\\item\b|\\[()[\]]|\\fillinblank\{\}/gu,
      (token) => {
        if (token.startsWith('\\begin')) {
          depth++;
          return '\n';
        }
        if (token.startsWith('\\end')) {
          depth--;
          return '\n';
        }
        if (token === '\\item') return depth === 1 ? '\n（' + ++questionNumber + '）' : '\n　• ';
        if (token === '\\(' || token === '\\[') {
          insideMath = true;
          return token === '\\(' ? '$' : '\n\n$$\n';
        }
        if (token === '\\)' || token === '\\]') {
          insideMath = false;
          return token === '\\)' ? '$' : '\n$$\n\n';
        }
        const label = '〔空' + ++blank + '〕';
        return insideMath ? '\\text{' + label + '}' : label;
      },
    );
  return { stem: sourceMath(content).trim(), blank, questionNumber };
}

function publishedQuestion(draft, read) {
  const rawStem =
    draft.type === 'FILL_BLANK' && !draft.stem.includes('\\fillinblank{}')
      ? draft.stem.replace('（\\quad）', '\\fillinblank{}')
      : draft.stem;
  const { stem, blank, questionNumber } = questionMarkdown(rawStem);
  const { id, version, subject, type, title, knowledgeIds, unitIds, sourceLabel } = draft;
  const difficulty = type === 'COMPREHENSIVE' ? 'COMPREHENSIVE' : 'INTERMEDIATE';
  const figures = draft.figures.map((figure) => {
    assert.match(figure.id, /^[a-z0-9-]+$/u);
    const src = '/math-topics/' + figure.id + '.png';
    const hash = createHash('sha256')
      .update(read('public' + src))
      .digest('hex');
    assert.equal(hash, figure.sha256, id + ' 配图摘要');
    return { id: figure.id, src, alt: figure.alt, caption: figure.caption };
  });
  const question = {
    id,
    version,
    subject,
    type,
    title,
    stem,
    difficulty,
    knowledgeIds,
    unitIds,
    figures,
    sourceLabel,
  };
  const answerText = draft.reference?.answerText;
  const reference = {
    answerText: answerText ? sourceMath(answerText) : '请查阅题源解析中的分步解答。',
    explanation: [draft.review.sourceNote, '[查看题源解析](' + draft.source.referenceUrl + ')']
      .filter(Boolean)
      .join('\n\n'),
  };
  let grading = { mode: 'REVIEW_REQUIRED' };
  if (type === 'SINGLE_CHOICE' || type === 'MULTIPLE_CHOICE') {
    question.options = draft.options.map(({ id, text }) => ({ id, text: sourceMath(text) }));
    assert.match(answerText, type === 'SINGLE_CHOICE' ? /^[A-D]$/u : /^[A-D]{2,4}$/u, id);
    assert.equal(new Set(answerText).size, answerText.length, id);
    grading = { mode: 'CHOICE_SET', correctOptionIds: [...answerText] };
  } else if (type === 'FILL_BLANK') {
    assert.ok(blank > 0, id + ' 缺少填空位');
    question.blanks = Array.from({ length: blank }, (_, offset) => ({
      id: 'blank-' + (offset + 1),
      label: '第 ' + (offset + 1) + ' 空',
      valueCount: 1,
      unordered: false,
      unit: null,
    }));
    // Exact matches can be graded safely. Other equivalent expressions stay reviewable.
    const values = answerText.split(/[，；](?![^\\]*\\\))/u).map((value) =>
      value
        .trim()
        .replace(/^\\\(|\\\)$/gu, '')
        .trim(),
    );
    const numericOnly =
      values.length === blank && values.every((value) => /^[-+\d./]+$/u.test(value));
    grading = {
      mode: 'ALIASES_OR_REVIEW',
      blanks: question.blanks.map(({ id }, index) => ({
        blankId: id,
        acceptedValues: [numericOnly ? [values[index]] : []],
      })),
    };
  } else {
    assert.equal(type, 'COMPREHENSIVE', id);
    question.parts = Array.from({ length: Math.max(1, questionNumber) }, (_, offset) => ({
      id: 'part-' + (offset + 1),
      prompt:
        questionNumber > 1 ? '写出第 ' + (offset + 1) + ' 问的解答过程。' : '写出完整解答过程。',
    }));
  }
  return {
    question,
    reference,
    grading,
    source: {
      document: draft.source.questionUrl,
      questionId: id,
      note: [sourceLabel, draft.source.verifiedQuestionUrl, draft.source.correction]
        .filter(Boolean)
        .join(' '),
    },
    publicationStatus: 'PUBLISHED',
  };
}

export function readMathTopics(read) {
  const { topics } = JSON.parse(read(draftRoot + 'index.json'));
  const units = [];
  const bank = [];
  for (const { file, topicId, questionCount } of topics) {
    if (!file) continue;
    assert.match(file, /^[a-z-]+\.json$/u);
    const topic = JSON.parse(read(draftRoot + file));
    assert.equal(topic.topicId, topicId);
    assert.equal(topic.questions.length, questionCount);
    units.push(
      ...topic.units.map(({ sections, ...unit }) => ({
        ...unit,
        subject: 'MATH',
        extension: false,
        figures: [],
        summary: sections.map(({ title }) => title).join('、'),
        sections: sections.map(({ id, title, scope, boundary }) => ({
          id,
          title,
          paragraphs: ['学习范围：' + scope, '辨析：' + boundary],
        })),
      })),
    );
    bank.push(...topic.questions.map((draft) => publishedQuestion(draft, read)));
  }
  return { units, bank };
}
