# 知序 · 立体几何学生端正式工程 v2.0

`v2.0` 是本阶段版本标识。

本目录是独立 Next.js 正式工程。中期准备已结束，本轮按契约 v2 推进完整项目的学生端前端，覆盖六个知识单元、24 题与八种题型。安装、运行、构建、数据库和测试均以 `platform/` 为工作目录。代码不读取或打包仓库根目录现有 `src/`、`data/`、`index.html` 或构建脚本。

前端功能与联调说明见 [前端交接](docs/frontend-handoff.md)。默认请求 `/api/v1`，四个真实学生认证接口、两个知识接口和五个练习、提交与查询接口均已接通。实现和验证见[练习服务交接](docs/practice-handoff.md)。真实数据库启动、认证与验证方式见 [认证交接](docs/auth-handoff.md)。先进行本地页面开发时，显式启用 `ZHIXU_DEV_FIXTURES=1` 后运行 `pnpm dev`，在注册页自行创建开发账号。此模式的数据仅在内存中保存，重启后清空，生产环境始终禁用。

## 2026-11-08 前端接入进展

李梓禾基于 `cfede3e` 完成前端接入与恢复增强：真实账号、24 题八题型、三种组题、原答案重试、手动查询提交状态、固定版本原题回看、换版/下架重练和手机操作已在隔离 PostgreSQL 验收。开发样例回归另行通过。六单元和 24 题的正式导入见[数据库说明](db/README.md)。

见 [使用说明与操作步骤](docs/frontend-user-guide.md) 和 [本轮验收记录与截图](docs/frontend-integration-verification.md)。

## v2.0 完成情况与实现缺口

当前完成的是正式学生端的前端和隔离开发环境流程：注册/登录/退出、六单元学习、24 题八题型作答、三种选题模式、本机草稿、提交恢复、结果三态、历史分页及当前结果错题重练。接口调用按契约 v2 封装；开发服务中的记录刷新和重登可保留，服务重启后清空。

当前正式工程**没有上传题目入口**，历史 V1.0 的伪上传与预设解析未迁入本工程。真实学生认证与 PostgreSQL 账号、会话持久化已接通；多题型存储由 002 迁移提供，五个练习业务 API 与真实答卷持久化已接通；正式启动使用 `pnpm db:import-content` 加载已复核内容。题目上传与 OCR/解析、条件确认和个人资料库、交互模型重构、知识画像及个性化测验也尚未完成。

v2.0 是当前开发成果归档，不能等同于完整产品上线。完整的已完成范围、理想目标缺口、体验命令与验证边界见 [仓库根 README](../README.md)。

## 首次启动

要求：Node.js **24.22.2**、pnpm **12.16.1**。项目通过 `.node-version`、`.nvmrc`、`packageManager` 和锁文件记录版本。

在 WSL 中，从已克隆的仓库进入正式工程：

```bash
cd ~/projects/-/platform
pnpm install --frozen-lockfile
test -f .env.local || cp .env.example .env.local
pnpm dev
```

浏览器打开 <http://localhost:3000> 进入学生端。健康接口位于 `/api/v1/health`；该接口成功只表示应用服务可访问，不表示数据库或真实业务已经实现。

如果本机尚未安装 pnpm，可在安装对应 Node.js 后运行：

```bash
npm install --global pnpm@12.16.1
```

本次 WSL 的 Node.js 与 pnpm 安装在当前用户的 `~/.local/bin`。若当前终端找不到命令，先执行：

```bash
export PATH="$HOME/.local/bin:$PATH"
```

其他成员按自己系统安装相同版本。使用 nvm 的成员可在本目录运行 `nvm install`、`nvm use`。Windows PowerShell 复制配置文件使用 `Copy-Item .env.example .env.local`。

开发样例模式无需数据库、老师服务器或 AI 密钥。真实模式使用 PostgreSQL。按[数据库说明](db/README.md)完成迁移和内容导入后，即可登录、学习、作答及回看历史。health 不检查数据库。

教师端初版支持教师登录、建班、成员管理及按任务查看学情。学生通过「我的班级」加入。开通教师账号、迁移数据库和联调任务快照见 [教师端班级与学情交接](docs/teacher-classroom-handoff.md)。

