import type { StudyProblem } from '@/shared/study-contract';

// Preserve powers and signs. Only fold notation that has the same geometric meaning.
export function mathText(text: string) {
  return text
    .replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹]+/g, (digits) => '^' + digits.normalize('NFKC'))
    .normalize('NFKC')
    .replace(/\\(?:left|right)\b|\\[()[\],;!]|\s/g, '')
    .replace(/\\(?:mathrm|text|overline)\{([^{}]+)\}/g, '$1')
    .replace(/\^\{?(?:\\circ|°)\}?|\\circ/g, '°')
    .replace(/\\angle/g, '∠')
    .replace(/\\(?:perp|bot)/g, '⊥')
    .replace(/\\(?:parallel|Vert)|平行于?/g, '∥')
    .replace(/\\(?:triangle|bigtriangleup)|△|Δ/g, '三角形')
    .replace(/\^\{?\\prime\}?|\\prime|[′’]/g, "'")
    .replace(/\\sqrt(?:\{(\d+)\}|(\d))/g, (_, group, digit) => '√' + (group ?? digit))
    .replace(/\\(?:d|t)?frac\{(√?\d+)\}\{(\d+)\}/g, '$1/$2')
    .replace(/_\{?(\d+)\}?/g, '$1')
    .replace(/[$]/g, '')
    .replace(/[−－—–]/g, '-');
}

function clauses(text: string) {
  // OCR often writes the list separator in “M,N 分别为 AB,CD 的中点” as a comma.
  return text
    .replace(/([A-Z]\d*),(?=(?:点|边|线段)?[A-Z]+\d*(?:分别|的?中点|的?动点|上))/g, '$1、')
    .split(/[,。;\n]/)
    .filter(Boolean);
}
const questionStart = /\([1一]\)|求证|证明|试求|求解|求(?!和)|试确定|试判断/;
export function matchingInput(problem: StudyProblem) {
  const statement = mathText(problem.text.replace(/\r?\n/g, ';'));
  const start = statement.search(questionStart);
  const given = (s: string) => s.split(questionStart, 1)[0];
  const conditions = problem.conditions.flatMap((s) => clauses(given(mathText(s))));
  const stem = clauses(given(statement));
  const goals = [start < 0 ? '' : statement.slice(start), ...problem.questions.map(mathText)].join(
    ';',
  );
  return { conditions, stem, goals };
}
export type MatchingInput = ReturnType<typeof matchingInput>;

// An edited value for the same fact supersedes its transcription. Conflicting
// candidates within the chosen source must all pass, never just the first one.
export function factRows(input: MatchingInput, subject: RegExp) {
  const rows = input.conditions.filter((c) => subject.test(c));
  return rows.length ? rows : input.stem.filter((c) => subject.test(c));
}
export function hasFact(input: MatchingInput, subject: RegExp, value = subject) {
  const rows = factRows(input, subject);
  return rows.length > 0 && rows.every((row) => value.test(row));
}

const solidTerms = [
  ['box', /长方体|正方体|立方体|矩形六面体/],
  ['right_rhombic_prism', /直四棱柱|直棱柱/],
  ['prism', /棱柱/],
  ['pyramid', /棱锥|四面体/],
  ['cylinder', /圆柱/],
  ['cone', /圆锥(?!台)/],
  ['hemisphere', /半球/],
  ['sphere', /(?<!半)球/],
  ['rectangle', /矩形|长方形|正方形/],
  ['triangle', /三角形/],
  ['polygon', /四边形|菱形|梯形/],
] as const;
export function plannerMatchingHints(problem: StudyProblem) {
  const { stem, conditions, goals } = matchingInput(problem);
  const given = [...conditions, ...stem].join(';');
  return {
    givens: [...new Set([...conditions, ...stem])],
    goals,
    // Hints only: e.g. a right quadrangular prism needs a rhombic base for that skill.
    candidateSkills: solidTerms
      .filter(([, pattern]) => pattern.test(given + ';' + goals))
      .map(([skill]) => skill)
      .filter((skill) => skill !== 'right_rhombic_prism' || given.includes('菱形')),
  };
}
