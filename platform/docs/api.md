# 业务接口契约 v2：全量 24 题

维护：王宁岳。依据 `../../docs/李梓禾_知识点文档/详细版/` 三份 DOCX。
本契约包含接口定义、共享类型、可追溯数据与开发样例；当前已实现 health、四个真实学生认证接口、两个知识接口及下表五个练习/提交/查询接口。实现和验证见[练习服务交接](practice-handoff.md)。
本契约替代原先固定五道单选题的业务契约；多题型数据库迁移见[存储交接](contracts/storage-handoff.md)，知识内容及正式题库按[数据库说明](../db/README.md)导入。真实认证说明见 [auth-handoff.md](auth-handoff.md)。

教师端初版沿用这组认证接口。正式认证的 `CurrentUser` 包含由服务端配置判定的 `role`（`STUDENT` 或 `TEACHER`）。班级和学情接口见[教师端班级与学情交接](teacher-classroom-handoff.md)。

## 统一规则

- 前缀 `/api/v1`，JSON；成功 `{ data, error: null }`，失败 `{ data: null, error: { code, message } }`。
- ID 是不透明字符串，题号 Q01—Q24 与知识点 G1-01 等是业务编码；fixture-* 仅为样例，不是生产 UUID。
- 时间为带时区 ISO 8601。正文、公式以 Unicode 纯文本传递，不包含可执行 HTML。
- 除注册、登录外均需会话；退出允许无会话并幂等返回成功。Cookie 由认证模块设置，DTO 不返回令牌或密码。
- 注册用户名 trim 后转小写，4—20 位 ASCII 字母、数字、下划线；密码不 trim，8—64 字符。客户端与服务端双重校验。
- 资源归属仅由登录用户判断，个人练习、结果的越权和不存在均返回 404。拒绝请求中的 userId、score、correctAnswer 等额外字段。
- 以下请求列出的可选字段之外均必填；未列出的字段拒绝。无请求体接口不发送 JSON body。
- 数组的题号、题项、空号、分问编号不可重复；数字参数为整数。文本答案 trim 后非空，每个值最多 200 字符；理由和每问过程最多 10000 字符；提交 JSON 最多 1 MiB，超出返回 400。

## 11 个接口

共享类型位于 `src/shared/contracts/learning.ts`，下面响应类型指 data，均套 ApiResponse。

| 方法与路径                 | 请求                         | 成功响应                       | HTTP                   | 实现负责人 |
| -------------------------- | ---------------------------- | ------------------------------ | ---------------------- | ---------- |
| POST /auth/register        | Credentials                  | CurrentUser；不自动登录        | 201                    | 穆泓烨     |
| POST /auth/login           | Credentials                  | CurrentUser；建立会话          | 200                    | 穆泓烨     |
| POST /auth/logout          | 无                           | LogoutResult                   | 200                    | 穆泓烨     |
| GET /auth/me               | 无                           | CurrentUser                    | 200                    | 穆泓烨     |
| GET /knowledge-points      | 无                           | KnowledgeSummary[]，order 升序 | 200                    | 赵景言     |
| GET /knowledge-points/:id  | 单元 ID：SG-01/02/03、E1/2/3 | KnowledgeDetail                | 200                    | 赵景言     |
| POST /practices            | CreatePracticeRequest        | Practice                       | 201                    | 王宁岳     |
| GET /practices/:id         | 本人 practice ID             | Practice                       | 200                    | 王宁岳     |
| POST /practices/:id/submit | SubmitPracticeRequest        | SubmitPracticeResult           | 首次 201、相同重试 200 | 王宁岳     |
| GET /me/submissions        | page、pageSize               | HistoryPage                    | 200                    | 王宁岳     |
| GET /me/submissions/:id    | 本人 submission ID           | SubmissionDetail               | 200                    | 王宁岳     |

每个入口都有请求/响应配对样例：`fixtures/api/scenarios.json`。样例与共享 DTO 保持一致；真实认证、知识与练习路由均遵循本契约。
知识单元返回 3 个核心单元与 3 个拓展单元；15 个细分知识点位于 sections。目录与详情中的 questionIds 随当前已发布题目版本更新，与单元选题使用相同的题目范围。学习例题属于学习内容，不重复作为额外练习编号。
知识内容允许讲解例题；未提交练习响应不得包含参考答案、解析或判题规则。不能在学生端通过题号导入服务端答案库。

## 创建练习：取消五题限制

```json
{ "mode": "ALL" }
```

返回每个题号最新已发布版本，按 Q 编号排序；草稿新版不遮蔽已发布旧版；本次完整开发样例为 24 题。

```json
{ "mode": "FILTERED", "knowledgePointId": "SG-02", "difficulty": "INTERMEDIATE", "count": 3 }
```

FILTERED 的单元、难度、questionTypes、count 均可选，筛选条件之间为 AND，questionTypes 内为 OR；不设置 count 返回全部匹配题。
单元筛选按 question.unitIds 成员关系，跨单元题去重；不按单一主知识点丢弃交叉题。
设置 count 时取按题号排序的前 count 题，不隐式随机。count 为 1—100 的整数；题量不足返回 409，空匹配返回 404。

