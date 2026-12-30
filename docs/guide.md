# 一席之间 · 桃江麻将

## 运行与发布

从仓库根目录执行 `npm run dev --prefix frontend`，在终端给出的本地地址后加 `/TJMJ/guide/`。直接打开 `frontend/public/guide/index.html` 也可操作图鉴，file 协议下查看原文会直接打开 Markdown 文件。HTTP 模式提供带章节跳转和原文下载的 Markdown 阅读器。

执行 `npm run build --prefix frontend` 后检查 `frontend/dist/guide/`。Vite 的 base 为 `/TJMJ/`，public 目录原样复制，图片、脚本和规则均通过相对路径读取。现有 deploy.yml 在 main 推送或手动触发后上传 frontend/dist。静态文件没有 Vite 内容哈希，修改脚本或样式时更新 index.html 中对应的版本参数，换主图时使用新文件名。

## 文件与设计

- `frontend/public/guide/index.html` 保留六个导航入口、正文、牌例和无脚本兜底。完整规则沿用 rules-v1.md，与仓库根文档保持一致，更新时同步复制并更新资源版本号。阅读器使用本地 vendor/marked 中的 marked 15.0.12，禁用原始 HTML、图片和外部链接。
- `styles.css` 顶部集中定义纸色、松绿、朱砂、浅金、字体、圆角、间距、内容宽度和缓动。正文使用本地黑体，标题使用本地宋体。首屏为全宽静物和独立浮牌，手机改用上文下图。教学区沿用相同网格，深绿用于翻地和手牌。
- `assets/river.webp` 与 `assets/river-small.webp` 是依据方案 A 新制的无界面静物图。山水和牌桌在同一张图上，浮牌独立运动。主图失败时回退到原图 mahjong-table.webp。图鉴使用 assets/tiles 的 27 张原有牌面。
- `script.js` 管理导航、认牌、定王、阶段切换、扎鸟、术语、阅读与视差。首屏进入定王区后复用随机翻地，手动选择会取消待执行的自动翻牌。流程由读者控制，不自动播放。
- `patterns.js` 保存牌型定义和教学数据，`atlas.js` 负责检索、分组、条件对照及动画。公开站点没有新增运行依赖。
- `frontend/tests/guide-patterns.mjs` 从仓库根目录使用 `node frontend/tests/guide-patterns.mjs` 运行。另用 `npm test --prefix server` 回归核心规则。

## 添加牌例

1. 查根规则第 9–16 章、server/game/HuCalculator.js 和 server/GameRoom.js。前端复用服务端判型器。牌值十位 1 万、2 条、3 筒，个位为点数。用 add 增加基础项，special 增加状态，combine 引用已有 ID，组合基础番由来源项相加。图鉴列举典型组合，不穷举所有起手、胡张和支付情境。
2. groups 是按讲解顺序组织的实际牌。context.di 指地牌，默认八筒。可设置 win、isFirstTurn、isDealer、luxurySevenPairs、also 等。示例均无万能替代。gang 表示首组为明杠，四张实牌按一句计。新增副露种类或万能代牌时需同时扩展数据、标签和测试，分开记录实际牌与逻辑牌。不可把四张暗手同牌自动当成杠。
3. 非加番状态用 null 作 fan。例中按硬庄、未报听、扎鸟前每份展示，杠上花采用一次杠。鸟牌演示独立采用自摸、原每家 16 分、一张鸟的固定例子。没有为全求人等未定义牌型设置番数。
4. 运行牌例测试，核对张数、单牌上限、胡张、能否胡牌、全部牌型、基础番、用王与硬庄。抢杠来源、杠后选牌、首轮时机等依赖对局事件，静态牌例校验不能代替完整对局测试。

## 待规则维护者确认

- 第 12.13 节黑天胡未列无王条件，HuCalculator 还要求 wangCount 为零。图鉴采用无王例并明确提示。
- 第 10.4 节要求天胡叠加硬庄时三王同作原牌刻子。判型器按 wildCount 为零判硬庄，未单独验证三王同刻。例中三王成刻。
- 第 13、16 章没有列出起手报听翻倍，GameRoom 正常结算另乘 tingMultiplier。演示不含报听。
- 第 12.11 节写三张真实地牌，判型器检查至少三张，且传入 allowEarthHu 控制触发。仅展示自己摸到第三张的情形。
- 以上差异均未修改规则、判型器或游戏结算代码。
