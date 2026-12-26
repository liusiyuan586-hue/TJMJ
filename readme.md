# TJMJ — 桃江经典王麻将

[在线试玩](https://liusiyuan586-hue.github.io/TJMJ/) · [完整规则](桃江麻将完整规则说明_v1.0.md) · [对局回放](#对局记录与回放) · [未来开发方向](#未来开发方向)

TJMJ 是一款用浏览器就能玩的桃江麻将游戏。你可以和三位 NPC 练牌，也可以创建四人房间，和朋友约定规则、语音交流。牌局结算后，从大厅打开「我的数据」，就能回看四家在每一步的手牌和操作。

> 本项目仅供个人娱乐、学习和规则研究，不涉及商业赌博。

## 文档

- [对局记录、回放和个性化 NPC 样本](docs/HISTORY.md)：本机保存、Railway 与 Supabase 配置、访问和验收。
- [软件规格说明书](docs/SOFTWARE_SPECIFICATION.md)：功能需求、完整规则、架构、状态机、流程图、时序图、协议、测试和部署。
- [桃江麻将完整规则说明 v1.0](桃江麻将完整规则说明_v1.0.md)：规则基线。
- [架构说明](ARCHITECTURE.md)：历史架构背景和模块介绍。
- `docs/manual/`：中英文用户与技术手册。

规则冲突时，以 `桃江麻将完整规则说明_v1.0.md` 为准；开发和验收以软件规格说明书为入口。

## 功能

- 108 张万、条、筒麻将；
- 打骰、发牌、翻地、定王；
- 王可作为原牌或万能牌；
- 吃、碰、直杠、暗杠、补杠和抢杠；
- 杠后 1/2/3 张候选牌与连续杠；
- 平胡、硬庄、碰碰胡、清一色、七小对、将将胡、天地胡等；
- 扎鸟、组合番、逐家支付责任；
- 单机 NPC；
- 四人 WebSocket 联机；
- 观战、表情、文字聊天和语音；
- 断线重连；
- 手牌拖动与结算亮牌。

## 对局记录与回放

1. **找一局牌**　在大厅打开「我的数据」，按单机或联机筛选，查看每局的时间、胡牌类型和本人得分。
2. **回看关键一步**　打开牌局，拖动进度条或逐步前进、后退，也可以用 0.5× 至 4× 的速度播放。四家手牌按花色和点数整理，方便对照地牌、王牌、副露和弃牌池。
3. **导出个人样本**　在回放中导出本局，或在列表下方批量导出筛选范围内的本机记录。JSONL 文件每行对应一次本人自主出牌，仅包含决策时可见的信息、实际选择和最终净分等字段。当前不会自动训练模型。

本机回放最多保留最近 100 局。单机记录仅保存在当前浏览器，联机记录还会在结算后尝试归档到 Supabase，云端列表最多返回当前浏览器最近 50 局。参局玩家可以回看整局，观战者无法获取牌谱。

> 清除网站数据会同时删除本机记录和云端访问凭证，回放和云端凭证无法跨设备恢复。训练样本可以单独备份和恢复。详见[保存期限、隐私与样本格式](docs/HISTORY.md)。

## 我的数据

在大厅打开「我的数据」，切换到「战绩概览」，选择单机、联机或全部模式，再查看近 10 局、近 50 局或全部本机记录。面板只读取当前浏览器保存的最多 100 局，不额外查询云端。仅在云端可见的牌局不计入统计。

- **个人战绩**　胜率、自摸率和放炮率均以筛选后的已结算局数为分母。胡牌计胜，流局和诈胡也计入总局数与场均净分。放炮包含抢杠等单人赔付，一炮多响只计一局。
- **积分变化**　从零开始，按结算时间逐局累加本人净分。点击曲线或用左右按钮查看某局得分与当时的累计净分。
- **训练样本**　按导出规则统计可用的自主出牌条数、来源局数和单机、联机分布。

### 打法风格分析

在同一窗口切换到「打法风格分析」，沿用当前模式和局数筛选。

- **常见胡牌类型**　按本人胡牌局数统计牌型分布，一炮多响只取本人的牌型，组合牌型分别计数。
- **吃碰杠胡偏好**　对照实际发生次数和手动响应选择率。旧牌谱只用于实际次数，新版从本人手动选择时开始记录可选动作，包含「过」。
- **留牌习惯**　有其他牌可打时，统计保留王牌、对子、连张、一九牌和孤张的比例。

手动响应仅保存在本机。在「对局记录」展开「个性化 NPC 样本」即可分别导出出牌和响应数据，详见[统计口径与响应样本](docs/HISTORY.md#打法风格与响应样本)。

### 个人训练样本库

打开「我的数据」中的「样本库」，查看按单机、联机或全部模式累计的有效局数、出牌样本和响应样本。浏览器自动补录仍保存在本机的历史牌谱，并在后续结算时按局去重保存。样本独立于最近 100 局回放，不额外占用 Railway 和 Supabase 配额。

「打法风格分析」展示近期画像，「样本库」展示累计画像和听牌质量。画像比较庄闲吃碰杠选择、报听前后的熟张选择、清一色方向、王与拆牌习惯、不同阶段的孤张处理。每项均展示实际机会数。

**请定期使用「备份全部模式」下载全库文件。** 清除网站数据、浏览器回收空间或更换设备后，可用「恢复备份」合并自己的样本。训练导出文件和备份格式不同，详见[长期样本库](docs/HISTORY.md#长期样本库)。

## 未来开发方向

以下功能尚未上线，顺序会根据实战反馈和样本质量调整。

| 阶段 | 计划 | 玩家可以用它做什么 |
|---|---|---|
| 后续 | 个性化 NPC | 在本人主动选择后，用个人样本训练出牌策略，在未参与训练的牌局中检验效果，再与模拟自己打法的 NPC 对局 |
| 探索 | AI 辅助复盘 | 从回放进入关键决策，基于当时可见的牌面比较不同出牌选择及其影响 |

统计和分析优先在本机完成，尽量控制 Railway 和 Supabase 的资源用量。规则与工程方面将继续完善一炮多响结算展示、断线身份验证和单机状态机，详见[当前限制](#当前限制)。

## 联机房间配置

| 配置 | 可选值 |
|---|---|
| 总局数 | 4 / 8 / 16 / 1–100 自定义 |
| 后续庄家 | 赢家坐庄 / 随机坐庄 |
| 一炮多响 | 开 / 关 |
| 杠后补牌数 | 1 / 2 / 3 |
| 连续杠 | 开 / 关 |
| 豪华七小对 | 开 / 关 |
| 断线重连 | 开 / 关 |
| 扎鸟数 | 1 / 2 / 3 |

## 技术栈

| 层 | 技术 |
|---|---|
| 前端 | Vue 3、Vite 8、原生 CSS |
| 后端 | Node.js ESM、WebSocket (`ws`) |
| 规则 | 纯 JavaScript 回溯搜索 |
| NPC | 启发式出牌策略 |
| 语音 | Agora / WebRTC / TURN |
| 前端部署 | GitHub Pages + GitHub Actions |
| 联机服务 | Railway 托管 Node.js WebSocket 服务 |
| 牌谱存储 | 浏览器 IndexedDB、本局结算后由服务端写入 Supabase（仅联机） |

```mermaid
flowchart LR
    B["浏览器 / Vue 3"] <-->|WSS JSON| S["Node.js / ws"]
    B <-->|RTC| V["Agora / WebRTC"]
    S --> R["GameRoom 权威状态机"]
    R --> H["HuCalculator / RuleChecker"]
    B --> L["IndexedDB 本机记录"]
    S -->|联机牌谱归档与查询| D["Supabase"]
```

## 目录结构

```text
frontend/
  src/App.vue                 主界面和单机流程
  src/components/HistoryPanel.vue  对局列表与回放界面
  src/history.js              本机记录管理
  src/core/                   规则引擎前端入口
  src/ai/NpcStrategy.js       NPC 策略
  src/network/client.js       WebSocket 客户端
server/
  index.js                    WebSocket 服务入口
  GameRoom.js                 联机房间状态机
  replay.js                   前后端共享的牌谱与样本逻辑
  history.js                  云端牌谱读写
  history.sql                 Supabase 数据库初始化脚本
  game/                       权威规则引擎
  tests/                      Node 测试
docs/
  SOFTWARE_SPECIFICATION.md   软件规格说明书
  HISTORY.md                  牌谱存储、样本格式与联机验收
  manual/                     用户和技术手册
```

## 本地开发

要求：

- 推荐 Node.js 22.12 或更高版本，满足前端构建和后端运行要求；
- npm；
- 现代浏览器。

安装并启动服务端：

```powershell
cd server
npm install
npm start
```

另开一个终端启动前端：

```powershell
cd frontend
npm install
npm run dev
```

默认地址：

- 前端：`http://localhost:5173`
- 后端：`ws://localhost:8080`

Windows 也可以使用：

```powershell
.\start-all.bat
```

停止本地服务：

```powershell
.\stop-all.bat
```

## 环境变量

前端生产构建：

| 变量 | 用途 |
|---|---|
| `VITE_WS_URL` | 公网 WebSocket 地址，例如 `wss://example.com` |

后端语音和中继所需变量以 [server/index.js](server/index.js) 的读取逻辑为准。密钥不得写入源码或提交到 Git。

## 测试

运行规则、状态机、战绩统计和玩法示例测试

```powershell
node --test server/tests/*.test.mjs frontend/tests/*.test.mjs
node frontend/tests/guide-patterns.mjs
```

构建前端：

```powershell
npm run build --prefix frontend
```

当前测试覆盖：

- 跨花色顺子和吃牌拦截；
- 王作为原牌或万能牌；
- 将将胡、地胡、带王特殊牌型；
- 截图牌例回归；
- 补杠、抢杠、候选牌和重复响应；
- 自定义房间配置和流局庄家。

### 四 NPC 无界面测试

运行 100 局四 NPC 自动对局：

```powershell
npm run test:npc --prefix server
```

指定局数、随机种子和输出目录：

```powershell
node server/tools/npc-simulator.mjs --games 1000 --seed 20260723 --output tmp/npc-run
```

工具会生成：

- `events.jsonl`：摸牌、出牌、吃、碰、杠、胡和流局的逐事件日志；
- `summary.json`：胜率、平均回合、结束原因、出牌牌值和操作统计。

相同参数和随机种子可复现相同牌局，适合回归测试 NPC 策略。

## 部署

### GitHub Pages

推送或合并到 `main` 后，`.github/workflows/deploy.yml` 会：

1. 安装前端依赖；
2. 执行 `npm run build`；
3. 将 `frontend/dist` 发布到 GitHub Pages。

仓库需要在：

```text
Settings → Pages → Source
```

选择 `GitHub Actions`。

联机模式还必须在：

```text
Settings → Secrets and variables → Actions → Variables
```

配置：

```text
VITE_WS_URL=wss://你的后端地址
```

GitHub Pages 只托管静态前端，Node.js WebSocket 服务必须单独部署。

### Railway 与 Supabase

Railway 服务根目录设为 `server`，保持单实例运行。只使用本机记录时可以跳过数据库配置。

启用联机归档时，先在 Supabase 执行 [history.sql](server/history.sql)，再仅在 Railway 后端设置 `SUPABASE_URL` 和 `SUPABASE_SERVICE_ROLE_KEY`。服务端密钥不得放入前端、`VITE_` 变量或 Git 仓库。

按[四客户端联机验收步骤](docs/HISTORY.md#四客户端联机验收)检查结算、回放及访问权限。云端测试会写入真实记录，运行前请检查服务用量和免费额度。

### 手动构建

```powershell
npm run build --prefix frontend
```

产物位于 `frontend/dist/`。

## 规则开发约定

- 服务端是联机模式的权威来源；
- 所有胡牌必须由规则引擎复核；
- 顺子必须同花色；
- 王必须搜索“原牌”和“万能牌”解释；
- 副露必须参与清一色、碰碰胡和将将胡判定；
- 新增或修改规则时必须增加回归测试；
- 不要只修改 UI 而绕过服务端验证。

## 当前限制

- 诈胡“最少替换牌数下最高番”仍需进一步完善；
- 一炮多响的结算界面需要更完整地展示多名赢家；
- 断线身份恢复目前主要依赖昵称，生产环境应改为安全令牌；
- 单机流程仍集中在 `App.vue`，后续应拆分为独立状态机；
- 房间状态保存在单个 Node.js 进程内存中。

详细符合性与技术债见[软件规格说明书](docs/SOFTWARE_SPECIFICATION.md#14-当前实现符合性)。

## 贡献

欢迎提交 Issue 和 Pull Request。提交前请至少运行：

```powershell
node --test server/tests/*.test.mjs frontend/tests/*.test.mjs
node frontend/tests/guide-patterns.mjs
npm run build --prefix frontend
```

## 免责声明

本项目仅用于个人娱乐、学习和软件工程研究。实际玩法可能因地区、牌桌约定而不同，请以参与者共同确认的规则为准。