```json
{ "mode": "EXPLICIT", "questionIds": ["Q02", "Q06", "Q14", "Q24"] }
```

EXPLICIT 指定 1—100 个不重复题号，按请求顺序返回；不存在或未发布题返回 404，不能静默省略。
从预览开始练习时可传 `questionVersions`，按 `questionIds` 的顺序填写公开版本号。版本已变化时返回 409，客户端重新加载预览。
ALL 或未设置 count 的 FILTERED 匹配超过 100 题时返回 400，要求缩小范围，不隐式截断；设置 count 时按明确请求取前 count 题。100 是本版接口上限，不是题库总量上限。
不接受旧版只有 knowledgePointId 的请求，不默认退回五题。ALL 不接受任何筛选字段。
创建时保存题序和不可变题目版本，totalCount = items.length；提交时不重新抽题或读取新版答案。

## 题目与作答结构

PublicQuestion.type 与 Answer.type 必须一致；完整逐题映射见 [question-matrix.md](contracts/question-matrix.md)。

| 类型              | 作答字段                                | 校验与判定                                                           |
| ----------------- | --------------------------------------- | -------------------------------------------------------------------- |
| SINGLE_CHOICE     | selectedOptionId                        | 必须是该题的一个选项；确定性判题                                     |
| MULTIPLE_CHOICE   | selectedOptionIds[]                     | 非空、无重复、均为合法选项；忽略顺序，完全相同集合才正确；不计部分分 |
| FILL_BLANK        | blanks[{blankId, values[]}]             | 恰好覆盖所有空，值数量与 valueCount 一致；按下述规则匹配             |
| JUDGMENT_REASON   | judgments[{statementId, value, reason}] | 两条判断各有布尔值及理由，整体待复核；不能仅看布尔值算整题正确       |
| PROOF             | parts[{partId,text}]                    | 按该题 parts 完整提交推理过程，待复核                                |
| PROOF_CALCULATION | 同上                                    | 证明/识别与计算分别保存，待复核                                      |
| EXPLORATION_PROOF | 同上                                    | 位置结论与证明分别保存，待复核                                       |
| COMPREHENSIVE     | 同上                                    | Q24 三问全部保留，待复核                                             |

提交请求为 `{ answers: [{ practiceItemId, answer }] }`，必须恰好覆盖本次练习全部题项，不能把 Q01 当成 practiceItemId。
空答、漏题、多题、无效选项、类型错配、遗漏分问均返回 400，整次不保存。本轮不支持跳过题目或服务端草稿。
Q06 三个空分别存交线、交线、关系；Q14 一个空内存两个距离，unordered=true，不能只写一个可能值。
单位由 blank.unit 给出，输入值不带单位。根式可输入 `√3/3` 或 `sqrt(3)/3`；不要求浏览器求值。

填空样例的服务端 acceptedValues 是明确的等价写法列表。规范化仅执行 Unicode NFKC、去首尾与内部空白、将全角斜线转为 `/`；保留大小写，不运行 eval 或任意数学表达式。
每个 values 元素必须一一匹配一个 acceptedValues 组；unordered=true 使用不重复的一一集合匹配。全部空匹配才 CORRECT。
未匹配的合法表达式进入 PENDING_REVIEW，而非直接判错，避免把未枚举的等价式当错。数学表达式引擎不在此次交付范围。

## 状态、分数与重试

- practice.status：OPEN → SUBMITTED，只表示提交是否完成。
- submission.gradingStatus：GRADED 或 PENDING_REVIEW，与练习状态独立。
- 单题 evaluation 为 CORRECT/INCORRECT/PENDING_REVIEW。待复核的 isCorrect 和 score 都为 null。
- 暂定按题计数：每道完整题 1 分，无分问权重或部分分。maxScore=totalCount。
- gradedCount+pendingCount=totalCount；correctCount 只统计已判正确题，不把待复核计错。
- 有待复核题时总 score=null；全部判完才 score=correctCount。页面显示“已判 11 题、待复核 13 题”，不能显示“11/24 最终成绩”。
- 全量示例故意给出 11 道客观题匹配答案，13 道需要推理过程的题保持待复核；这些数据不是实际学生成绩。
- 证明、判断理由等仅保存、展示参考解析供复核；此次未提供教师批改接口，也不声称待复核会自动完成。人工复核录入与权限留给后续独立任务。
- 相同答案重试返回同一 submissionId。题项/分问数组按 ID 比较，多选与无序填空按集合比较；文本使用上述规范化后比较，不用数学等价性判断是否同一次提交。
- 已提交且答案改变返回 409；重做创建新 practice。并发提交先锁定本人 practice 行，再查询已有提交；事务与 practice_id 唯一约束保证只有一个结果。
- 校验、判题、答案保存、结果保存、状态更新必须在同一事务内完成；失败不部分保存。客户端不确定是否保存成功时用原答案重试。
- 已提交的 GET practice 仍返回无答案题目和 submissionId，解析仅从本人结果接口读取。

## 学习画像

