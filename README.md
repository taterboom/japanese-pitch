# japanese-pitch · 44san 音調ラボ

整句振假名 + 东京式高低音调标注，点词看原形和中英释义。全部在浏览器本地运行，文本不上传。

- 读音与音调：[Mecari](https://github.com/google/mecari)（Apache 2.0，非 Google 官方产品）
- 词典：[JMdict](https://www.edrdg.org/jmdict/j_jmdict.html)（EDRDG 许可）+ [Tomoshi](https://github.com/tomoshi-app/tomoshi-dict-data) 简体中文释义（CC BY-SA 4.0，AI 辅助生成）；合并后的词库包同样以 CC BY-SA 4.0 共享
- 去活用规则：[@johnmorrisdotca/jisho](https://www.npmjs.com/package/@johnmorrisdotca/jisho)（MIT）
- 玻璃控件：[Liquid Glass UI](https://github.com/bilalgursen/liquid-glass)（MIT，WebGL2 绘制），依赖 UI SDK（Apache 2.0）和 React（MIT）

线上：https://japanese-pitch.44san.com/

```bash
npm run data    # 下载 JMdict + Tomoshi，生成 data/lexicon.gz（约 17 MB，不进仓库）
npm test        # 音调短语 + 查词分词的单元测试与回归集（没有 data/lexicon.gz 时跳过查词部分）
npm install     # 只有玻璃层需要：React、UI SDK、Vite、Tailwind
npm run build   # 生成 dist/：index.html（内联）+ assets/（玻璃层）+ mecari-<版本>/（引擎和模型）+ dict-worker.js + lexicon-<hash>.gz
npm run dev     # build + 本地预览 http://localhost:8765/
npm run record  # 用真实模型重录回归集的词元（改了 test/fixtures/lookup-cases.json 之后跑）
npm run deploy  # build + 发布 dist/ 到 Cloudflare（Worker `japanese-pitch`，见 wrangler.jsonc）
```

没有 `data/lexicon.gz` 时 `npm run build` 照样能过，页面只有读音和音调，没有查词。

## 结构

- `web/` 网站源码
  - `index.html` + `style.css`（设计变量、纯色底、明暗两套）+ `i18n.js`（7 语言）
  - `app.js` 引擎加载、渲染、朗读、分享链接、词卡
  - `dict-worker.js` 词典 Worker：下载并缓存词库包、分词查词；出错不影响读音和音调
  - `labels.js` 词性与活用的中英标签
  - `glass/` 玻璃层：`main.tsx` 给页面上标了 `data-glass` 的普通控件各配一个玻璃控件，`glass.css` 引入 Tailwind（组件库的类名需要）
  - `glass/liquid-glass/` Liquid Glass UI 的 9 个源文件，从上游提交 `eb79ea7` 原样复制，不要改动
- `shared/` 不依赖 DOM，网站、插件、Node 共用
  - `pitch.js` Mecari 词元 → 音调短语
  - `engine.js` 包一层 Mecari WASM：文本 → 词元（读音、音调、逐字振假名）
  - `lookup.js` 词库包 + 词元 → 分词、原形、释义。只负责把模型词元归组和排序，不改读音和音调
  - `vendor/deinflect.js` 去活用规则（jisho 2.12.0，MIT）
- `scripts/`
  - `build.mjs` 构建 `dist/`（在 `vite build` 之后跑；`vite.config.mjs` 只负责打包玻璃层）
  - `dictionary.mjs` 生成词库包；`--report` 打印中文释义对齐统计和抽样
  - `mecari-files.mjs` 固定的 Mecari 引擎和模型版本（SHA-256 校验；模型首次从官方 Release 下载到 `data/mecari/`）
  - `mecari-node.mjs` 在 Node 里跑同一个引擎
  - `record-tokens.mjs` 把回归句子的真实模型输出录进 `test/fixtures/tokens.json`
- `vendor/mecari/` 固定版本的 Mecari 引擎（wasm，原样复制，Apache 2.0）。官方 demo 只保留最新一版，所以存在这里
- `test/` `node --test`；`fixtures/lookup-cases.json` 是句子和期望词条，`fixtures/tokens.json` 是录下来的模型输出
- `data/`（不进仓库）词典原始数据、`lexicon.gz`、Mecari 模型缓存
- `archive/v1-live-20261221.html` 线上 v1 原样存档
- `extension/`（待建）MV3 插件

## 两层结构

页面本体（`index.html` + `app.js`）是零依赖的原生 JS，不加载玻璃层也能完整使用。玻璃层是叠在上面的一层皮：

- 普通控件留在页面里当唯一的状态来源，玻璃控件只负责显示它的状态、被点时去点它。`app.js` 不知道玻璃层存在
- 玻璃只用在控件（模式切换、朗读、语言、显示释义）和浮在内容上的两块面板（顶栏、词卡）上；读音、音调图、释义都在纯色实底上
- 页面底色是纯色，不加渐变和光晕。玻璃折射的是它下面的内容
- 没有 WebGL2 或减少动态效果时，组件库自己回退成普通样式

## 查词的边界

- 词库在访客点「显示分词与释义」后才下载（约 17 MB，一次），之后走浏览器缓存
- 释义：中文界面显示中文 + 英文，其他界面显示英文
- 中文释义按义项和当前 JMdict 对齐，对不上的义项只显示英文
- 人名地名不在词库里（没有 JMnedict）；首选义项不一定是句中的意思

## 红线

1. 「模型预测，不是标准答案 / 约 74%」提示不撤
2. Mecari 署名 + Apache 2.0 + 非官方声明不撤
3. 44san 内部服务名不出现在任何公开页面或文案（本仓库是公开仓库，README 和提交信息也算）
