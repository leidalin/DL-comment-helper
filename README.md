# DL评论助手

纯 **Chrome Manifest V3** 扩展，用于批量检测文章评论数据、按账号匹配本账号评论、并对文章执行点赞 / 收藏 / 评论与评论截图归档。

- 当前版本：**2.0.3**
- 运行形态：无客户端、无 EXE、无本地服务、无 Native Messaging —— `chrome://extensions` 加载本目录即可使用
- 支持平台：**CSDN、知乎、今日头条、百家号、网易、搜狐**（其余链接记录为「第三方平台（等待开发）」，只记录不访问）

## 仓库结构

| 路径 | 说明 |
| --- | --- |
| `src/` | 全部 TypeScript / Vue 源码 |
| `scripts/` | 构建脚本（`build-release.js` 含发布前合规校验） |
| `public/` | 静态资源与 HTML 入口 |
| `manifest.json` / `vite.config.ts` / `tsconfig.json` / `package.json` | 工程配置 |
| `dist/` | **正式构建产物 = 实际加载到 Chrome 的插件目录**（27 个文件） |
| `docs/DL评论助手_维护说明.md` | 唯一维护手册：功能现状、平台踩坑、构建发布流程、变更记录 |
| `docs/V2_客户安装与使用说明.md` | 发给客户的安装与使用说明 |

## 主要代码入口

| 文件 | 职责 |
| --- | --- |
| `src/background/index.ts` | 消息路由、批量任务、标签页控制、受信任输入兜底、在线核验、截图会话编排 |
| `src/background/local-client.ts` | AI 请求、AIProxy 接入、Key 管理、加密备份、客户端日志 |
| `src/content/index.ts` | 平台检测、登录/风控判定、扫描调度、结果回传、浮窗通知 |
| `src/content/actions.ts` | 评论、点赞、收藏通用动作与平台分流 |
| `src/content/{csdn,zhihu,toutiao,baijiahao,netease,sohu}.ts` | 各平台扫描实现 |
| `src/content/evidence.ts` | 评论区打开、账号匹配、逐条定位与截图 |
| `src/db/index.ts` | IndexedDB 结构与记录读写 |
| `src/shared/{platform,account,types}.ts` | 平台识别与 URL 规范化、账号配置、共享类型 |
| `src/dashboard/App.vue` | 全部界面：评论管理 / 截图存档 / 系统设置 |

## 功能概览

**检测与记录**：粘贴 URL 批量去重分类；双并发、启动间隔 ≥2500ms；同一平台 + 规范化 URL 只保留最新记录；评论数允许下降；低于警戒线标红可导出；支持单条重检、按不足项检测、重检全部。

**互动**：点赞 / 收藏 / 评论三个动作相互独立、各自记录进度；操作前校验登录态与账号，遇验证码或风控立即停止；每链接每轮最多一条评论且发布后必须复扫确认；本轮已发表的链接不自动重复补发；网易不做文章级点赞收藏。

**评论截图存档**：复检确认本账号评论数增加时自动截取新评论，也可手动逐条截图；WebP + SHA-256 存 IndexedDB；平台 Tab + 按链接分组 + 搜索 + 大图预览 + 一键导出 UTF-8 ZIP。

**配置与日志**：六平台昵称可手填并优先于自动识别；支持 DeepSeek / OpenAI / 通义千问 / Kimi / 智谱 GLM / Anthropic Claude / Google Gemini / 硅基流动 / 自定义兼容接口与 AIProxy；配置备份 PBKDF2-SHA256 210000 次 + AES-256-GCM；一键导出脱敏诊断日志。

## 构建

```bash
npm install

npm run build          # 开发构建，输出 dist/
npm run dev            # watch
npm run build:release  # 正式发布，输出 release-dist/ 并同步到客户交付目录
```

发布前必须类型检查 0 错误：

```powershell
.\node_modules\.bin\vue-tsc.cmd --noEmit
```

> `build:release` **不会**同步 `dist/`，而 Chrome 加载的正是 `dist/`。构建后需手动镜像 `release-dist` → `dist`，并删掉 `dist` 中已不在产物内的历史哈希文件。详见维护手册第八章。

## 安装

1. Chrome 打开 `chrome://extensions`，开启「开发者模式」
2. 「加载已解压的扩展程序」→ 选择本仓库的 `dist/` 目录
3. 在扩展的「系统设置」里配置平台昵称与 AI Key

## 说明

- 评论截图仅为**采集时刻的页面记录**，不等同公证、可信时间戳或平台后台证明；已删除、折叠或权限受限的评论无法补拍。
- 本扩展不绕过任何平台的人机验证；检测到验证码 / 风控会立即停止任务。
