# TJMJ 桃江麻将软件规格说明书

> 文档类型：Software Specification（软件规格说明书）  
> 规格版本：1.0  
> 对应规则基线：`桃江麻将完整规则说明_v1.0.md`  
> 对应实现基线：当前仓库 `main` 分支代码  
> 适用范围：单机模式、联机模式、观战模式、规则引擎、结算、部署与运维

---

## 1. 文档目的

本文档用于统一产品、开发、测试和维护人员对 TJMJ 的理解，并作为以下工作的依据：

- 功能设计与验收；
- 桃江麻将规则实现；
- 前后端接口开发；
- 测试用例设计；
- 部署、运行和故障排查；
- 后续架构重构。

本文档使用以下规范性术语：

| 术语 | 含义 |
|---|---|
| 必须（MUST） | 不满足即违反规格 |
| 应当（SHOULD） | 推荐满足，偏离时需要说明原因 |
| 可以（MAY） | 可选能力 |

当规则文档与旧 README、历史说明或代码注释冲突时，以 `桃江麻将完整规则说明_v1.0.md` 为规则来源；当本文描述“当前实现状态”时，以仓库代码为准。

---

## 2. 产品概述

TJMJ 是一款面向四人桃江麻将的 Web 应用，提供：

- 单机模式：1 名真人玩家与 3 名 NPC 对局；
- 联机模式：4 名玩家通过 WebSocket 对局；
- 观战模式：查看联机房间公开状态；
- 吃、碰、杠、胡、王、地、扎鸟和组合计分；
- 房间规则配置；
- 表情、文字聊天、语音相关能力；
- 手牌拖动、牌墙和结算展示。

### 2.1 系统上下文图

```mermaid
flowchart LR
    P["玩家浏览器"] -->|HTTPS| FE["Vue 3 单页应用"]
    O["观战者浏览器"] -->|HTTPS| FE
    FE <-->|WSS / JSON| GS["Node.js 游戏服务器"]
    FE <-->|WebRTC / Agora| V["实时语音网络"]
    GS --> R["内存房间仓库"]
    GS --> T["TURN / Agora 凭据服务"]
    GH["GitHub Actions"] -->|构建并发布| PAGE["GitHub Pages"]
    PAGE --> FE
```

### 2.2 目标与非目标

目标：

- 正确实现规则基线；
- 服务端权威校验联机操作；
- 保证四人操作顺序和结算一致；
- 支持桌面和移动浏览器；
- 提供可追踪、可测试的规则模块。

当前非目标：

- 现金交易或商业赌博；
- 持久化账户、战绩或支付系统；
- 跨房间比赛和匹配系统；
- 反作弊平台级能力；
- 高可用分布式房间集群。

---

## 3. 用户角色与使用场景

| 角色 | 权限与目标 |
|---|---|
| 单机玩家 | 与 NPC 完成 16 局默认对局 |
| 联机房主 | 创建房间并锁定玩法配置 |
| 联机玩家 | 加入房间、完成吃碰杠胡及结算 |
| 观战者 | 查看公开牌局，不可执行游戏操作 |
| 运维人员 | 配置前端、WSS、语音凭据和部署 |
| 开发/测试人员 | 按规则文档验证牌型与状态机 |

### 3.1 顶层用户流程

```mermaid
flowchart TD
    A["进入首页"] --> B{"选择模式"}
    B -->|单机| C["创建本地牌局"]
    B -->|联机| D{"创建或加入房间"}
    B -->|观战| E["输入房间号"]
    C --> F["发牌与定王"]
    D --> G["等待四名玩家"]
    G --> F
    E --> H["订阅公开状态"]
    F --> I["循环摸打与响应"]
    I --> J{"胡牌或流局"}
    J --> K["结算与亮牌"]
    K --> L{"达到总局数？"}
    L -->|否| F
    L -->|是| M["整场结束"]
```

---

## 4. 功能需求

### 4.1 模式需求

#### FR-MODE-001 单机模式

- 系统必须生成完整的 108 张牌墙。
- 系统必须控制 3 名 NPC 的摸牌、出牌和响应。
- 单机规则判断必须使用共享规则引擎。
- 单机自摸时必须根据当前手牌复核，不能重复加入历史响应牌。

#### FR-MODE-002 联机模式

- 房间人数必须为 4 人。
- 服务端必须是手牌、轮次、操作和结算的权威来源。
- 所有客户端必须收到一致的公共状态。
- 私有手牌只能发送给对应玩家；观战状态可按产品设置展示。

#### FR-MODE-003 观战模式

- 观战者不得触发摸、打、吃、碰、杠、胡或支付。
- 观战者可以切换观察视角。
- 观战者必须接收牌墙、弃牌、副露、分数和当前行动者。

### 4.2 联机房间配置

房间配置必须在开局前锁定并同步给所有玩家。

