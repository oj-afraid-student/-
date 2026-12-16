# 教师端班级与学情交接

## 本地运行

1. 连接真实 PostgreSQL，执行 `pnpm db:migrate`。如需正式题库，再执行 `pnpm db:import-content`。
2. 使用已有账号，或从注册页新建一个专用账号。由运行环境维护者根据 `app_user.id` 配置服务端变量 `ZHIXU_TEACHER_IDS`，多个账号用逗号分隔。重启应用后，教师用同一登录页进入 `/teacher`。新注册的普通账号进入学生端，可在「我的班级」输入 12 位班级码。
3. 教师只读取自己创建的班级，可以复制班级码、查询和移除成员，并打开已发布任务的学情。学生重复加入同一班级不会新增记录。加入码只在管理该班的教师接口中返回。

## 接口

| 操作                       | 方法和路径                                            | 输入            |
| -------------------------- | ----------------------------------------------------- | --------------- |
| 教师班级列表               | `GET /api/v1/teacher/classrooms`                      | 无              |
| 创建班级                   | `POST /api/v1/teacher/classrooms`                     | `{ name }`      |
| 班级详情、成员、已发布任务 | `GET /api/v1/teacher/classrooms/{id}`                 | 无              |
| 移除成员                   | `POST /api/v1/teacher/classrooms/{id}/members/remove` | `{ studentId }` |
| 任务学情                   | `GET /api/v1/teacher/classrooms/{id}/tasks/{taskId}`  | 无              |
| 学生已加入班级             | `GET /api/v1/me/classrooms`                           | 无              |
| 通过班级码加入             | `POST /api/v1/me/classrooms`                          | `{ joinCode }`  |

认证返回 `id`、`username` 和服务端判定的 `role`。会话仍使用现有 Cookie。无会话返回 401，角色不符返回 403，其他教师的班级或本班不存在的任务返回 404。任务端可在自己的数据库事务里调用 `requireManagedClassroom(client, user, id)`，再用 `listClassroomMembers(client, id)` 读取同一班级的名单。

## 查看班级成员的个人画像

从「班级成员」点「查看个人画像」，选择数学或物理。教师与学生本人对应学科的「学习画像」共用统计与页面组件，可以查看该学生账号的已提交练习数、累计作答题次、正确率和知识点掌握情况。教师页提供只读统计。

`GET /api/v1/teacher/classrooms/{id}/members/{studentId}/progress` 支持可选查询参数 `subject=MATH` 或 `subject=PHYSICS`，省略时仍返回跨学科累计统计。服务器在同一事务内校验教师身份、班级归属和当前成员关系，再读取统计。学生调用时返回 403，其他教师、非本班学生及已移除成员返回 404。

## 班级整体画像

教师在班级详情点击「查看班级画像」，可按数学或物理查看当前成员的参与情况、累计作答、班级正确率，以及各知识点的作答人数和正确率。

「薄弱知识点」至少有 2 名学生的作答已判定、累计至少 3 次判定，且正确率低于 60%。按正确率从低到高排列，首页显示前 5 个，明细表标记全部符合条件的知识点。样本不足时会明确提示。这个参考线用于帮助教师安排复习。

统计包含当前成员在所选学科已提交的自主练习与任务作答。正确率按答对题次除以已判定题次计算，未提交和待判定均不计入正确率。已移除成员不计入班级统计。

`GET /api/v1/teacher/classrooms/{id}/progress` 支持 `subject=MATH` 或 `subject=PHYSICS`，默认数学。仅本班教师可读取，接口仅返回班级汇总。使用已有数据库结构，无需额外迁移。

## 任务发布与学生练习接入

迁移 003 提供任务侧的最小关联表。草稿编辑、选题复核、发布和学生任务页由任务侧接入。

- 草稿使用 `classroom_task`，`published_at` 为空。发布时校验教师与班级归属，在一个事务内将当前成员写入 `classroom_task_student`，再把顺序和题目版本写入 `classroom_task_question`，最后设置 `published_at`。对已发布任务保留名单、题序和版本。班级日常加人、移人不会更改已发布任务名单。
- 学生从应交名单进入任务，按 `classroom_task_question` 创建对应的 `practice` 和 `practice_item`。写入 `classroom_task_practice` 后复用现有提交服务。同一个任务和学生只能关联一份练习。题目更新后继续使用发布时记录的版本。
- 学情以发布名单为分母，没有 `submission` 的学生为未提交。有提交但尚需复核的学生计入实交，只有非空 `score` 计入均分。每道题按它在快照版本上的知识标签计数，`is_correct` 为 NULL 的题次暂不参与正确率。同一道题关联多个知识点时，每个相关知识点各统计一次。
- 后续复核需要在同一事务内同步更新 `submission_answer.is_correct` 和 `submission.graded_count`、`submission.correct_count`。学情会读取更新后的实际结果。

## 验证

`node --test tests/classroom-service.test.mjs` 在隔离 PostgreSQL 兼容环境执行迁移并调用现有判题服务。样本应交 3 人、实交 2 人、待复核 1 人、未交 1 人，1 份有分数的提交均分为 2 分。题 Q01 和 Q02 所涉及的两个知识点分别为 2/3、1/1。覆盖学生和其他教师的越权请求，及移除成员后发布快照仍可回看。
