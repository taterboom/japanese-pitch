# japanese-pitch · 44san 音調ラボ

整句振假名 + 东京式高低音调标注，点词看原形和中英释义。全部在浏览器本地运行，文本不上传。

- 读音与音调：[Mecari](https://github.com/google/mecari)（Apache 2.0，非 Google 官方产品）
- 词典：[JMdict](https://www.edrdg.org/jmdict/j_jmdict.html) 和人名地名 [JMnedict](https://www.edrdg.org/enamdict/enamdict_doc.html)（EDRDG 许可）+ [Tomoshi](https://github.com/tomoshi-app/tomoshi-dict-data) 简体中文释义（CC BY-SA 4.0，AI 辅助生成）；合并后的词库包同样以 CC BY-SA 4.0 共享
- 去活用规则：[@johnmorrisdotca/jisho](https://www.npmjs.com/package/@johnmorrisdotca/jisho)（MIT）
- 插件的朗读：[chibi-tts](https://huggingface.co/simulacra-inc/chibi-tts) 和 [chibi-runtime](https://github.com/simulacra-inc/chibi-runtime)（Apache 2.0），合成语音
- 玻璃控件：[Liquid Glass UI](https://github.com/bilalgursen/liquid-glass)（MIT，WebGL2 绘制），依赖 UI SDK（Apache 2.0）和 React（MIT）

线上：https://japanese-pitch.44san.com/

```bash
npm run data    # 下载 JMdict、JMnedict 和 Tomoshi，生成 data/lexicon.gz（约 21 MB，不进仓库）
npm test        # 音调短语 + 查词分词的单元测试与回归集（没有 data/lexicon.gz 时跳过查词部分）
npm install     # 玻璃层（React、UI SDK、Vite、Tailwind）和插件的朗读（chibi-runtime）需要
npm run build   # 生成 dist/：index.html（内联）+ assets/（玻璃层）+ mecari-<版本>/（引擎和模型）+ dict-worker.js + lexicon-<hash>.gz
npm run dev     # build + 本地预览 http://localhost:8765/
npm run build:extension                    # 生成 dist-extension/（未打包的插件）
npm run build:extension -- --zip           # 同时打出商店用的 zip（约 80 MB）
npm run record  # 用真实模型重录回归集的词元（改了 test/fixtures/lookup-cases.json 之后跑）
npm run deploy  # build + 发布 dist/ 到 Cloudflare（Worker `japanese-pitch`，见 wrangler.jsonc）
```

没有 `data/lexicon.gz` 时 `npm run build` 照样能过，页面只有读音和音调，没有查词。

## 结构

- `web/` 网站源码
  - `index.html` + `style.css`（设计变量、纯色底、明暗两套）+ `i18n.js`（7 语言）
  - `app.js` 引擎加载、渲染、朗读、分享链接、词卡
  - `labels.js` 词性与活用的中英标签
  - `glass/` 玻璃层：`main.tsx` 给页面上标了 `data-glass` 的普通控件各配一个玻璃控件，`glass.css` 引入 Tailwind（组件库的类名需要）
  - `glass/liquid-glass/` Liquid Glass UI 的源文件（含 `controls/` 里的 Switch），从上游提交 `eb79ea7` 原样复制，不要改动
- `shared/` 不依赖 DOM，网站、插件、Node 共用
  - `engine-worker.js` 引擎 Worker：取模型、校验、分析
  - `dict-worker.js` 词典 Worker：取词库包、分词查词；出错不影响读音和音调
  - `rpc.js` 页面和 Worker 之间的调用（插件里走 `chrome.runtime` 端口，接口相同）
  - `pitch.js` Mecari 词元 → 音调短语
  - `speech.js` 页面上的音调 + 「実際の発音」的读音 → 朗读用的带标记假名
  - `voice-worker.js` 插件的朗读 Worker：chibi-tts，一次合成一句
  - `engine.js` 包一层 Mecari WASM：文本 → 词元（读音、音调、逐字振假名）
  - `lookup.js` 词库包 + 词元 → 分词、原形、释义。只负责把模型词元归组和排序，不改读音和音调
  - `vendor/deinflect.js` 去活用规则（jisho 2.12.0，MIT）
- `scripts/`
  - `build-extension.mjs` 构建 `dist-extension/`；`parts.mjs` 是两个构建共用的部分；`voice.mjs` 把 chibi-tts 放进插件（模型首次下载到 `data/chibi/`，SHA-256 校验）
  - `build.mjs` 构建 `dist/`（在 `vite build` 之后跑；`vite.config.mjs` 只负责打包玻璃层）
  - `dictionary.mjs` 生成词库包；`--report` 打印中文释义对齐统计和抽样
  - `mecari-files.mjs` 固定的 Mecari 引擎和模型版本（SHA-256 校验；模型首次从官方 Release 下载到 `data/mecari/`）
  - `mecari-node.mjs` 在 Node 里跑同一个引擎
  - `record-tokens.mjs` 把回归句子的真实模型输出录进 `test/fixtures/tokens.json`（ふりがな）和 `tokens-prons.json`（実際の発音）
- `vendor/mecari/` 固定版本的 Mecari 引擎（wasm，原样复制，Apache 2.0；引擎里带的其他库的许可见 `THIRD_PARTY.txt`）。官方 demo 只保留最新一版，所以存在这里
- `test/` `node --test`；`fixtures/lookup-cases.json` 是句子和期望词条，`fixtures/tokens*.json` 是录下来的两种模式的模型输出
- `data/`（不进仓库）词典原始数据、`lexicon.gz`、Mecari 模型缓存
- `archive/v1-live-20261221.html` 线上 v1 原样存档
- `extension/` Chrome / Edge 插件（MV3），见下

## 模型从哪里来

引擎（wasm）是代码，始终用仓库里固定的那份。模型依次从这些地方取，每个文件都要通过 SHA-256 校验（用 http 打开时浏览器不提供校验功能，只用自己的副本）：

1. 浏览器缓存
2. Mecari 官方 demo 站，仅当它的 `models/version.json` 与我们固定的版本一致。官方只保留最新一版，所以它一更新就会自动转到下一项
3. 和页面放在一起的副本

升级：同时换 `vendor/mecari/` 和 `scripts/mecari-files.mjs` 里的版本与校验和，然后 `npm run record`、`npm test`。

## 插件

安装：[Chrome 应用商店](https://chromewebstore.google.com/detail/hiecldlimjakmplamenejakedjdgbahh?utm_source=github&utm_medium=readme&utm_campaign=readme)（Chrome / Edge，免费）

选中网页上的日语，点旁边出现的图标，或用右键菜单、快捷键（默认 `Alt+Shift+J`）或工具栏按钮打开浮层：读音、音调、分词释义、朗读。

- 引擎、模型、词库全部在安装包里，清单的 CSP 不允许任何外部来源，装好后不联网
- 选中日语后旁边的图标（`icon.js`）默认开启，因此需要所有网站的权限（`host_permissions`），安装时浏览器会提示。它只在本页判断选中的是不是日语，设置页可以关。其余三种打开方式只靠 `activeTab` 也能用
- `background.js` 取选中文字（去掉网页自带的振假名）→ `overlay.js` 在页面上放浮层 → `panel.html` 显示，界面就是网站的 `app.js`
- 面板只放功能；界面语言、「模型预测 约 74%」等说明、出处与许可在 `settings.html`（扩展选项页）。语言存在 `chrome.storage`，改了之后所有面板立即跟着变（`lang.js`）
- `offscreen.html` 里跑两个 Worker，全浏览器共用一份；所有浮层关闭 10 分钟后自动释放
- 朗读用 chibi-tts（yamato 音色），在面板自己的 Worker 里合成。读音取自「実際の発音」模型，音调取自面板当前显示的那份，所以声音和图一致；合成不了时改用系统语音。它的音高下降常晚一拍，mio 音色更不准，所以不用。设置页可以换成系统语音，默认 yamato。网站仍用系统语音
- 选中的文字只在插件内部用消息传递，不放进网址：浏览器会把网址写进历史记录。密码框里的内容不读取
- 历史记录（`history.html`）只存句子原文，存在 `chrome.storage`，最多 2000 条，只由 `background.js` 写；点一条就在旁边的面板里打开，可以复制、导出 txt、删除、关闭。不含日语的文字和无痕窗口不记
- 面板先在看不见的地方排好内容，再一次出现（`panel.js` 的 `complete`、`overlay.js` 的 `show`）；切换读音时只有不同的部分有动画（`app.js` 的 `glide`）
- 不能注入或不能嵌入的页面（`chrome://`、商店、启用 COEP 的页面）改用独立小窗口

本地试用：`npm run build:extension`，打开 `chrome://extensions`，开启「开发者模式」，「加载已解压的扩展程序」选 `dist-extension/`。

## 两层结构

页面本体（`index.html` + `app.js`）是零依赖的原生 JS，不加载玻璃层也能完整使用。玻璃层是叠在上面的一层皮：

- 普通控件留在页面里当唯一的状态来源，玻璃控件只负责显示它的状态、被点时去点它。`app.js` 不知道玻璃层存在
- 玻璃只用在控件（模式切换、朗读、语言、显示释义）和浮在内容上的两块面板（顶栏、词卡）上；读音、音调图、释义都在纯色实底上
- 页面底色是纯色，不加渐变和光晕。玻璃折射的是它下面的内容
- 没有 WebGL2 或减少动态效果时，组件库自己回退成普通样式
- 插件在 Windows 上不给组件库 WebGL2，固定用它的 CSS 样式（`main.tsx` 的 `flat`）：Direct3D 编译它的着色器很慢，Chrome 160 实测首次打开会卡住约 13 秒，每次重启浏览器后再卡约 1 秒。网站不受此限，仍用 WebGL2

## 查词的边界

- 词库在访客点「显示分词与释义」后才下载（约 21 MB，一次），之后走浏览器缓存
- 释义：中文界面显示中文 + 英文，其他界面显示英文
- 中文释义按义项和当前 JMdict 对齐，对不上的义项只显示英文
- 人名地名（姓、名、地名、车站）只在词典查不到、而且读音和模型一致时才显示，没有释义，只标是什么；纯平假名的不收，和语法片段分不开
- 首选义项不一定是句中的意思

## 红线

1. 「模型预测，不是标准答案 / 约 74%」提示不撤（网站在页脚，插件在设置页）
2. Mecari 署名 + Apache 2.0 + 非官方声明不撤
3. 44san 内部服务名不出现在任何公开页面或文案（本仓库是公开仓库，README 和提交信息也算）
