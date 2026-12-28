# DL评论助手 平台适配「配置化 + 接口化」改造方案

> 版本：v1　日期：2026-10-26　状态：待实施（阶段 1）
> 目标：网站改版时只改配置/接口适配，**不再重新打包发版、客户零操作自动生效**。

## 一、背景与痛点

插件当前对 CSDN / 知乎 / 今日头条 / 百家号 / 网易 / 搜狐 六平台的评论、点赞、收藏、账号识别，全部是**对着页面 DOM 结构写死选择器和交互流程**，硬编码在 `src/background/index.ts`（受信任输入通道）与 `src/content/*.ts`（扫描/账号）。

网站每月改版（换模板、改 class、挪按钮）→ 选择器失效 → 改代码 → `vue-tsc` + `build:release` → 重打包 → 客户重装。成本高、且每次都得真机验证。

## 二、总体架构

```
[远程配置服务]（自托管：自己的服务器或 GitHub raw + 版本号）
        │  fetch（带 etag / 版本号），失败用内置默认配置兜底
        ▼
[配置加载器]  → 校验 schemaVersion / minEngineVersion → 缓存到 chrome.storage.local
        ▼
[平台适配执行引擎]（通用原语，不感知具体网站）
        ├─ DOM 通道：chrome.debugger(CDP)  Runtime.evaluate + Input.dispatchMouseEvent
        │            配置驱动，覆盖全部六平台
        └─ API 通道：各平台评论 HTTP 接口适配器（阶段 2 起）
                    稳定平台走接口；接口失败自动降级回 DOM 通道
```

关键约束：**Chrome MV3 禁止“远程代码”，但远程 JSON 数据完全合规**。所以配置必须是“数据”，执行逻辑（引擎）仍内置于插件。

## 三、阶段 1：配置化（最高 ROI，先做）

### 3.1 配置结构（每平台一份 JSON）

```json
{
  "platform": "zhihu",
  "schemaVersion": 1,
  "minEngineVersion": "2.1.0",
  "account": {
    "nicknameSelectors": [".AppHeader .ProfilePopover", "..."],
    "loginPromptSelectors": [".Modal-content .SignFlow", "..."]
  },
  "comment": {
    "opener": { "selectors": ["button.BottomActions-CommentBtn"], "pick": "renderedFirst" },
    "editor": {
      "selectors": [".DraftEditor-editorContainer > div[role=\"textbox\"][contenteditable=\"true\"]"],
      "pick": "nearestViewportCenter",
      "scroll": "center"
    },
    "publishButton": {
      "scopeFrom": "editor",
      "ancestorDepth": 12,
      "match": { "tag": "button", "text": "^(发布|发表|发送)$" }
    },
    "steps": [
      { "action": "scrollIntoView", "target": "opener", "block": "center" },
      { "action": "click", "target": "opener" },
      { "action": "waitFor", "target": "editor", "condition": "rendered", "timeoutMs": 7200 },
      { "action": "scrollIntoView", "target": "editor", "block": "center" },
      { "action": "click", "target": "editor" },
      { "action": "waitFor", "target": "publishButton", "condition": "rendered", "timeoutMs": 6000 },
      { "action": "typeText", "target": "editor", "text": "{{comment}}" },
      { "action": "click", "target": "publishButton" },
      { "action": "waitFor", "condition": "submitted", "timeoutMs": 8000 }
    ]
  }
}
```

### 3.2 执行引擎原语清单

| 原语 | 作用 | 实现 |
|---|---|---|
| `find` | 按选择器列表找元素，支持 pick 策略 | `Runtime.evaluate` |
| `pick` | rendered / inViewport / nearestViewportCenter | 视口几何计算 |
| `scrollIntoView` | 滚到元素（block/inline） | `element.scrollIntoView` |
| `click` | 受信任点击 | `Input.dispatchMouseEvent`（JS fallback） |
| `typeText` | 受信任输入（中文不丢字） | `Input.insertText` / `dispatchKeyEvent` |
| `readText` / `readAttr` | 读文本/属性（账号、点赞收藏状态） | `Runtime.evaluate` |
| `waitFor` | 轮询直到条件满足或超时 | 定时轮询 + 超时抛错 |
| `assert` | 探测登录提示/滑块/验证码，给准确失败文案 | `Runtime.evaluate` |
| `submit` | 点发布 + 等待成功标志（submittedMarkers） | click + waitFor |

