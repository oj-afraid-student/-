export const SOLID_GEOMETRY = 'solid-geometry';

export const mathTopics = [
  {
    id: SOLID_GEOMETRY,
    title: '立体几何',
    unitIds: [
      'SG-01',
      'SG-02',
      'SG-03',
      'SG-05',
      'SG-06',
      'SG-07',
      'SG-08',
      'SG-09',
      'SG-10',
      'SG-11',
      'E1',
      'E2',
      'E3',
      'E4',
      'E5',
    ],
  },
  {
    id: 'triangle-solving',
    title: '解三角形',
    unitIds: ['JT-01', 'JT-02', 'JT-03', 'JT-04', 'JT-05'],
  },
  { id: 'sequences', title: '数列', unitIds: ['SL-01', 'SL-02', 'SL-03', 'SL-04', 'SL-05'] },
  { id: 'probability-statistics', title: '概率与统计', unitIds: ['PS-01', 'PS-02'] },
  {
    id: 'conic-sections',
    title: '圆锥曲线与解析几何',
    unitIds: ['CC-01', 'CC-02', 'CC-03', 'CC-04', 'CC-05'],
  },
  {
    id: 'functions-derivatives',
    title: '函数与导数',
    unitIds: ['FD-01', 'FD-02', 'FD-03', 'FD-04', 'FD-05'],
  },
];

export type MathTopic = (typeof mathTopics)[number];
export const MATH_TOPIC_PARAM = 'mathTopic';

export function findMathTopic(id: unknown) {
  return mathTopics.find((topic) => topic.id === id);
}

export function mathTopicForUnits(unitIds: readonly string[]) {
  if (!unitIds.length) return undefined;
  return mathTopics.find((topic) => unitIds.every((id) => topic.unitIds.includes(id)));
}

export function mathTopicHref(path: '/learn' | '/knowledge-map', id: string) {
  return path + '?' + new URLSearchParams({ [MATH_TOPIC_PARAM]: id });
}