| 配置项 | 类型 | 合法值 | 默认值 |
|---|---|---|---|
| `roundCount` | integer | 1–100；UI 预设 4/8/16/自定义 | 16 |
| `dealerMode` | enum | `winner` / `random` | `winner` |
| `multiHu` | boolean | 开/关 | false |
| `gangDrawCount` | integer | 1/2/3 | 1 |
| `continuousGang` | boolean | 开/关；仅补 1 张时有效 | false |
| `luxurySevenPairs` | boolean | 开/关 | false |
| `reconnect` | boolean | 开/关 | true |
| `birdCount` | integer | 1/2/3 | 1 |
| `zhaNiao` | boolean | 开/关 | true |

```mermaid
flowchart TD
    A["房主编辑配置"] --> B["前端校验"]
    B --> C["create_room(options)"]
    C --> D["服务端归一化并冻结"]
    D --> E["room_created(roomOptions)"]
    E --> F["room_players 广播"]
    F --> G["game_start 再次同步"]
```

---

## 5. 游戏规则规格

### 5.1 牌组与编码

牌组共 108 张，不含风牌和箭牌。

| 花色 | 编码 | 数字 |
|---|---:|---|
| 万 | 11–19 | 1–9 |
| 条 | 21–29 | 1–9 |
| 筒 | 31–39 | 1–9 |

每种牌 4 张。`2、5、8` 为将牌。

### 5.2 地与王

```mermaid
flowchart LR
    D["翻开的地牌"] --> N{"数字是否为 9？"}
    N -->|否| W["同花色，数字 + 1 = 王"]
    N -->|是| O["同花色 1 = 王"]
```

王有两种解释：

1. 作为其原本牌值；
2. 作为万能牌替代任意合法普通牌。

规则引擎必须枚举王的合法分配，并选择最终得分最高的解释。

### 5.3 发牌流程

```mermaid
sequenceDiagram
    participant D as 庄家
    participant P1 as 下家
    participant P2 as 对家
    participant P3 as 上家
    participant W as 牌墙
    D->>W: 掷两枚骰子
    W-->>D: 确定抓牌墙、起点、地牌位置
    loop 三轮
        W-->>D: 4 张
        W-->>P1: 4 张
        W-->>P2: 4 张
        W-->>P3: 4 张
    end
    W-->>D: 1 张
    W-->>P1: 1 张
    W-->>P2: 1 张
    W-->>P3: 1 张
    W-->>D: 额外 1 张
    Note over D,P3: 庄家 14 张，闲家各 13 张
```

### 5.4 正常回合

```mermaid
flowchart TD
    A["轮到玩家"] --> B{"手牌为 3n+1？"}
    B -->|是| C["从牌墙摸 1 张"]
    B -->|否| X["拒绝非法状态"]
    C --> D["检查立即胡牌"]
    D --> E["检查暗杠/补杠"]
    E --> F{"选择胡或杠？"}
    F -->|胡| G["结束本局"]
    F -->|杠| H["进入杠后候选流程"]
    F -->|否| I["打出 1 张"]
    I --> J["其他玩家响应"]
    J --> K["确定下一行动者"]
```

### 5.5 操作优先级

```mermaid
flowchart TD
    A["玩家 A 打牌"] --> B["检查三家胡牌"]
    B --> C{"有人胡？"}
    C -->|是| H["胡；同级按距离或一炮多响"]
    C -->|否| D["检查直杠"]
    D --> E{"有人杠？"}
    E -->|是| G["最近者杠"]
    E -->|否| P["检查碰"]
    P --> Q{"有人碰？"}
    Q -->|是| R["最近者碰"]
    Q -->|否| S["检查下家吃"]
    S --> T{"可吃？"}
    T -->|是| U["下家吃"]
    T -->|否| V["下家摸牌"]
```

优先级必须为：

```text
胡 > 杠 > 碰 > 吃
```

同级距离：

```text
出牌者下家 > 出牌者对家 > 出牌者上家
```

### 5.6 吃、碰、杠

| 操作 | 条件 | 后续 |
|---|---|---|
| 吃 | 仅下家；同花色连续三张 | 公开副露并出牌 |
| 碰 | 手牌有两张与弃牌相同 | 公开副露并出牌 |
| 直杠 | 手牌有三张与弃牌相同，杠后仍听牌 | 进入杠后候选 |
| 暗杠 | 手牌四张相同，杠后仍听牌 | 暗置并进入候选 |
| 补杠 | 已碰牌 + 自摸第四张，杠后仍听牌 | 可被抢杠 |

王参与吃碰杠时只能作为原牌。

### 5.7 听牌与锁定

听牌集合：

```text
T = { t ∈ 所有合法牌值 | 手牌 + t 可构成合法胡牌 }
```

报听或开杠后：

