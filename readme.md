# TJMJ — 桃江经典王麻将

TJMJ 是一款基于 Vue 3 和 Node.js 的桃江麻将 Web 应用，支持单机、四人联机、观战、房间规则配置、聊天、表情和实时语音。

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

```mermaid
flowchart LR
    B["浏览器 / Vue 3"] <-->|WSS JSON| S["Node.js / ws"]
    B <-->|RTC| V["Agora / WebRTC"]
    S --> R["GameRoom 权威状态机"]
    R --> H["HuCalculator / RuleChecker"]
```

## 目录结构

```text
frontend/
  src/App.vue                 主界面和单机流程
  src/core/                   规则引擎前端入口
  src/ai/NpcStrategy.js       NPC 策略
  src/network/client.js       WebSocket 客户端
server/
  index.js                    WebSocket 服务入口
  GameRoom.js                 联机房间状态机
  game/                       权威规则引擎
  tests/                      Node 测试
docs/
  SOFTWARE_SPECIFICATION.md   软件规格说明书
  manual/                     用户和技术手册
```

## 本地开发

要求：

- Node.js 20 或更高版本；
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

运行服务端规则和状态机测试：

```powershell
node --test server/tests/*.test.mjs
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
node --test server/tests/*.test.mjs
npm run build --prefix frontend
```

## 免责声明

本项目仅用于个人娱乐、学习和软件工程研究。实际玩法可能因地区、牌桌约定而不同，请以参与者共同确认的规则为准。
