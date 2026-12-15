export const MOMENTUM_TOPIC = 'momentum';
export const PHYSICS_TOPIC_PARAM = 'physicsTopic';

const momentum = {
  id: MOMENTUM_TOPIC,
  title: '动量及其守恒定律',
  summary: '从动量、冲量与守恒条件出发，分析碰撞、反冲和多阶段运动。',
  unitIds: [
    'PH-SG-01',
    'PH-SG-02',
    'PH-SG-03',
    'PH-SG-04',
    'PH-SG-05',
    'PH-SG-06',
    'PH-SG-07',
    'PH-E1',
    'PH-E2',
    'PH-E3',
  ],
};
const topics = [
  ['KIN', '直线运动', 4],
  ['DYN', '相互作用与牛顿运动定律', 5],
  ['CUR', '曲线运动与万有引力', 4],
  ['ENE', '功与机械能', 4],
  ['EST', '静电场', 4],
  ['DCC', '直流电路与电学测量', 5],
  ['MAG', '磁场与带电粒子运动', 4],
  ['IND', '电磁感应、交变电流与电磁波', 5],
  ['WAV', '机械振动与机械波', 4],
  ['OPT', '光学', 4],
  ['THR', '热学', 4],
  ['MOD', '近代物理', 4],
] as const;

export const physicsTopics = [
  momentum,
  ...topics.map(([code, title, count]) => ({
    id: code.toLowerCase(),
    title,
    summary: undefined,
    unitIds: Array.from(
      { length: count },
      (_, index) => `PH-${code}-${String(index + 1).padStart(2, '0')}`,
    ),
  })),
];
export type PhysicsTopic = (typeof physicsTopics)[number];

export function findPhysicsTopic(id: unknown) {
  return physicsTopics.find((topic) => topic.id === id);
}

export function physicsTopicForCode(value: unknown) {
  if (typeof value !== 'string') return undefined;
  const code = value.replace(/^(?:unit|point):/, '');
  const newQuestion = /^PHY-([A-Z]{3})-\d{3}$/.exec(code);
  if (newQuestion) return findPhysicsTopic(newQuestion[1].toLowerCase());
  if (/^PHY-\d{2}$|^PH-G\d/.test(code)) return momentum;
  return physicsTopics.find((topic) =>
    topic.unitIds.some((id) => id === code || code.startsWith(id + '-')),
  );
}

export function physicsTopicHref(
  path: '/physics/learn' | '/physics/knowledge-map' | '/physics/question-bank',
  id: string,
) {
  return path + '?' + new URLSearchParams({ [PHYSICS_TOPIC_PARAM]: id });
}
