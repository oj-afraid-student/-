# 服务端题目依据

内容负责人：李梓禾；契约与提取：王宁岳。
question-bank.json 包含 Q01—Q24 原题、参考答案、解析、来源、拟定判定规则，样例文件保留 DRAFT 状态。正式导入使用已复核的发布清单，见[内容复核记录](../../docs/catalog-content-review.md)。
source-manifest.json 保存三份原文档的 SHA-256 及题号覆盖记录。
禁止客户端导入、禁止复制到 public；填空别名不声称穷尽所有数学等价写法，未匹配应待复核。
运行 `python scripts/import-question-contracts.py` 从仓库 DOCX 重建样例；重新生成后运行检查并格式化。

## 高考物理专题

选题来自 [YLXDXX 整理的高考物理档案](https://github.com/YLXDXX/gaokao-physics-archive/tree/212a753852ebf4ea02a70f8b2f1d6c7c6d511197)。项目负责人已确认取得整理者的使用许可。原卷编号、出处和知识点对应关系见 `physics-exam-index.json`。每题只计入一个主专题，12 个专题各 40 题，原有动量 30 题单独保留。

`physics-exam-release.json` 存放题面、评分规则、参考答案和来源。选项和填空按原卷答案标记整理，实验、计算和综合题由教师复核。解析栏提供考点回顾与题源链接，未收录整篇原仓库解析。按原卷难度系数分档，750 及以上为基础，500 至 749 为进阶，其余为综合。

题图保存在 `public/physics-content/exams/`。其中 2026 年湖北卷第 4 题的速度图按档案的 TikZ 坐标绘制。导入会按 `db/content-release.json` 校验题库、单元和题图。在 `platform` 下执行 `pnpm db:import-content`，重复导入保留已发布的试题版本与历史作答。若需修订已发布题目，请递增版本号并更新清单。