- 保存当时听牌集合 `T`；
- 必须摸什么打什么；
- 不得通过吃碰改变牌型；
- 只能胡 `T` 中的牌；
- 连续杠仅在配置允许且补牌数为 1 时可发生。

### 5.8 杠后候选流程

```mermaid
stateDiagram-v2
    [*] --> RollDice: 开杠
    RollDice --> RevealCandidates: 定位并翻 1/2/3 张
    RevealCandidates --> GangPlayerCheck
    GangPlayerCheck --> Won: 开杠者选择可胡牌
    GangPlayerCheck --> NextCheck: 放弃
    NextCheck --> WonByOther: 其他玩家选择可胡牌
    NextCheck --> NextCheck: 当前玩家放弃且未检查完
    NextCheck --> DiscardCandidates: 四人均放弃
    Won --> [*]
    WonByOther --> [*]
    DiscardCandidates --> NextPlayerTurn
    NextPlayerTurn --> [*]
```

```mermaid
sequenceDiagram
    participant G as 开杠者
    participant S as 服务端
    participant P1 as 下家
    participant P2 as 对家
    participant P3 as 上家
    G->>S: gang
    S->>S: 掷骰并翻候选牌
    S-->>G: gang_draw_prompt
    alt 开杠者胡
        G->>S: gang_draw_choice(tile)
        S->>S: 杠上花结算
    else 开杠者放弃
        G->>S: gang_draw_choice(null)
        S-->>P1: gang_draw_prompt
        P1->>S: 选择或放弃
        S-->>P2: gang_draw_prompt
        P2->>S: 选择或放弃
        S-->>P3: gang_draw_prompt
        P3->>S: 选择或放弃
    end
```

支付责任：

- 开杠者胡：自摸，三家分别支付，计算杠上花；
- 其他玩家胡：开杠者承担三家应付总额，不算杠上花；
- 无人胡：候选牌进入不可响应弃置区，轮到开杠者下家。

### 5.9 抢杠

```mermaid
flowchart TD
    A["玩家准备开杠"] --> B{"杠类型"}
    B -->|暗杠| C["不可抢，直接开杠"]
    B -->|直杠| D["先检查弃牌是否被胡"]
    D --> E["胡优先；原出牌者支付"]
    B -->|补杠| F["检查其余玩家抢杠"]
    F --> G{"有人可胡？"}
    G -->|否| H["完成补杠"]
    G -->|是| I["距离最近或一炮多响"]
    I --> J["补杠者全赔三家总额"]
```

抢杠是带王抓炮的例外：除天胡、天天胡外，带王也可以抢杠。

### 5.10 普通胡牌判定树

```mermaid
flowchart TD
    A["输入当前手牌、副露、王、地、上下文"] --> B{"牌值和牌数合法？"}
    B -->|否| Z["不能胡"]
    B -->|是| C["统计王和真实地牌"]
    C --> D["枚举王作原牌/万能牌数量"]
    D --> E{"地胡或黑天胡？"}
    E -->|是| K["记录合法解释"]
    E -->|否| F{"将将胡？"}
    F -->|是| K
    F -->|否| G{"七小对？"}
    G -->|是| K
    G -->|否| H{"存在 258 将对？"}
    H -->|否| Q{"可用任意对子且最终为碰碰胡或清一色？"}
    Q -->|否| D
    Q -->|是| I
    H -->|是| I["递归拆解剩余刻子/同花色顺子"]
    I --> J{"拆解成功？"}
    J -->|否| D
    J -->|是| K
    K --> L["统计碰碰胡、清一色等叠加牌型"]
    L --> M["判定硬庄与抓炮资格"]
    M --> N["计算解释总分"]
    N --> O{"还有解释？"}
    O -->|是| D
    O -->|否| P["选择最高分解释"]
```

### 5.11 王搜索状态

```mermaid
stateDiagram-v2
    [*] --> CountWang
    CountWang --> OriginalOnly: wildCount = 0
    OriginalOnly --> Mixed: wildCount = 1..N-1
    Mixed --> WildOnly: wildCount = N
    OriginalOnly --> Evaluate
    Mixed --> Evaluate
    WildOnly --> Evaluate
    Evaluate --> Candidate: 合法
    Evaluate --> Reject: 非法
    Candidate --> BestScore
    Reject --> NextInterpretation
    NextInterpretation --> Mixed
    BestScore --> [*]: 枚举完成
```

### 5.12 特殊牌型

