<div align="center">
  <h1>有机物命名器</h1>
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

用于绘制有机分子并生成系统命名（IUPAC 2013）的交互式网页应用。覆盖全部常见官能团、环、杂环与立体化学，不只是烃。

## 网站特性

✏️ **交互式绘制** — 绘制任意有机骨架：C/O/N/S/卤素原子，单键、双键、三键，楔形/虚线立体键，官能团与环模板。

🧪 **系统命名** — 分析当前结构并生成系统命名，含主官能团、母体、立体化学（E/Z、R/S、顺反、内消旋）、俗名/保留名与命名依据规则追踪。

↩️ **编辑控制** — 支持撤销、重做和清空当前结构；快捷键（V/C/O/N/S/F、1/2/3、W/H、Esc、Del）。

🧬 **覆盖范围广** — 醇、酚、醚、硫醇、醛、酮、羧酸、酯、酰卤、酰胺、酸酐、腈、胺、卤代烃、硝基化合物与磺酸；环烷烃、芳烃、稠环/螺环/桥环与杂环；E/Z 与 R/S 立体化学。

📚 **示例库**：从工具栏打开，边界测试用例默认折叠。

🌐 **双语界面** — 完整支持英文和简体中文界面及命名输出，默认使用英文。引擎遵循 IUPAC 2013（取代基按字母序）；高中规则给出不同名称时，面板会提示。

🎨 **主题支持** — 默认跟随系统主题，并提供简洁的深浅主题切换按钮。

📐 **整理布局**：只调整二维坐标，可撤销；无法在保留立体化学的前提下规整时，不改动原图。

📊 **基础分析**：独立计算分子式、原子数、键数与独立环数，不因命名超时或超范围而丢失。

环蕃命名目前支持苯、吡啶、吡咯、呋喃和噻吩等独立芳环通过单键直接闭合的结构。名称按实际连接位次生成；四、五节点返回的是描述性名称，不是优选 IUPAC 名。见 [IUPAC Blue Book P-26](https://iupac.qmul.ac.uk/BlueBook/P2.html#26) 和 [P-52.2.5](https://iupac.qmul.ac.uk/BlueBook/P5.html#52205)。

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

## 绘制立体构型

实楔表示键朝向观察者，虚楔表示背向观察者。选择楔形键工具后，先点手性中心，再点取代基。直接点已有键会沿用标记方向；还没有标记时，优先把连接较多的一端作为窄端。若只画平面键或构型不明确，不强行标出 R/S。系统名保留必要的立体位次，例如 `(2R)-2-丁醇`、`(2Z)-2-丁烯`；后者仍可另显示 `顺-2-丁烯`。

## 项目结构

```bash
hydrocarbon-namer/
├── public/                         # Favicon 与共享图标
├── src/                            # 源代码
│   ├── components/                 # 界面组件
│   ├── engine/                     # 有机物命名引擎（感知、母体、立体、CIP）
│   ├── hooks/                      # 共享 React Hook
│   ├── model/                      # 分子数据模型、模板与示例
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
- 工作流在构建前运行测试（`npm test`）

首次启用时请在 GitHub 仓库中确认：

1. 打开 `Settings` → `Pages`
2. `Build and deployment` 的 `Source` 选择 `GitHub Actions`

部署完成后访问地址通常为 `https://<你的 GitHub 用户名>.github.io/<仓库名>/`。当前项目已在 Vite 配置中自动适配仓库子路径，无需手动改 `base`。

## 适用范围与边界

引擎覆盖高中与大学有机命名。以下暂不在支持范围内（接口已预留可扩展，验证器会明确报告为"不支持"，而不会错误命名）：复杂笼状/三环以上桥环、天然产物大分子、聚合物、金属有机、P/Se/Si/B 化合物、离子/盐/自由基、轴手性、同位素标记、糖类完整命名、互变异构、大环（>12 元）与伪不对称中心。

## 致谢

本项目借鉴了以下宽松协议开源项目的思路与算法（代码均为自行重写实现）：

- [OPSIN](https://github.com/dan2097/opsin)（Apache-2.0）—— IUPAC 名称解析
- [RDKit](https://github.com/rdkit/rdkit)（BSD-3）—— 分子感知
- [openclatura](https://github.com/karlseguin/openclatura)（MIT）—— IUPAC 命名核心
- [nazuchem](https://github.com/karlseguin/nazuchem)（MIT/Apache-2.0）—— 命名法
- [Ketcher](https://github.com/epam/ketcher)（Apache-2.0）—— 结构编辑器交互
- [OpenChemLib](https://github.com/actelion/openchemlib)（BSD-3）—— 结构处理
- [smiles-drawer](https://github.com/reymond-group/smiles-drawer)（MIT）—— 二维结构绘制
- [Kekule.js](https://github.com/partridge-tech/kekule)（MIT）—— 化学数据模型

## 许可协议

本项目代码采用 [MIT 许可协议](LICENSE)。