`GET /me/progress`（完整路径 `/api/v1/me/progress`）返回当前登录学生的 `StudentProgress`。接口使用 `private, no-store`，按数据库当前已提交答卷计算。

- `submissionCount` 是已提交练习数。 `overall` 汇总每道题的作答，`points` 按原题版本的知识标签汇总。一次提交中的同一道题最多计一次，在每个关联知识点也各计一次。
- `attemptCount` 包括待复核题。 `gradedCount` 只纳入已明确判对或判错的题。 `accuracy` 为 `correctCount / gradedCount`，取值 0 到 1，无判定数据时为 `null`。
- 每个知识点返回样本状态。未作答为 `NO_ATTEMPTS`，有作答但已判定题次少于 `minimumGradedCount`（当前为 3）为 `INSUFFICIENT_EVIDENCE`，达到门槛为 `ENOUGH_EVIDENCE`。最近作答可从 `latestSubmissionId` 回看。
- 汇总直接使用现有提交、逐题作答和题目版本表，从 002 迁移起即可读取既有记录。新提交或判定更新在事务提交后反映到下一次请求。

`GET /me/progress/recommendations` 返回最多 6 道同学科的已发布题，附对应知识点正确率、已判题次和证据不足标记。按知识点正确率从低到高匹配，题目仅含学生可见字段。没有已判样本或没有匹配题时返回空列表。

`POST /me/progress/diagnosis` 重新读取本人作答统计，调用现有服务端模型生成复习和练习建议。报告附服务端统计作为依据，证据不足的知识点保留标记。没有已判知识点时返回 400，跳过模型调用。模型配置、超时和返回异常沿用统一模型错误。

这三个接口均支持可选 `subject=MATH|PHYSICS`，默认数学。接口只读取当前登录用户数据，接受空请求体。

## 历史与错误

page 默认 1、pageSize 默认 20，page≥1，1≤pageSize≤100；不接受小数、负数、非数字字符串和额外查询参数。
按 submittedAt 降序，再按 id 降序稳定排序。越界页或空历史返回 200、items=[]、真实 total。OPEN 练习不进入提交历史。

| 错误码              | HTTP | 典型情况                                      |
| ------------------- | ---- | --------------------------------------------- |
| VALIDATION_ERROR    | 400  | 非法字段、空数组、漏答、无效题型、超限        |
| UNAUTHENTICATED     | 401  | 未登录或登录凭据错误；不区分账号是否存在      |
| NOT_FOUND           | 404  | 单元/题目不存在、筛选无结果、个人记录不可访问 |
| CONFLICT            | 409  | 用户名重复、已提交后改答案、匹配题量不足      |
| NOT_IMPLEMENTED     | 501  | 业务入口尚未实现                              |
| SERVICE_UNAVAILABLE | 503  | 数据库不可用或暂时无法保存                    |
| INTERNAL_ERROR      | 500  | 未分类异常，不泄露内部堆栈                    |

完整异常响应见 `fixtures/api/errors.json`。类型只描述结构，正式五个练习/查询路由已实现严格运行时校验。

## 数据与上下游

- 赵景言：维护内容复核、导入和统一 catalog；`PracticeCatalogPort.listPublished()` 返回按题号排序的最新已发布版本，`loadQuestionVersions(versionIds)` 按内部 UUID 原序读取且允许下架版本；当前最小 SQL 适配器位于 `server/practice/catalog.ts`；source-manifest 保留原文件哈希；正式导入使用[已复核内容](catalog-content-review.md)，发布状态以数据库为准。原图 A 已从 DOCX 无改动提取到 public/geometry，保持 A₁ 等标记，不套用旧 ABCD-EFGH 命名。
- 穆泓烨：提供 requireCurrentUser、事务与新版持久化结构；迁移需求见 [storage-handoff.md](contracts/storage-handoff.md)。正式练习服务使用 001 + 002，不能只运行旧 001。
- 李梓禾：按 type 渲染不同作答控件，使用 fixtures/api 的样例；只导入 shared/contracts，不能导入 fixtures/server。提交后显示待复核状态，最终结果不能只呈现分数。
- 王宁岳：已实现五个正式路由、运行时校验、判题、事务提交与查询，保持现有共享 DTO 和38份样例不变。catalog 发布状态为 `DRAFT | PUBLISHED`，`StoredQuestionVersion.versionId` 是不对客户端暴露的内部 UUID。

## 简版错题与重练

结果只将 INCORRECT 归入错题；PENDING_REVIEW 不进入错题。现有前端用 EXPLICIT 和原题号创建新练习，读取当前最新已发布版本并保留原结果。某题无任何已发布版本时整次创建返回404，不静默省略。下架不阻止既有练习提交和旧结果读取。本轮不提供指定旧版本重练、跨历史错题检索或人工批改接口。

团队对接状态：本分支未更改现有公开DTO或11个入口；catalog内部签名及重练版本规则已有实现和测试，仍需按[团队v0.2](student-practice-handoff-v0.2.md)第5节与相关负责人共同核对，不能将本地实现记录当作全员验收结论。