| 牌型 | 成立条件 | 基础番 | 可叠加 | 抓炮 |
|---|---|---:|---|---|
| 平胡 | 258 将 + 四句话 | 1 | 是 | 王作万能时否 |
| 碰碰胡 | 除对子外全为刻/杠；对子可为任意相同牌 | 2 | 是 | ≤2 王可 |
| 清一色 | 手牌及副露同花色；对子可为任意相同牌 | 2 | 是 | ≤2 王可 |
| 七小对 | 14 张组成 7 对 | 2 | 是 | ≤2 王可 |
| 豪华七小对 | 七小对含四张相同牌且配置开启 | 3（当前默认表） | 是 | ≤2 王可 |
| 将将胡 | 手牌及副露全为 2/5/8，王可替代 | 2 | 是 | ≤2 王可 |
| 起手胡 | 庄家起手 14 张合法胡 | 2 | 是 | 自摸 |
| 天胡 | 三王且牌型合法 | 3 | 是 | 否 |
| 天天胡 | 四王且牌型合法 | 5 | 是 | 否 |
| 地胡 | 自己摸牌后，14 张中有三张真实地牌 | 2 | 是 | 否；带拖后按实际牌型 |
| 黑天胡 | 首轮无王、无 258、无完整句 | 2 | 是 | 首轮 |

> 规则文档允许番值由配置表统一定义；上表记录当前实现默认值。

### 5.13 抓炮资格判定树

普通弃牌先检查该玩家的过胡记录。仅记录有资格抓炮却放弃的牌值（含超时和改选副露），按座位分别累计。提示、提交及吃碰后复核均不得胡已记录的弃牌。吃碰、出牌、他人摸牌不清除记录，本人实际摸牌或新局开始时清除。抢杠、杠后候选牌不属于普通弃牌。

```mermaid
flowchart TD
    A["合法胡牌"] --> B{"王数量 >= 3？"}
    B -->|是| X["只能自摸"]
    B -->|否| C{"所有王均作原牌？"}
    C -->|是| Y["可抓炮 + 硬庄"]
    C -->|否| D{"是否特殊牌型？"}
    D -->|碰碰胡/清一色/将将胡/七小对| E{"王数量 <= 2？"}
    E -->|是| F["可抓炮，不算硬庄"]
    E -->|否| X
    D -->|普通平胡| X
```

### 5.14 图 2 牌例

王为二万：

```text
二万 二万
六万 六万
七万 八万 九万
二筒 三筒 四筒 八筒
二条 三条 四条
```

合法解释：

```text
六万 六万                   将
七万 八万 九万              顺子
二筒 三筒 四筒              顺子
二条 三条 四条              顺子
八筒 + 二万王 + 二万王       八筒刻子
```

该牌必须判定 `canHu = true`。

---

## 6. 计分规格

### 6.1 计分公式

对输家 `i`：

```text
S_i = F × H × G × N_i
```

| 符号 | 含义 |
|---|---|
| `F` | 所有成立基础牌型番值之和 |
| `H` | 硬庄倍率：硬庄为 2，否则 1 |
| `G` | 杠上花倍率：`2^连续杠次数` |
| `N_i` | 该输家扎鸟倍率：命中为 2，否则 1 |

### 6.2 扎鸟表

| 鸟牌数字 | 命中对象 |
|---:|---|
| 1、5、9 | 三家全中 |
| 2、6 | 胡牌者下家 |
| 3、7 | 胡牌者对家 |
| 4、8 | 胡牌者上家 |

```mermaid
flowchart TD
    A["确定所有叠加牌型"] --> B["基础番求和 F"]
    B --> C{"硬庄？"}
    C -->|是| D["H=2"]
    C -->|否| E["H=1"]
    D --> F["计算连续杠 G"]
    E --> F
    F --> G["翻 birdCount 张鸟"]
    G --> H["逐输家确定 N_i"]
    H --> I["计算每名输家 S_i"]
    I --> J["按自摸/抓炮/抢杠确定支付者"]
```

### 6.3 支付责任矩阵

| 胡牌来源 | 支付者 | 支付方式 |
|---|---|---|
| 普通自摸 | 三家 | 分别计算鸟倍率 |
| 杠上花 | 三家 | 分别计算，附加杠倍率 |
| 普通抓炮 | 放炮者 | 支付自己对应金额 |
| 直杠牌被胡 | 原出牌者 | 普通抓炮 |
| 补杠被抢 | 补杠者 | 承担三家应付总额 |
| 杠后他家胡 | 开杠者 | 承担三家应付总额 |
| 诈胡 | 诈胡者 | 向三家分别支付 |

### 6.4 计分示例

假设基础牌型为清一色 + 碰碰胡：

```text
F = 2 + 2 = 4
```

若同时硬庄、连续杠 1 次，且下家中鸟：

| 输家 | 计算 | 支付 |
|---|---|---:|
| 下家 | `4 × 2 × 2 × 2` | 32 |
| 对家 | `4 × 2 × 2 × 1` | 16 |
| 上家 | `4 × 2 × 2 × 1` | 16 |
| 赢家合计 | `32 + 16 + 16` | 64 |

---

## 7. 系统状态机

### 7.1 房间 UML 状态转换图