V4 已接通分类选题、组卷双版本预览、草稿与任务发布、学生作答、教师查看答案和人工复核反馈。升级前执行 `pnpm db:migrate` 应用004/005；页面入口、权限、接口与验收步骤见 [V4班级任务交接](docs/v4-classroom-tasks.md)。模型密钥及教师账号配置由各环境维护，不随代码提交。

### 学生个人知识图谱

组员拉取 `feature/platform-init` 后，在 `platform/` 目录使用已配置的 PostgreSQL 连接运行 `pnpm db:migrate`，应用迁移 `006_classroom_member_knowledge_graph.sql`。

用教师账号登录，依次进入「教师工作台 → 班级工作台 → 选择班级 → 班级成员 → 查看知识图谱」。选择数学或物理后可查看学生作答统计，点击「编辑图谱」可修改并保存。学生从「我的班级 → 个人知识图谱」查看本人在该班级的版本。

### 班级整体画像

教师可在班级详情点击「查看班级画像」，分学科查看本班参与情况、正确率和薄弱知识点。无需额外迁移，统计口径见[班级整体画像](docs/teacher-classroom-handoff.md#班级整体画像)。

## 常用命令

| 命令                     | 用途                                          |
| ------------------------ | --------------------------------------------- |
| `pnpm dev`               | 本地开发                                      |
| `pnpm lint`              | 代码检查与导入边界检查                        |
| `pnpm typecheck`         | 生成 Next.js 路由类型，再执行 TypeScript 检查 |
| `pnpm format`            | 格式化本工程                                  |
| `pnpm format:check`      | 检查格式                                      |
| `pnpm test`              | PostgreSQL 约束、迁移与回滚测试，无需本地服务 |
| `pnpm build`             | 生产构建                                      |
| `pnpm start`             | 运行已构建应用                                |
| `pnpm check`             | 顺序执行格式、代码、类型、测试、构建检查      |
| `pnpm db:check`          | 检查真实 PostgreSQL 连接                      |
| `pnpm db:migrate`        | 执行版本化 SQL 迁移                           |
| `pnpm db:seed`           | 幂等导入三个单元的元数据                      |
| `pnpm db:import-content` | 导入六单元并发布 24 道复核题                  |

## 分工与接入

以[学生端开发交接 v0.2](docs/student-practice-handoff-v0.2.md)和《学生端后续开发完整分工表》为准。

| 成员   | 当前维护范围                                    |
| ------ | ----------------------------------------------- |
| 穆泓烨 | 工程、CI、认证、数据库迁移、部署及运行交付      |
| 王宁岳 | v2 契约和类型、练习、判题、提交、结果和历史服务 |
| 赵景言 | 内容与题库、知识服务、学习与历史页面            |
| 李梓禾 | 公共前端、账号、练习和结果页面                  |

接入前阅读[协作约定](docs/collaboration.md)、[接口契约](docs/api.md)、[存储交接](docs/contracts/storage-handoff.md)和[数据库运行说明](db/README.md)。现有页面和样例可独立开发，正式验收时关闭开发样例。

## 管理员验收入口

使用真实数据库模式（ZHIXU_DEV_FIXTURES=0），完成迁移与题库导入。在 platform 目录使用项目指定的 Node 版本，给一次性初始化进程注入 DATABASE_URL 和 ZHIXU_ADMIN_PASSWORD（16–64 位随机密码），执行：

```sh
node --conditions=react-server scripts/admin-accounts.mjs
```

脚本在事务中新增 zhixu_admin、zx_demo_teacher、zx_demo_student 和一个已关联师生的体验班。仅首次执行，重名会回滚，不会接管已有账号。将输出的三个 ID 配置到服务端环境，已有 ZHIXU_ADMIN_IDS 时以英文逗号追加。移除初始化密码变量，重启应用。密码只通过私密渠道交付，不提交到仓库。正式部署使用 HTTPS。

访问 /login 登录 zhixu_admin，进入 /admin，先进入教师端发布任务，从侧栏返回管理员工作台，再进入学生端查看同一班级。体验身份仅允许使用预置账户，切换同步到同浏览器其他标签页。体验操作会写入数据库，题库与普通账号共用，请勿上传敏感资料。退出登录会结束整个会话。
