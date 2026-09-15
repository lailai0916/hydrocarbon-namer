<div align="center">
  <h1>烃类命名器</h1>
  <p><a href="README.md">English</a> · <strong>简体中文</strong></p>
  <p>
    <img src="https://img.shields.io/github/actions/workflow/status/lailai0916/hydrocarbon-namer/deploy-pages.yml?branch=main&style=flat-square" alt="部署状态" />
    <img src="https://img.shields.io/github/last-commit/lailai0916/hydrocarbon-namer?style=flat-square" alt="最后提交" />
    <img src="https://img.shields.io/github/languages/top/lailai0916/hydrocarbon-namer?style=flat-square" alt="主要语言" />
    <img src="https://img.shields.io/github/repo-size/lailai0916/hydrocarbon-namer?style=flat-square" alt="仓库大小" />
    <img src="https://img.shields.io/badge/code_style-prettier-ff69b4?style=flat-square" alt="代码风格：Prettier" />
    <img src="https://img.shields.io/github/license/lailai0916/hydrocarbon-namer?style=flat-square" alt="许可证" />
  </p>
</div>

## 网站简介

用于绘制链状烃并生成系统命名的交互式网页应用。

## 网站特性

✏️ **交互式绘制** — 绘制含单键、双键和三键的碳骨架。

🧪 **系统命名** — 分析当前结构并生成系统命名。

↩️ **编辑控制** — 支持撤销、重做和清空当前结构。

🧬 **链状烃范围** — 支持烷烃、烯烃、炔烃与烯炔烃。

🌐 **双语界面** — 完整支持英文和简体中文界面及命名输出，默认使用英文。

🎨 **主题支持** — 默认跟随系统主题，并提供简洁的深浅主题切换按钮。

## 快速开始

```bash
npm install
npm run dev
```

构建生产版本：

```bash
npm run build
npm run preview
```

## 项目结构

```bash
hydrocarbon-namer/
├── public/                         # Favicon 与共享图标
├── src/                            # 源代码
│   ├── components/                 # 界面组件
│   ├── engine/                     # 烃类命名引擎
│   ├── hooks/                      # 共享 React Hook
│   ├── model/                      # 分子数据模型
│   ├── types/                      # TypeScript 类型
│   ├── utils/                      # 共享工具
│   ├── App.tsx                     # 编辑器状态与命名流程
│   ├── i18n.tsx                    # 中英文界面文案
│   ├── index.css                   # 界面与绘制样式
│   └── main.tsx                    # React 入口
├── index.html                      # 应用入口页面
├── package-lock.json               # 依赖锁定文件
├── package.json                    # 依赖配置
├── tsconfig.json                   # TypeScript 配置
└── vite.config.ts                  # Vite 与 Pages 配置
```

## 网站部署

仓库已配置 GitHub Actions 工作流：

- 工作流文件：`.github/workflows/deploy-pages.yml`
- 触发条件：推送到 `main` 分支或手动触发
- 发布产物：`dist/`

首次启用时请在 GitHub 仓库中确认：

1. 打开 `Settings` → `Pages`
2. `Build and deployment` 的 `Source` 选择 `GitHub Actions`

部署完成后访问地址通常为 `https://<你的 GitHub 用户名>.github.io/<仓库名>/`。当前项目已在 Vite 配置中自动适配仓库子路径，无需手动改 `base`。

## 许可协议

本项目代码采用 [MIT 许可协议](LICENSE)。