```mermaid
stateDiagram-v2
    [*] --> LOBBY: 创建房间
    LOBBY --> LOBBY: 玩家加入/准备
    LOBBY --> PLAYING: 四人满足开局条件
    PLAYING --> PLAYING: 摸牌/出牌/响应
    PLAYING --> SETTLEMENT: 胡牌
    PLAYING --> SETTLEMENT: 剩余 4 张流局
    PLAYING --> SETTLEMENT: 诈胡
    SETTLEMENT --> PLAYING: 未达总局数且四人确认
    SETTLEMENT --> LOBBY: 达到总局数
    LOBBY --> [*]: 全员离开
```

### 7.2 玩家回合状态机

```mermaid
stateDiagram-v2
    [*] --> WaitingTurn
    WaitingTurn --> Drawing: your_turn
    Drawing --> Decision: drew_tile
    Decision --> Hu: 选择胡
    Decision --> Gang: 选择杠
    Decision --> Discarding: 选择出牌
    Gang --> GangCandidate
    GangCandidate --> Hu: 选候选牌胡
    GangCandidate --> WaitingTurn: 候选流程结束
    Discarding --> WaitingResponse
    WaitingResponse --> Claimed: 被吃/碰/杠
    WaitingResponse --> Hu: 被胡
    WaitingResponse --> WaitingTurn: 无人响应
    Claimed --> Discarding
    Hu --> [*]
```

### 7.3 操作收集状态机

```mermaid
stateDiagram-v2
    [*] --> Idle
    Idle --> Collecting: 产生可响应弃牌
    Collecting --> Collecting: 玩家响应/过
    Collecting --> Resolving: 全部响应
    Collecting --> Resolving: 15 秒超时
    Resolving --> HuResolved: 有胡
    Resolving --> GangResolved: 无胡有杠
    Resolving --> PengResolved: 无胡杠有碰
    Resolving --> ChiResolved: 仅有吃
    Resolving --> Passed: 全部过
    HuResolved --> [*]
    GangResolved --> [*]
    PengResolved --> [*]
    ChiResolved --> [*]
    Passed --> [*]
```

### 7.4 网络连接状态机

```mermaid
stateDiagram-v2
    [*] --> Disconnected
    Disconnected --> Connecting: connect()
    Connecting --> Connected: WebSocket open
    Connecting --> Disconnected: 连接失败
    Connected --> Reconnecting: 非主动断开且允许重连
    Connected --> Disconnected: 主动离开或禁止重连
    Reconnecting --> Connected: 重连并恢复原座位
    Reconnecting --> Reconnecting: 指数退避
    Reconnecting --> Disconnected: 达最大次数
```

---

## 8. 技术架构

### 8.1 技术路线

| 层 | 技术 | 当前职责 |
|---|---|---|
| UI | Vue 3 Composition API | 页面、牌桌、弹窗、响应式状态 |
| 构建 | Vite 8 | 开发服务器和生产打包 |
| 样式 | 原生 CSS | 牌桌布局、响应式和动画 |
| 单机引擎 | 前端 JavaScript | 本地牌墙、NPC、操作流程 |
| 联机服务 | Node.js ESM + `ws` | 权威房间和消息路由 |
| 规则引擎 | 纯 JavaScript | 胡牌、王搜索、吃碰杠、听牌 |
| 语音 | Agora/WebRTC/TURN | 实时语音和信令 |
| 部署 | GitHub Pages + 独立 Node 服务 | 静态前端 + WSS 后端 |
| 自动化 | GitHub Actions | `main` 推送后构建 Pages |

### 8.2 组件图

```mermaid
classDiagram
    class AppVue {
      +gameState
      +actionState
      +roomOptions
      +startRound()
      +drawTile()
      +handleHu()
      +finalizeHu()
    }
    class NetworkClient {
      +connect()
      +disconnect()
      +send(message)
      +on(event, handler)
      +setReconnectEnabled()
    }
    class GameRoom {
      +players
      +hands
      +exposed
      +options
      +startGame()
      +handleDiscard()
      +handleAction()
      +resolveActions()
      +endRound()
    }
    class HuCalculator {
      +checkHu()
      +checkNormalHu()
      +checkSentences()
      +getWinningTiles()
    }
    class RuleChecker {
      +canChi()
      +canPeng()
      +canMingGang()
      +canAnGang()
      +canBuGang()
      +isTing()
    }
    class NpcStrategy {
      +chooseDiscard()
      +shouldPeng()
      +shouldChi()
    }
    AppVue --> NetworkClient
    AppVue --> HuCalculator
    AppVue --> RuleChecker
    AppVue --> NpcStrategy
    NetworkClient --> GameRoom : WebSocket
    GameRoom --> HuCalculator
    GameRoom --> RuleChecker
    RuleChecker --> HuCalculator
```

### 8.3 当前代码结构

