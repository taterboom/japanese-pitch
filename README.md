# japanese-pitch · 44san 音調ラボ

整句振假名 + 东京式高低音调标注。引擎：[Mecari](https://github.com/google/mecari)（Apache 2.0，非 Google 官方产品），浏览器本地推理。

线上：https://japanese-pitch.44san.com/

```bash
npm test        # shared/pitch.js 单元测试
npm run build   # 内联成单文件 dist/index.html
npm run dev     # build + 本地预览 http://localhost:8765/
npm run deploy  # build + 发布 dist/ 到 Cloudflare（Worker `japanese-pitch`，见 wrangler.jsonc）
```

## 结构

- `web/` 网站源码：`index.html` + `style.css` + `i18n.js`（7 语言）+ `app.js`（引擎加载、渲染、朗读、分享链接）
- `shared/pitch.js` 纯函数：Mecari token → 音调短语（网站与插件共用）
- `scripts/build.mjs` 把本地 css/js 内联进一个 HTML（远程的 Mecari wrapper 保持外链）
- `archive/v1-live-20261221.html` 线上 v1 原样存档
- `extension/`（待建）MV3 插件

## 红线

1. 「模型预测，不是标准答案 / 约 74%」提示不撤
2. Mecari 署名 + Apache 2.0 + 非官方声明不撤
3. 44san 内部服务名不出现在任何公开页面或文案（本仓库是公开仓库，README 和提交信息也算）