匹配器：`rendered`（宽高>0 且 display/visibility/opacity 非隐藏）、`inViewport`（与视口相交）、`text`（文本正则）、`attr`（属性值）。

### 3.3 远程分发与兜底

- 配置 URL 自托管，带 `schemaVersion`（配置结构版本）+ `minEngineVersion`（要求的最低插件版本，避免旧插件用新配置）。
- 插件**启动时 + 每次批量任务开跑前**拉取，`etag`/304 避免重复下载；成功写入 `chrome.storage.local`。
- 拉取失败或版本不兼容 → 回退到**内置默认配置**（随插件发布，保证断网也能用）。
- 诊断日志记录“当前生效的配置版本/来源（远程 or 内置）”，出问题时一眼定位。

### 3.4 迁移顺序

1. 先实现引擎 + 加载器（纯增量，不动现有 `trustedXxxComment`）。
2. 用**知乎**做样板平台（知乎改版最频繁、流程最复杂，最能验证引擎能力），跑通后与旧通道 A/B 对比。
3. 铺开其余五平台。
4. 稳定后删掉旧的硬编码 `trustedXxxComment` / `readXxxControls` 分支。

## 四、阶段 2/3：接口化（仅网易/搜狐谨慎接入，其余全配置化）

> 调研结论：知乎/头条/百家号/CSDN 的评论接口均非官方开放接口，逆向签名属于绕过平台技术措施（ToS 违约 + 风控封号 + 签名升级仍要逆向），不划算。**接口化只做网易（半公开 `comment.api.163.com`），搜狐验证后再定，其余平台一律配置化。**

| 平台 | 接口化判断 | 最终决定 |
|---|---|---|
| 网易 | 已有 `comment.api.163.com`，半公开、风险相对低 | **唯一优先接口化** |
| 搜狐 | 评论接口历史上有公开通道，较简单 | 候选，先验证再定 |
| CSDN | 需 cookie + 防爬，中等 | **保持配置化**（不接口化） |
| 知乎 | 需 `x-zse-96` 签名，风控严 | **保持配置化** |
| 今日头条 | 需 `a_bogus` 等签名 | **保持配置化** |
| 百家号 | 需签名，风控严 | **保持配置化** |

接口化统一遵循：
- 每个平台一个“接口适配器”，实现 `postComment(article, text) -> 结果`。
- **失败自动降级**到 DOM 配置通道，双保险，不因接口挂了影响任务。
- 接口复用现有登录态（cookie），不额外存密码；风控提示（验证码/异常）转成可见失败原因。

## 五、风险与合规

- **MV3 远程代码禁令**：只用远程 JSON 数据，引擎内置于插件 ✅。
- **自托管分发**（客户本地加载）无商店审核，配置更新机制最灵活。
- **接口化风控**：仅对低风险平台启用，且保留 DOM 降级；避免批量请求触发封号。
- **配置错误**：schemaVersion 校验 + 内置默认兜底 + 诊断日志记录生效版本。

## 六、验收标准

1. 改一个平台的选择器（如知乎入口 class）→ 只改服务器 JSON → 客户插件下次运行自动生效，**无需重新打包/重装**。
2. 断网/配置服务挂掉 → 插件用内置默认配置仍能正常评论。
3. 网易接口通道失败 → 自动降级 DOM 通道并成功发布（或给出明确失败原因）。
4. 诊断日志能看出“当前配置版本/来源/走的通道（API 或 DOM）”。