```text
TJMJ/
├─ frontend/
│  ├─ src/App.vue                 # 主 UI + 单机流程
│  ├─ src/core/                   # 前端规则入口
│  ├─ src/ai/NpcStrategy.js
│  ├─ src/network/client.js
│  └─ public/                     # 图片、音频、文档
├─ server/
│  ├─ index.js                    # WebSocket 消息入口
│  ├─ GameRoom.js                 # 联机房间状态机
│  ├─ game/                       # 权威规则实现
│  └─ tests/
├─ docs/
│  ├─ SOFTWARE_SPECIFICATION.md   # 本规格
│  └─ manual/
├─ 桃江麻将完整规则说明_v1.0.md
├─ ARCHITECTURE.md
└─ README.md
```

### 8.4 部署图

```mermaid
flowchart TB
    DEV["开发者工作区"] -->|git push main| REPO["GitHub Repository"]
    REPO --> ACTION["GitHub Actions"]
    ACTION -->|npm ci + npm run build| ART["frontend/dist"]
    ART --> PAGE["GitHub Pages /TJMJ/"]
    PAGE --> BROWSER["玩家浏览器"]
    BROWSER <-->|VITE_WS_URL / WSS| SERVER["Node.js ws Server"]
    SERVER --> ENV["AGORA / TURN 环境变量"]
    BROWSER <-->|RTC 媒体| RTC["Agora / WebRTC 网络"]
```

---

## 9. 数据模型

### 9.1 房间

```ts
interface Room {
  id: string;
  state: 'LOBBY' | 'PLAYING' | 'SETTLEMENT';
  dealerIndex: number;
  currentPlayerIndex: number;
  roundNumber: number;
  options: RoomOptions;
  players: Player[];
  hands: number[][];
  exposed: ExposedGroup[][];
  discards: Discard[];
  wallTiles: Array<number | null>;
  diTile: number | null;
  wangTile: number | null;
  deckRemaining: number;
}
```

### 9.2 副露

```ts
interface ExposedGroup {
  type: 'chi' | 'peng' | 'minggang' | 'angang' | 'bugang';
  tiles: number[];
}
```

### 9.3 胡牌结果

```ts
interface HuResult {
  canHu: boolean;
  type: string;
  types: string[];
  baseFan: number;
  hardMultiplier: 1 | 2;
  totalFan: number;
  wangCount: number;
  wangUsedAsWild: number;
  canCatchCannon: boolean;
  canDrag: boolean;
}
```

### 9.4 结算

```ts
interface Payment {
  payer: number;
  amount: number;
  birdMultiplier: 1 | 2 | null;
}
```

---

## 10. WebSocket 接口规格

### 10.1 客户端到服务端

| 消息 | 关键字段 | 前置条件 |
|---|---|---|
| `create_room` | `name, avatar, options` | 未加入房间 |
| `join_room` | `roomId, name, avatar` | 房间存在或可重连 |
| `ready` | — | LOBBY |
| `discard` | `tile` | 自己回合且可出牌 |
| `draw` | — | 自己回合且需摸牌 |
| `action` | `action, combo` | 存在待响应操作 |
| `pass` | — | 存在待响应操作 |
| `gang_draw_choice` | `tile|null` | 当前候选检查者 |
| `ready_next` | — | SETTLEMENT |
| `pay` | `to, amount` | 已加入房间 |
| `join_spectate` | `roomId` | 房间正在游戏 |
| `chat` | `text, fromName` | 已加入房间 |
| `emoji` | `target, icon` | 已加入房间 |
| `webrtc_offer/answer/ice` | `target, data` | 已加入房间 |
| `get_turn` | — | 已连接 |
| `get_agora_token` | `channelName, uid` | 已连接 |
| `ping` | — | 已连接 |

### 10.2 服务端到客户端

| 消息 | 用途 |
|---|---|
| `room_created` / `room_joined` | 返回座位、房间号和锁定配置 |
| `room_players` | 同步玩家列表 |
| `game_start` | 发牌、骰子、王、地、庄家和配置 |
| `game_state` | 同步公共状态及本玩家私有手牌 |
| `your_turn` | 指示当前行动者 |
| `drew_tile` | 返回摸到的牌 |
| `can_zimo` | 提示自摸或地胡选择 |
| `action_prompt` | 提示吃碰杠胡 |
| `waiting_action` | 等待其他玩家响应 |
| `gang_draw_prompt` | 杠后候选牌选择 |
| `waiting_gang_draw` | 等待候选流程 |
| `round_end` | 本局亮牌和结算 |
| `game_end` | 整场结束 |
| `error` | 操作拒绝原因 |

### 10.3 创建房间时序

```mermaid
sequenceDiagram
    participant C as 房主客户端
    participant W as WebSocket入口
    participant R as GameRoom
    participant P as 其他玩家
    C->>W: create_room(name, avatar, options)
    W->>R: new GameRoom(options)
    R->>R: 校验并锁定配置
    W-->>C: room_created(roomId, playerIndex, roomOptions)
    W-->>P: room_players
    P->>W: join_room(roomId)
    W->>R: addPlayer()
    W-->>C: room_players
    W-->>P: room_joined + room_players
```

