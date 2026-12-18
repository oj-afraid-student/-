import type { Subject } from '@/shared/contracts';
import type { BankUnit } from '@/shared/contracts/paper';
import { mathTopics } from '@/shared/math-topics';
import { physicsTopics } from '@/shared/physics-topics';

export function groupBankUnits(subject: Subject, units: BankUnit[]) {
  const topics = subject === 'MATH' ? mathTopics : physicsTopics;
  const remaining = new Map(units.map((unit) => [unit.id, unit]));
  const groups: { title: string; units: BankUnit[] }[] = [];
  for (const topic of topics) {
    const ordered: BankUnit[] = [];
    for (const id of topic.unitIds) {
      const unit = remaining.get(id);
      if (!unit) continue;
      ordered.push(unit);
      remaining.delete(id);
    }
    if (ordered.length) groups.push({ title: topic.title, units: ordered });
  }
  if (remaining.size) groups.push({ title: '其他单元', units: [...remaining.values()] });
  return groups;
}