### 10.4 出牌响应时序

```mermaid
sequenceDiagram
    participant A as 出牌者
    participant S as 服务端
    participant B as 下家
    participant C as 对家
    participant D as 上家
    A->>S: discard(tile)
    S->>S: 校验回合和手牌
    S->>S: checkIntercepts()
    S-->>B: action_prompt / waiting_action
    S-->>C: action_prompt / waiting_action
    S-->>D: action_prompt / waiting_action
    B->>S: action 或 pass
    C->>S: action 或 pass
    D->>S: action 或 pass
    S->>S: resolveActions(胡>杠>碰>吃)
    S-->>A: game_state
    S-->>B: game_state / your_turn
    S-->>C: game_state
    S-->>D: game_state
```

### 10.5 结算时序

```mermaid
sequenceDiagram
    participant W as 赢家
    participant S as 服务端
    participant L as 输家
    S->>S: 复核 HuResult
    S->>S: 计算 F/H/G
    S->>S: 翻鸟并逐家计算 N_i
    S->>S: 确定支付责任
    S-->>W: round_end
    S-->>L: round_end
    W->>S: ready_next
    L->>S: ready_next
    S->>S: 四人确认
    alt 未达总局数
        S->>S: startGame()
    else 已达总局数
        S-->>W: game_end
        S-->>L: game_end
    end
```

---

## 11. 非功能需求

### 11.1 正确性

- 服务端必须复核所有联机胡牌和杠操作。
- 牌墙中每种牌不得超过 4 张。
- 同一响应窗口中每名玩家只能提交一次结果。
- 顺子必须同花色且数字连续。

### 11.2 性能

- 普通胡牌判断目标响应时间：浏览器/服务端单次小于 20 ms。
- 状态广播应避免发送不必要的大型二进制数据。
- WebSocket 游戏操作默认节流 400 ms。
- 响应窗口默认超时 15 秒。

### 11.3 安全

- 服务端不得信任客户端传入的手牌结果。
- TURN、Agora 机密不得进入前端构建产物。
- 文本聊天应限制长度并在 UI 中按文本渲染。
- `pay` 等修改分数的接口应进一步增加状态与范围校验。

### 11.4 可靠性

- 普通摸牌必须跳过杠后留下的空位。
- 断线重连开启时，应恢复原座位而非新增玩家。
- 关闭重连时，客户端不得自动重试。
- 超时后必须确定性地按已收集操作裁决。

### 11.5 可维护性

- 规则引擎应保持纯函数特性。
- 单机和联机必须使用相同规则入口。
- 新增牌型必须同时增加规则测试和计分测试。
- `App.vue` 后续应拆分为大厅、牌桌、结算和单机控制器组件。

### 11.6 兼容性

- 支持当前主流 Chromium、Safari 和 Firefox。
- 支持桌面横屏与移动端横屏。
- 不保证旧版 IE 或禁用 JavaScript 的环境。

---

## 12. 测试规格

### 12.1 测试层级

| 层级 | 内容 |
|---|---|
| 规则单元测试 | 王、顺子、对子、特殊牌型、抓炮 |
| 状态机测试 | 重复操作、响应优先级、杠后流程 |
| 协议测试 | 创建、加入、重连、错误消息 |
| UI 测试 | 房间配置、操作按钮、结算展示 |
| 构建测试 | `vite build` |
| 端到端测试 | 四客户端完整一局 |

### 12.2 必测判定用例

| ID | 场景 | 预期 |
|---|---|---|
| HU-001 | 无王标准平胡 | 可胡，硬庄 |
| HU-002 | 王全部作原牌 | 可胡、硬庄、可抓炮（若王少于 3） |
| HU-003 | 两王补一个刻子 | 可胡 |
| HU-004 | 图 2 精确手牌 | 可胡 |
| HU-005 | 跨花色 19/20/21 | 不可胡 |
| HU-006 | 将将胡不满足普通拆解 | 可胡 |
| HU-007 | 三张真实地牌，其余不成型 | 可地胡 |
| HU-008 | 一王普通平胡抓炮 | 不可抓炮 |
| HU-009 | 一王碰碰胡抓炮 | 可抓炮 |
| HU-010 | 三王任意牌型抓炮 | 不可抓炮 |
| HU-011 | 碰碰胡使用一万对子 | 可胡 |
| HU-012 | 清一色使用一万对子 | 可胡 |
| HU-013 | 普通混色牌使用一万对子 | 不可胡 |

### 12.3 当前自动化命令

```bash
node --test server/tests/*.test.mjs
npm run build --prefix frontend
```

---

## 13. 需求追踪矩阵

| 规则主题 | 规格章节 | 主要实现 | 测试 |
|---|---|---|---|
| 王与胡牌搜索 | 5.2、5.10、5.11 | `server/game/HuCalculator.js` | `rules-v1.test.mjs` |
| 吃碰杠 | 5.6 | `RuleChecker.js`, `GameRoom.js` | `action-integrity.test.mjs` |
| 杠后候选 | 5.8 | `GameRoom.js` | `gang-flow.test.mjs` |
| 抢杠 | 5.9 | `GameRoom.beginBuGang()` | `action-integrity.test.mjs` |
| 计分和扎鸟 | 6 | `GameRoom.endRound()` | 待补充专项测试 |
| 房间配置 | 4.2 | `App.vue`, `GameRoom` | `gang-flow.test.mjs` |
| 断线重连 | 7.4、10 | `client.js`, `server/index.js` | 待补充协议测试 |
| 单机自摸复核 | 4.1、5.4 | `App.vue` | 图 2 规则回归已添加 |

---

## 14. 当前实现符合性

### 14.1 已实现

- 108 张牌墙、骰子、地和王；
- 普通胡牌及王的原牌/万能牌枚举；
- 同花色顺子校验；
- 将将胡、七小对、碰碰胡、清一色等；
- 吃、碰、直杠、暗杠、补杠；
- 抢杠和杠后候选流程；
- 报听/开杠听牌集合锁定；
- 扎鸟、硬庄和杠倍率基本结算；
- 联机配置和同步；
- 观战、聊天、表情、语音入口；
- GitHub Pages 自动构建。

### 14.2 部分实现或需要加强

| 项目 | 当前状态 | 建议 |
|---|---|---|
| 诈胡赔付 | 仍以固定基础赔付为主 | 实现“最少替换牌数下最高番”搜索 |
| 豪华七小对番值 | 使用默认值 | 提供外部规则配置表 |
| 一炮多响 UI | 服务端可结算附加赢家 | 结算页完整展示多赢家 |
| 重连身份 | 主要按昵称恢复 | 引入不可猜测的玩家令牌 |
| 单机/联机一致性 | 共用胡牌引擎，但流程仍分离 | 抽取统一 RoundController |
| 自动化覆盖 | 规则核心已覆盖 | 增加计分、协议和 E2E |
| 服务器持久化 | 房间仅在内存 | 如需生产使用，引入快照/存储 |

### 14.3 已知技术债

- `frontend/src/App.vue` 体积较大，UI、单机状态机和媒体功能耦合；
- 房间状态仅保存在单进程内存；
- 部分手动支付接口缺少严格授权模型；
- 观战隐私策略需要产品确认；
- `ARCHITECTURE.md` 的历史行数和部分部署描述可能滞后，应以本规格为准。

---

## 15. 发布与运维

### 15.1 本地启动

```powershell
cd server
npm install
npm start
```

另一个终端：

```powershell
cd frontend
npm install
npm run dev
```

### 15.2 前端生产构建

```powershell
npm run build --prefix frontend
```

### 15.3 GitHub Pages

- 工作流：`.github/workflows/deploy.yml`
- 触发条件：推送到 `main` 或手动触发；
- 构建目录：`frontend/dist`；
- Vite 基础路径：`/TJMJ/`；
- 必要变量：`VITE_WS_URL=wss://<后端域名>`。

### 15.4 后端环境

后端默认监听端口以 `server/index.js` 为准。公网环境必须：

- 提供 HTTPS/WSS；
- 配置跨网络可达的 WebSocket 地址；
- 通过环境变量提供 Agora/TURN 凭据；
- 使用进程守护与日志采集；
- 不将密钥提交至 Git。

---

## 16. 后续演进建议

```mermaid
flowchart LR
    A["当前单体 App.vue"] --> B["拆分 UI 组件"]
    A --> C["抽取单机 RoundController"]
    C --> D["统一单机/联机状态事件"]
    D --> E["规则与协议契约测试"]
    E --> F["房间快照与令牌重连"]
    F --> G["多实例房间服务"]
```

建议优先级：

1. 完成诈胡最小替换搜索及专项测试；
2. 修复/验证所有截图牌例并建立牌谱回归集；
3. 抽取单机状态机，消除 UI 残留状态影响规则复核；
4. 增加四浏览器端到端测试；
5. 为重连引入玩家令牌；
6. 将番值、超时、局数限制外置为版本化配置。

---

## 17. 验收标准

版本发布前必须满足：

- 所有规则单元测试通过；
- 前端生产构建通过；
- Mermaid 图可在 GitHub 正常渲染；
- 联机创建房间的所有配置可见、可提交、可同步；
- 图 2 精确牌例判定为可胡；
- 不允许跨花色顺子；
- 流局时原庄继续坐庄；
- 杠后他家胡不标记为杠上花；
- 前端线上构建使用正确的 `VITE_WS_URL`；
- 没有将任何服务密钥提交到仓库。
