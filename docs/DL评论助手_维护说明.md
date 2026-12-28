# DL评论助手 · 维护说明（唯一文档）

> 接手、改代码、发布前只看这一份：功能现状 + 维护规则 + 历史踩坑 + 变更记录。
> 当前版本 **2.4.5**　最后更新 **2026-12-18**

---

## 一、项目定位与架构

- 正式名称：**DL评论助手**，形态：**纯 Chrome Manifest V3 扩展**。用户在 `chrome://extensions` 加载插件目录即可使用。
- **不存在**客户端、EXE、BAT、Electron、Native Messaging、本地服务、注册表或扩展 ID 注册流程，后续维护不允许重新引入。
- AI Key、任务状态、模板与日志存 `chrome.storage.local`；扫描记录与截图存 IndexedDB `AICommentCounter`。

### 关键目录

| 路径 | 说明 |
| --- | --- |
| `02_完整源码\插件源码` | **唯一正式源码与构建工程**，所有修改只在这里进行 |
| `02_完整源码\插件源码\dist` | **用户 Chrome 中实际加载的运行目录**，每次构建后必须手动同步 |
| `02_完整源码\插件源码\release-dist` | 正式构建输出（压缩、剔除调试代码与残留资源） |
| `01_客户使用\浏览器插件` | 客户交付成品目录，必须与 `release-dist` 完全一致 |
| `01_客户使用\V2_客户安装与使用说明.md` | 发给客户的安装说明 |
| `DL评论助手_V2_客户使用_最终版.zip` | 客户交付包（zip 根目录直接是插件文件，不套一层文件夹） |
| `SHA256SUMS.txt` | 交付包校验值 |
| `03_需求与维护文档` | 本文件（唯一） |

### 主要代码入口

| 文件 | 职责 |
| --- | --- |
| `src/background/index.ts` | 后台消息路由、批量任务、标签页控制、受信任输入兜底、在线核验、截图会话编排 |
| `src/background/local-client.ts` | AI 请求、AIProxy 接入、Key 管理、加密备份、客户端日志、任务状态 |
| `src/content/index.ts` | 平台检测、登录/风控判定、扫描调度、结果回传、浮窗通知 |
| `src/content/actions.ts` | 评论、点赞、收藏通用动作与平台分流 |
| `src/content/{csdn,zhihu,toutiao,baijiahao,netease,sohu}.ts` | 各平台扫描 |
| `src/content/evidence.ts` | 评论区打开、账号匹配、逐条定位与截图 |
| `src/db/index.ts` | IndexedDB 结构与记录读写 |
| `src/shared/{platform,account,types}.ts` | 平台识别与 URL 规范化、账号配置、共享类型 |
| `src/dashboard/App.vue` | 全部界面：评论管理、截图存档、系统设置 |

---

## 二、支持范围

正式支持 **6 个平台**：CSDN、知乎、今日头条、百家号、网易、搜狐。

- 其余合法 HTTP/HTTPS 链接记录为 **“第三方平台（等待开发）”**（`third_party`），参与汇总/复制/导出，但**不打开页面、不扫描、不互动**。
- 今日头条同时识别 `/article/{id}` 与 `/item/{id}`。
- 网易跟贴页 `comment.tie.163.com/<编号>.html` 属于同一篇文章任务，不能当“非文章页”拦截；**归档与记录始终用原文章 URL**。

---

## 三、功能清单

**检测与记录**

- 粘贴 URL（每行一个）自动去重、按平台分类，第三方链接也持久记录。
- 批量检测支持停止，每条完成立即回传评论数、点赞、收藏、账号与失败状态。
- 同一平台 + 规范化 URL **只保留一条最新记录**（规范化去掉查询参数与锚点）。
- 评论数**允许下降**（平台删评论后以最新为准），不得用旧缓存顶替。
- 低于警戒线标红并可导出；支持单条重检、按不足项检测、重检全部、一键清空。
- “刷新列表”只读本地；“重新扫描”才访问网页。
- 批量检测最多**双并发**，启动间隔**至少 2500ms**。

**互动（点赞 / 收藏 / 评论）**

- 三个动作**相互独立**，各自记录进度，互不覆盖。
- 操作前校验登录态与账号；未登录、账号未知/不一致、出现验证码或风控时**立即停止**，不绕过平台验证。
- 每链接每轮**最多发一条评论**，发布后必须重新扫描确认；未确认禁止再次发布。
- **本轮已经点过“发表”的链接，复扫数量没同步时禁止自动重复补发**（只补点赞/收藏并提示人工确认）。复扫数量落后于页面（接口同步慢、账号昵称识别偏差）时再次补发就是刷屏评论，见 2026-10-16 的百家号事故。
- 禁止无人值守无限循环，下一轮必须用户手动开始。
- 网易**不做文章级点赞与收藏**，只统计评论。
- 评论来源二选一且不混用：`AI 评论` 或 `无 Key 模板`（≤500 条，英文分号 `;` 分隔，顺序轮换/随机抽取）。

**评论截图存档**

- 评论复检成功且本账号评论数增加时自动截该条新评论；也可在截图存档页手动逐条截图。
- 平台分类 Tab + 按链接分组卡片 + 标题/URL 搜索 + 大图预览 + 单张下载 + 选择/一键导出 ZIP（纯前端 UTF-8 ZIP，`平台名称/文章标题/图片.png`，中文不乱码）。

**配置与日志**

- 六平台昵称可手动配置并**优先于页面自动识别**；与自动识别不一致时按手填统计并记录告警。
- AI 服务商：DeepSeek / OpenAI / 通义千问 / Kimi / 智谱 GLM / Anthropic Claude / Google Gemini / 硅基流动 / 自定义兼容接口，以及本机 `.aiproxy_sxd/config.json` 一键接入（AIProxy Claude / Codex）。
- AI Key 不回显、不进文章页、不进日志；AIProxy 临时凭据只写 `chrome.storage.session`。
- 配置备份：PBKDF2-SHA256 210000 次 + AES-256-GCM，密码 ≥8 位，导出 `.dlconfig`。
- **诊断日志**：系统设置页可一键导出 `DL评论助手诊断日志_*.json`，含环境信息、配置快照、**全部链接检测记录**、界面运行日志、后台操作/问题日志、账号探测日志与计数；另有 TXT 流水、复制摘要、刷新、清空。导入/检测/点赞/收藏/评论/截图/配置每一步都留日志。
- 日志中**禁止**出现 API Key、Cookie、Authorization、备份密码、卡密明文与文章正文。

**已下线**：消耗点、余额、充值、卡密、离线授权。不得用本地存储、机器码或离线签名恢复（见第九章）。

---

## 四、平台实现要点与历史踩坑

> 原则：**一个平台异常只改该平台分支，不要重写通用扫描或所有平台的选择器。**

**CSDN**

- **2026-10 起全站换用 simpleColumnTemplate（`body.main_father.simple-column-page`、`.simple-article-header`）**：旧的 `#toolBarBox`、`.tool-item`、`li#is-like`、`#blog_detail_zk_collection` 在页面里**完全不存在**（连 2024 年的老文章也按新模板渲染），旧选择器只能作为历史兼容保留。
- 新模板控件：点赞 `#sidebar-like`（`.sidebar-item.islike`）、收藏 `#sidebar-collect`、评论入口 `a.sidebar-item.go-side-comment`，计数分别是 `#sidebar-likeCount` 与子 `span`。
- 新模板状态判定：点赞/收藏都用**两张互斥图标** `img.def`（未操作）与 `img.active`（已操作）的 `display` 表示，同时给外层加 `active` class。不能再读 `#is-like-imgactive.isactive`、`.collect-status`、`.un-collection`。
- CSDN 点赞接口是 **toggle**（`POST /phoenix/web/v1/article/like`），点已点赞的按钮会**取消点赞**，所以必须先读到明确状态再点；收藏同理，点 `#sidebar-collect` 只弹收藏夹弹窗，必须在弹窗 `ul.csdn-collection-items li:not(.collected) .collect-btn` 里再点一次；弹窗出现 `li.collected` 说明实际已收藏，此时**不能再点**（会取消收藏）。
- 评论入口文本只有数字（如 `6`），`evidence.ts` 不能再按“评论/条评论”文本匹配，必须按 `.go-side-comment` 类名命中；后台 debugger 通道的 `readCsdnControls` / `openCsdnCommentPanel` 也要带 `a.sidebar-item.go-side-comment`。
- 评论区本身没变：`.comment-side-content`、`.comment-list-box li.comment-line-box`、`textarea#comment_content`、`input.btn-comment-input`、`.look-more-comment` / `.look-flod-comment` 仍可用；评论接口 `/phoenix/web/v1/comment/list/<id>` 未变。
- 侧栏在 760px 窄窗口下仍然可见（不像旧模板的 760px 响应式隐藏），但操作窗口仍按 1100px 桌面宽度执行。
- 先开侧栏再反复点 `.look-more-comment`，最后还要点 `.look-flod-comment` 进折叠区。
- 旧模板（仅作历史参考）：收藏真实状态看子图标（`.un-collect-status.isdefault` 隐藏、`.collect-status.isactive` 显示），不能只看外层 `un-collection`。
- 404 页可能残留旧接口数据，必须优先判断页面失效。
- 接口统计用稳定账号 ID，界面匹配用真实昵称，账号动态读取，禁止写死。

**知乎**

- 新版可能先渲染 Draft.js 编辑器、点击后才挂载发布按钮；流程必须允许“编辑器在、按钮暂不在”，先真实点击编辑器再等按钮。不要删 `prepareZhihuEditor` / `readZhihuControls` / `operateZhihuSubmitButton` 里的真实点击与防重复逻辑。
- 收藏状态可能用 `aria-pressed`、`aria-label=已收藏/取消收藏` 或 active class 表达，不能只匹配一种。
- 弹层/fixed 元素 `offsetParent` 可能为 null，**不能据此判断不可见**。
- 存档截图先点底部“点击查看全部评论”打开 `.Modal-content`，节点用 `div[data-id]`、正文 `.CommentContent`，作者靠账号主页链接匹配，不依赖动态 `css-*` 类名。

**今日头条**

- 评论面板可能是右侧抽屉（`.ttp-drawer` / `role="dialog" aria-label="评论"` / `.ttp-portal-wrapper.ttp-comment-drawer`），也可能是正文内嵌 `.comment-textarea`；优先用已可见的正文输入框。
- 必须真实 focus + 输入事件 + 页面自身编辑流程，直接写 DOM 常导致发布按钮不激活。
- 发布按钮由 `disable` 变可用，发布后必须重新扫描确认。

**百家号**

- 新版直接渲染 `textarea[placeholder="发表神评妙论"]`，不再保证有 `[data-testid="comment-btn"]`。
- **账号识别必须过滤站点导航文案**（`NON_ACCOUNT_TEXT` / `NON_ACCOUNT_KEYWORD`：登录、注册、到百度首页、个人中心、消息、下载、客户端……）。页面顶部导航链接的文本若被当成当前登录账号用于匹配评论作者，**本账号评论数会恒为 0**，补齐会误判“没评论成功”并反复发布重复评论（2026-10-16 事故：单篇被连发 6 条）。
- 自动识别不到账号时，用**手动配置的昵称**作为别名传给 `resolvePlatformUsername`，否则会记成“账号未知”而把补齐误判为未登录直接暂停。
- 作者昵称有后缀差异（“大叔的温柔”vs“大叔的温柔i”），必须用容差匹配 `isAuthorMatched`（忽略大小写、允许末尾 1~3 位字母数字）；账号一致性判定同理走 `isSameAccountName`，不能直接用全等。
- **百家号发评论用的是“百家号昵称”，可能和百度通行证登录名（`UN` Cookie）不一致**（例：右上角登录 `ADOLPHS_XU`，评论显示 `迷糊的胡萝卜`）。账号探测要优先从评论区输入框旁的头像/昵称读（`detectUsernameFromCommentBox`），`UN` Cookie 只作最后兜底，否则本账号评论数恒 0 且被“账号不一致”阻断点赞/评论。
- 点赞/收藏状态在按钮 class、`aria-pressed` 或 active 图片 URL 中，需多信号判断。
- 评论可达 40~50 条，需点 `.xcp-list-loader` 加载后续（`findLoadMoreButton` 支持 `:not(.no-more)`）。
- 百度通行证异步占位会短暂显示“登录”，登录检测必须防抖复检，避免误报未登录。
- 发布兜底：整段输入不完整时全选清空后逐字输入兜底，内容不一致时禁止点发表。

**网易**

- **2026-10-16 起改为接口通道**：从地址末段取 thread id，三级解析 product Key（页面已发生的 `comment.api.163.com` 请求 → 页面内联 `productKey` → 内置默认值 `a2869674571f77b5a0867c3d71db5856`），直接调
  `https://comment.api.163.com/api/v1/products/<key>/threads/<tid>/comments/newList|hotList`。
- **背景**：评论区改为**滚动懒加载**，后台（未激活）标签页永远不会触发 `newList` 请求，旧版“从 `performance` 里找 `newList/hotList` 模板”的写法**恒定失败**（报“未发现网易评论接口”）。新写法不再依赖页面渲染评论区。
- 该接口**无需登录 Cookie** 即可读公开评论；扫描仍要求配置或识别到本人昵称。
- 登录态只认**评论区自身控件**（`#tieArea .submit-btn` 文本“登录并发贴”、`#tieArea a[href*="reg.163.com"]`），**不要把页头站点级“登录/注册”当未登录**。
- 昵称比对前去掉 `[网易xx手机网友]` 尾巴，避免同一账号算成两个名字。
- `hotList`/`newList` 会重叠，按 `postId` 去重；`del/isDel` 跳过。
- 不做文章级点赞/收藏。截图走 `comment.tie.163.com/<编号>.html` 完整跟贴页（根跟贴 `.list-bdy > .trunk`、参与回复 `.floor .self`），分页 `.m-page .next.z-enable` 后**必须等列表签名真实变化**（最长 6 秒），不能只固定 sleep。

**搜狐**

- 已改版为自定义组件 + REST 接口：评论走 `/wap/api/comments/pages`，登录态走 `/comment/api/user` 直读。
- `/comments/load` 传 `page_no=2` **不会翻页**而是重复返回第 1 页，**只有 `/comments/pages` 能正确翻页**（“3 条漏 1 条报 2 条”的根因）。
- 后台标签页中 `position: fixed` 容器内子元素 `offsetParent` 恒为 null，不能据此判断不可见。
- DOM 扫描仅作 API 受阻时的兜底。

**通用**

- 不要把文章作者、他人评论或占位昵称当成当前账号。
- 账号一致性判定统一走 `shared/account.ts` 的 `isSameAccountName`（容忍末尾 1~3 位字母数字后缀），不要再直接用全等比较，否则本人会被判成“账号不一致”而中断任务。
- 知乎、头条、百家号评论必须**临时激活文章标签页**执行，完成后自动关闭并恢复用户原页面；**禁止改回非聚焦独立窗口**（编辑器不挂载、输入被忽略或中文只输入一部分）。
- 不要用 `element.value = text` 代替受信任输入。
- 明确读到 false 才允许把点赞/收藏更新为 false；无法确认时返回未知，不得覆盖已确认的历史状态。

---

## 五、必须保持的技术约束

- IndexedDB 名称固定 `AICommentCounter`、对象仓库 `comments`，改名旧记录不可见。
- manifest 不随意新增固定 key，扩展标识变化会被 Chrome 视为另一份插件。
- 客户目录不得出现源码、Source Map、`node_modules`、EXE、BAT、安装脚本；manifest 不得含 `nativeMessaging`。
- `debugger` 权限是今日头条受信任输入所必需，但发布版脚本中**不允许出现 `console.` 或 `debugger;`**（构建脚本强制校验）。
- 存储键：账号在 `storage.sync/usernames`；模板、评论模式、警戒线、日志在 `storage.local`。

---

## 六、评论截图存档规则

- 触发：`commentPosted === true` **且**复检后本账号评论数高于发布前；点赞/收藏不产生截图。
- 数据：WebP 存 IndexedDB `commentEvidence`（保存前算 SHA-256）；每链接最新汇总存 `commentScreenshotArchiveRuns`；批次历史存 `commentScreenshotArchiveRunHistory`（≤3000）。
- 去重键：优先平台评论 ID；无 ID 用“账号+评论文字+平台时间”，同列表重复内容保留 `:copy:N`。键内含格式版本（当前 `viewport-v2`）。
- 截图统一 `captureBeyondViewport: false` 当前视口模式（`true + clip` 会超时），保留文章与前后评论上下文。
- 目标评论必须**同时**在浏览器视口与评论滚动容器内才可截图；定位失败不得立刻标记已处理，需多阶段居中滚动 + 多轮重试。
- 完整性：`missingCount = max(0, detected - captured)`；只有检测数 = 当前对应截图数且无失败才可显示“截图完整”，否则必须显示“缺少 N 条”。
- 截图只是**采集时刻页面记录**，不是公证/可信时间戳/平台后台证明；已删除、折叠、权限受限的评论无法补拍。
- 删除：单张删除或扫描记录“一键清空”才删图片；清空评论历史只解除关联。`source` 区分 `automatic_comment` / `manual_scan`。
- 在线核验：`present`（仍能定位到相同评论文字）/ `suspected_deleted`（文章失效或本账号评论数低于存档时）/ `unknown`。

---

## 七、大模型与 AIProxy

- 协议自动识别：Chat Completions、Responses、Anthropic Messages、Gemini；自定义地址按 URL 判定并补全路径。
- 推理模型（GLM 5.x / Kimi / Moonshot / 网关转发）依次尝试 `thinking: disabled`、`enable_thinking: false`、`reasoning_effort: none`、`chat_template_kwargs.enable_thinking: false`，接口拒绝则跳过；**只取最终 `content`，绝不把推理过程当评论**。
- 预设模型不写死，Key 填好后调 `/models` 取账号真实可用模型。
- GPT-5 / O 系列优先 `max_completion_tokens` 且不发不兼容的 `temperature`，参数不兼容自动回退。
- 切换服务商不复用上一个 Key；测试失败把 400/401/403/404/429/5xx/网络错误转中文原因。
- AIProxy：用户选一次 `.aiproxy_sxd/config.json`，自动读网关、临时 session key 与模型组；Claude 走 `/v1/messages`，Codex 走 `/v1/responses`；未明确网关时回退 `http://192.168.1.100:8084`。浏览器重启或 session 轮换后需重新选文件。
- 后台 `CLIENT_COMMANDS` 是独立白名单，新增命令必须同步加入，否则报“不允许的插件命令”。

---

## 八、构建与发布流程

> 只在 `02_完整源码\插件源码` 改源码；改完必须走完整流程，不能直接改客户目录或 `dist`。

```powershell
cd "G:\常用文件\ai写的exe\已经完成的检测批量插件chrome_V2\02_完整源码\插件源码"

# 1. 类型检查（必须 0 错误）
.\node_modules\.bin\vue-tsc.cmd --noEmit

# 2. 正式构建（输出 release-dist，并自动同步到 01_客户使用\浏览器插件）
npm.cmd run build:release
```

3. 若提示 `旧 release-dist 目录未能清理`：Windows 文件句柄延迟释放的已知问题——把 `release-dist` 移到备份目录后重跑（**只动构建残留，不要碰客户数据目录**）。
4. **手动把 `release-dist` 镜像到 `dist`**（构建脚本不同步 `dist`，而 Chrome 加载的就是它）：
   - 复制全部文件覆盖；
   - **删除 `dist` 中不在 `release-dist` 里的文件**（历史哈希资源会累积，曾从 27 个涨到 56 个，交付包因此从 ~500KB 涨到 2.1MB）。
   - 同样清理 `01_客户使用\浏览器插件`（构建脚本的 xcopy 不删除 `assets/` 内旧文件）。
5. 校验 `dist`、`release-dist`、`01_客户使用\浏览器插件` 三者完全一致。
6. 重新打包交付包（zip 根目录直接是插件文件）并更新 `SHA256SUMS.txt`。
7. 发布前自检：客户目录无 `.map/.ts/.tsx/.vue`；manifest 无 `nativeMessaging`；`content/*.js` 与 `background.js` 无 `console.` / `debugger;`；确认是否需递增版本号。

### 发布后验证顺序

先用一个 CSDN 链接验证评论入口与发布确认，再验证知乎编辑器点击发布、网易文章页扫描；之后测批量检测、点赞收藏与截图存档。

---

## 九、待开发：服务端点数功能

当前完全下线，**不得**用本地存储或离线签名恢复。若恢复必须解决：卸载重装不能重复领点、同一卡密不能多机兑换、任务重试不能重复扣费、插件被改不能伪造余额。

推荐服务端模型：`users`、`installations`（风控）、`wallets`（只由服务端事务改）、`wallet_ledger`（不可变流水）、`redeem_codes`（存哈希、唯一约束原子兑换）、`billing_tasks`（任务 ID + 幂等键）。

计费：首赠用 `welcome_grant:<user_id>` 唯一键仅成功一次；扣费必须带服务端任务 ID，重复上报返回原结果；评论/点赞/收藏只在复检确认成功后上报，失败不扣；内部扫描与发布后复检不另计费。私钥、卡密生成器、数据库凭据只存在于服务端。

---

## 十、交接速查

1. 读完本文件（含下方变更记录）。
2. 确认 `dist`、`release-dist`、客户目录是否一致；不一致先对齐再动手。
3. 改代码前备份要改的文件。
4. 每次改动都要：`vue-tsc --noEmit` → `npm run build:release` → 同步 `dist` 与客户目录 → 重打包 zip → 更新 `SHA256SUMS.txt` → 在下方追加变更记录。
5. 用户报错时优先索取「系统设置 → 诊断日志与问题反馈 → 导出完整诊断日志」的 JSON。

---

## 十一、GitHub 仓库与远程同步

- 仓库（**已有，只更新，不要再建新仓库**）：`https://github.com/leidalin/cnsinda-ai-dist`，公开，GPL-3.0，默认分支 `main`
- 工作副本：`G:\常用文件\ai写的exe\_relay_user_dist_upload`（已带 `.git`，直接在这里更新后 push）

**仓库结构**

| 仓库路径 | 来源 |
| --- | --- |
| `01_客户使用/浏览器插件/`（27 个文件） | `02_完整源码\插件源码\release-dist` **镜像**（必须与 `dist`、客户目录一致，旧哈希文件要清掉） |
| `01_客户使用/V2_客户安装与使用说明.md` | 同名文件 |
| `02_完整源码/插件源码/` | `src` `scripts` `public` + `manifest.json` `package.json` `package-lock.json` `tsconfig.json` `vite.config.ts` `README.md` |
| `03_需求与维护文档/DL评论助手_维护说明.md` | 本文件 |
| `DL评论助手_V2_客户使用_最终版.zip` + `.sha256` | 客户交付包与校验值 |
| `版本信息.json` | 版本 / 构建日期 / 包名 / SHA256 / 平台清单 |
| `README.md`、`LICENSE`、`.gitignore` | 仓库自维护 |

**不进仓库**：`node_modules`、`release-dist`、`_backup_*`、`*.zip.backup-*`、`*.bak.*`、`*.orig`、`.aiproxy_sxd/`、`*.dlconfig`、`.env`（见 `.gitignore`）。**交付 zip 本身要提交**，所以不要写 `*.zip` 通配。

**更新到 GitHub（发版后执行）**

```powershell
$SRC  = "G:\常用文件\ai写的exe\已经完成的检测批量插件chrome_V2"
$REPO = "G:\常用文件\ai写的exe\_relay_user_dist_upload"
cd $REPO; git pull --ff-only

# 1. 插件产物（先清空再镜像，避免历史哈希文件残留）
Remove-Item "$REPO\01_客户使用\浏览器插件\*" -Recurse -Force
robocopy "$SRC\02_完整源码\插件源码\release-dist" "$REPO\01_客户使用\浏览器插件" /E

# 2. 源码
robocopy "$SRC\02_完整源码\插件源码" "$REPO\02_完整源码\插件源码" /MIR /XD node_modules release-dist dist _backup_*

# 3. 交付包 / 说明 / 文档 / 版本信息
Copy-Item "$SRC\DL评论助手_V2_客户使用_最终版.zip" $REPO -Force
(Get-FileHash "$REPO\DL评论助手_V2_客户使用_最终版.zip" -Algorithm SHA256).Hash.ToLower() +
  "  DL评论助手_V2_客户使用_最终版.zip" | Set-Content "$REPO\DL评论助手_V2_客户使用_最终版.zip.sha256"
Copy-Item "$SRC\01_客户使用\V2_客户安装与使用说明.md" "$REPO\01_客户使用" -Force
Copy-Item "$SRC\03_需求与维护文档\DL评论助手_维护说明.md" "$REPO\03_需求与维护文档" -Force
# 手工更新 版本信息.json 的 version / buildDate / sha256，README 的版本与修复摘要

# 4. 提交推送
git add -A
git status --short      # 确认没有 node_modules / *.bak / _backup 混入
git commit -m "更新至 vX.Y.Z：<一句话摘要>"
git push
```

**凭据**：`gh` 已装在 `C:\Users\Administrator\AppData\Local\gh\bin\gh.exe`，账号 `leidalin`（显示名 `DL-cn`），device-flow OAuth（scope `repo`、`workflow`），token 存于 `%APPDATA%\GitHub CLI\hosts.yml`，`gh auth setup-git` 已接管 git 凭据。缺失 `read:org` 不影响本仓库操作。若客户端里 push 仍要密码，检查 `git config --global --get-regexp credential` 里是否残留 `helper-selector`。

**注意**：这个仓库公开，任何被写进源码/文档的内网地址、账号密码、Key 都会公开。历史上曾误建过私有仓库 `leidalin/DL-comment-helper`（内容是本仓库的子集），已弃用，不要再往那里推。

---

# 变更记录

## 2026-12-18　V2.4.5 截图卡片右侧操作按钮排版修复

- 修复截图存档卡片底部“大图 / 下载 / 删除”受 Element 默认按钮间距影响导致的错位、挤压和换行：统一右对齐、零外边距、紧凑高度与字号，不换行。
- 产物：版本 2.4.5；`vue-tsc --noEmit` 通过；交付 zip 525,168 字节，SHA256 `15427ce4289ccee61a725d82c3e77116b8b568961bbb4852818076c405a558e2`。

## 2026-12-18　V2.4.4 审计筛选改下拉 + 悬浮提示精简排版

- 审计列表六项单选按钮改为一个下拉选择框（内容异常/全部记录/内容正常/已审核/空白忽略/待审计），工具栏更紧凑；已审核按钮文案缩短为“标记已审核”。
- 在线卡片、审计统计行、一键审计/查看异常/标记已审核按钮加入原生悬浮提示，鼠标放上去才显示解释，不占界面文字。
- 统一 Element 下拉框、按钮、复选框圆角与浅灰边框，隐藏导入区冗余占位长文案；工具栏支持自动换行避免挤压。
- 产物：版本 2.4.4；`vue-tsc --noEmit` 通过；交付 zip 525,102 字节，SHA256 `c7873bbb38cca89146c019e87a00e4e6a3864151374e8421c6f3f57bfd85138e`；上一代备份 `backup\20261218_v243_before_v244\`。

## 2026-12-18　V2.4.3 白色简约 UI 改版

- 侧边栏导航加入线性 SVG 图标（评论、截图、审计、设置），统一白底/浅灰悬停/深灰选中态。
- 整体改为白色打底、浅灰分隔、圆角卡片：淡化标题说明与日志副标题，隐藏顶栏平台标签，统一按钮为浅灰胶囊、表格弱化表头、AI 解读与日志区改为浅灰卡片。
- 产物：版本 2.4.3；`vue-tsc --noEmit` 通过；三处产物各 28 个文件哈希一致；交付 zip 524,861 字节，SHA256 `4a456c5d47b4e4796b955494bef5f5835209e6e4b4ee18faf9bcc249d436996f`；上一代备份 `backup\20261218_v242_before_v243\`。

## 2026-12-18　V2.4.2 审计汇总精简 + 整体配色简约化

- 首页内容审计栏压缩为一行：“内容审计｜有效 N · 正常 N · 异常 N · 已审核 N · 待审计 N”，按钮改为“一键审计 / 查看异常”，去掉解释性长文案与空白说明。
- 整体配色改为白底、浅灰分隔、深灰文字、圆角卡片的简约风格；降低导航、按钮、审计栏和在线卡片的饱和色，仅保留必要状态色。
- 产物：版本 2.4.2；`vue-tsc --noEmit` 通过；三处产物各 28 个文件哈希一致；交付 zip 523,345 字节，SHA256 `3d22b7938b8aaa7f5906463f7d0bdd08fa6fcf16150c161a37feabe0a169d32c`；上一代备份 `backup\20261218_v241_before_v242\`。

## 2026-12-18　V2.4.1 在线卡片极简显示

- 侧边栏在线卡片只显示“在线 N”，隐藏端口、本月累计、人数及说明文字；统计逻辑不变。
- 产物：版本 2.4.1；`vue-tsc --noEmit` 通过；三处产物各 28 个文件哈希一致；交付 zip 523,191 字节，SHA256 `c5b98a21e628c5578d6d6e2d752d7a346c600bc461baace598008c1ae8d711f4`；上一代备份 `backup\20261218_v240_before_v241\`。

## 2026-12-18　V2.4.0 局域网 Agent 固定端口监听 + 互相扫描在线人数

- 新增 `G:\AIAgentdist\dsh\scripts\dl_usage_agent.mjs`：每台电脑运行后监听 TCP `0.0.0.0:17893`，收到 `DL_USAGE_PROBE_V1` 返回标识 `DL_COMMENT_AGENT_V1`、主机名、实例 ID；同时每 60 秒扫描同网段 17893 端口，只有返回该标识的 IP 才计入在线人数，相同 IP 去重只算 1 个。
- 不再用 ping/ARP 统计普通设备。当前机器已启动 Agent（PID 933896，端口 17893 LISTEN），Windows 防火墙已放行 TCP 17893；实机扫描结果在线唯一 IP 1 个（192.168.1.200，主机 ldl），本月累计 1 个。其他电脑需要各自运行 Agent 后才会被互相发现并计入。
- 侧边栏“运行正常”上方在线卡片显示在线使用人数、监听端口、本月累计；仪表盘实机显示“在线使用人数 1，端口 17893 · 本月累计 1 人（同 IP 计 1）”。
- 产物：版本 2.4.0；`vue-tsc --noEmit` 通过；三处产物各 28 个文件哈希一致；交付 zip 523,388 字节，SHA256 `9afb2d6fa2f4c18b5903f0dd2a56bd60ac77af0d7322481837ef96f987b0eecc`；上一代备份 `backup\20261218_v239_before_v240\`。

## 2026-12-18　V2.3.9 侧边栏显示在线使用人数

- 侧边栏“运行正常”上方新增在线使用卡片：显示当前局域网在线唯一 IP 数、本月累计唯一 IP 数（同 IP 计 1）。
- 后台新增 `dl-usage-stats-refresh` 闹钟，每分钟读取扩展目录 `usage-stats.json` 写入 `chrome.storage.local.lanUsageStats`；仪表盘监听该键实时刷新。
- `lan_usage_stats.mjs` 支持 `--stats-file` 与 `--watch 60000`；当前已启动隐藏后台进程每 60 秒扫描 192.168.1.1-254 并更新 `dist/usage-stats.json`。实测界面显示“在线使用人数 20，本月累计 21 人（同 IP 计 1）”。
- 产物：版本 2.3.9；`vue-tsc --noEmit` 通过；三处产物各 28 个文件哈希一致；交付 zip 523,358 字节，SHA256 `331e11f4ab3b00560e8927a24f280f1b187cb4b0b7a0c75fa30daf480d450788`；上一代备份 `backup\20261218_v238_before_v239\`。

## 2026-12-18　V2.3.8 稳定账号 ID 实测与头条/百家号补充

- **实测结果**：今日头条公开评论接口每条包含 `user_id`（当前账号“山中自有真善美”为 `1231893005613422`）；知乎登录态接口每条评论 `author.id`（当前账号“大叔的温柔”为 `b2ed70fbc8e4d79725358559c39753de`）；搜狐用户接口返回 `userId:18116024`，评论列表 `item.userId=18116024` 与账号一一对应；百家号页面/接口被百度安全验证拦截，未能从公网 curl 直接确认稳定字段。
- **头条**：扫描评论时用精确昵称找到本人首条评论后记录其 `user_id`，后续优先按数字 `user_id` 匹配，昵称兜底。
- **百家号**：若评论接口项包含 `uk/user_id/uid/userKey`，记录本人稳定 ID 并优先按 ID 匹配；若接口不返回这些字段则继续精确 `uname` 匹配。
- 产物：版本 2.3.8；`vue-tsc --noEmit` 通过；交付 zip 522,455 字节，SHA256 `90bb4304b35dc3c603a572a2b2e2d02504989f604a3670c47db570fcf840ab81`；上一代备份 `backup\20261218_v237_before_v238\`。

## 2026-12-18　V2.3.7 知乎/搜狐稳定账号 ID 优先 + 局域网/月度在线统计脚本

- **稳定 ID 匹配**：知乎评论接口在拿到当前账号 `id/url_token` 时优先用作者 ID 匹配，名称仅作兜底；搜狐用户接口拿到 `userId/id/uid` 时优先用评论 `item.userId` 匹配，名称仅兜底。CSDN、网易此前已支持稳定 ID。
- **局域网与月度在线统计**：新增独立脚本 `G:\AIAgentdist\dsh\scripts\lan_usage_stats.mjs`，并发 ping 指定网段并读取 ARP 表补充禁 ping 设备，按 IP 去重写入 `G:\AIAgentdist\dsh\output\usage\lan_usage.json`，同时累计当日与当月唯一 IP 数。实测 192.168.1.1-254 在线唯一 IP 21 个，当月唯一 IP 21 个。
- **产物**：版本 2.3.7；`vue-tsc --noEmit` 通过；交付 zip 522,236 字节，SHA256 `6d56e0fa384f6dcbde40ae6468ac179e63df7407e370dbeacd14639a7bcb37f2`；上一代备份 `backup\20261218_v236_before_v237\`。

## 2026-12-18　V2.3.6 审计规则再次去误报：正常讨论“AI助手”不算异常

- “AI身份/系统提示”规则移除裸 `AI助手` 与泛化 `无法…` 匹配，只保留“系统提示词/system prompt/作为AI/我是AI/抱歉我无法/我无法评论”等真正的元信息泄漏句式；正常评论讨论 AI 助手、提示词、沙箱等不再误报。
- 产物：版本 2.3.6；`vue-tsc --noEmit` 通过；交付 zip 522,053 字节，SHA256 `0ec2a12f1b1d70b1b4800eaa2803ae66898464d9f368f036bb311081a4bfd7dc`；上一代备份 `backup\20261218_v235_before_v236\`。

## 2026-12-18　V2.3.5 审计规则去误报：正常讨论“提示词”不再算异常

- 审计规则中“AI身份/系统提示”只匹配“系统提示词/system prompt/作为AI/我是AI/语言模型/AI助手/无法评论”等真正的元信息泄漏；正常评论正文讨论“提示词”不再误报。
- 产物：版本 2.3.5；`vue-tsc --noEmit` 通过；交付 zip 522,072 字节，SHA256 `92e24c5258ecf6e9e2409081e600d230919fedb65b1e65379ec6a1e130f12933`；上一代备份 `backup\20261218_v234_before_v235\`。

## 2026-12-18　V2.3.4 评论审计异常筛选

- 评论审计列表新增筛选：只看异常 / 全部 / 内容正常 / 已审核 / 空白忽略 / 待审计；从侧边栏“评论审计”或首页“只看异常评论”进入时默认只显示内容异常记录，不再需要逐条翻找。
- 切换筛选自动回到第 1 页并清空选择；分页总数按当前筛选结果计算。
- 产物：版本 2.3.4；`vue-tsc --noEmit` 通过；三处产物各 27 个文件哈希一致；交付 zip 522,059 字节，SHA256 `906b7a803c34299b4c52850ef429eb56a67891298c8ce2f3c7c04f178ddbccef`；上一代备份 `backup\20261218_v233_before_v234\`。

## 2026-12-17　V2.3.3 异常评论多选人工审核

- 评论审计列表支持勾选多条记录，点击“标记选中已审核”写入 `auditStatus='reviewed'`；已审核记录默认从列表隐藏，不计入内容异常数量，仍保留本地记录；可通过“显示已审核记录”复选框临时查看。
- 重新执行一键审计时保留 `reviewed` 状态，不会把人工确认过的评论重新标成异常。
- 产物：版本 2.3.3；`vue-tsc --noEmit` 通过；三处产物各 27 个文件哈希一致；交付 zip 521,882 字节，SHA256 `0fa2ce97e99332258c5b25d85b0a106cde03f12321177ded905bb3d5ade50087`；上一代备份 `backup\20261217_v232_before_v233\`。

## 2026-12-17　V2.3.2 空白评论不计入审计异常，移除文章列表审计徽标

- `auditCommentText` 对空正文返回 `ignored: true`，不计异常也不计正常；发布历史新增 `ignored` 状态，界面显示“空白忽略”，审计汇总单独显示空白条数。
- 移除文章标题下方的“审计异常 N 条”红色徽标和侧边栏红色数字徽标，避免列表杂乱；异常明细仍在“评论审计”页面查看和删除。
- 产物：版本 2.3.2；`vue-tsc --noEmit` 通过；三处产物各 27 个文件哈希一致；交付 zip 521,582 字节，SHA256 `4116648edb57e9a41d5cd77163851bead6d468f66a66af78b6eb05aae5bae76c`；上一代备份 `backup\20261217_v231_before_v232\`。

## 2026-12-17　V2.3.1 审计语义澄清：内容异常不等于发布失败

- 审计汇总栏、历史表列名改为“发布状态 / 内容审计”，审计状态显示“内容正常 / 内容异常 / 待审计”；实时日志新增“评论审计”分支，明确内容异常只说明正文有问题，不代表发布失败，空正文可能已发出，需要到平台核对。
- 空正文审计原因改为“正文为空（可能已发布空评论，请到平台核对）”。
- 产物：版本 2.3.1；`vue-tsc --noEmit` 通过；三处产物各 27 个文件哈希一致；交付 zip 521,576 字节，SHA256 `c19e431a77937cda6d6763c4b38c317951144490c284397930cb36ba2cfa7ddd`；上一代备份 `backup\20261217_v230_before_v231\`。

## 2026-12-17　V2.3.0 风控按平台单独暂停 + 评论审计界面

- **按平台暂停**：`RISK_CONTROL_BLOCKED` 只暂停当前平台。当前平台的操作窗口保留供人工验证，该平台剩余队列移入 `pausedPlatformItems` 不关闭；操作表面解绑后，其他平台新建窗口继续执行，最终复扫跳过暂停平台。
- **恢复入口**：任务完成消息带 `pausedPlatforms`（平台、剩余链接、操作窗口）；主界面新增暂停平台面板，可点“我已处理验证，重试该平台”重新发起该平台任务，或“关闭该平台窗口/跳过”。后台新增 `CLOSE_PAUSED_SURFACE` 关闭对应窗口。
- **评论审计界面**：侧边栏新增“评论审计”（原隐藏的 history 视图）并显示异常数量徽标；评论管理页指标下方新增审计汇总栏（正常 / 异常 / 未审计数量 + 一键审计 + 查看明细）；历史表新增“删除记录”和“删除全部异常记录”，只删除插件本地历史与提交台账记录，不自动删除平台已发布评论。
- **产物**：版本 2.3.0；`vue-tsc --noEmit` 通过；三处产物各 27 个文件哈希一致；交付 zip 521,349 字节，SHA256 `5eed06dd86066690b3ab508a82439b97d53518a709a1c84c73b139e1f5b14602`；上一代备份 `backup\20261217_v222_before_v230\`。

## 2026-12-17　V2.2.2 待审核徽标直接以台账为准

- 仪表盘加载时读取 `commentSubmissionLedger`，只按 `status === 'submitted'` 的条目计算待审核数量，不再依赖 IndexedDB 记录里可能滞后的 `pendingCommentCount`；台账中已转 `visible` / `expired` 的条目立即从界面消失。
- 产物：版本 2.2.2；`vue-tsc --noEmit` 通过；三处产物各 27 个文件哈希一致；交付 zip 519,400 字节，SHA256 `ba8f91a9490e1dfa8a13e1e5414e4923eba5b2580894df5e594a8c9ae069198a`；上一代备份 `backup\20261217_v221_before_v222\`。

## 2026-12-17　V2.2.1 待审核清除后界面自动刷新

- 后台在延迟复核/到期清理后写入 `commentLedgerVersion` 时间戳；仪表盘监听该存储键并自动重新读取 IndexedDB，待审核徽标无需手动刷新即可消失。
- 实机台账检查确认：CSDN 文章 172118110 的待审核条目已转为 visible（checkCount 4，pending 0），此前界面仍显示“待审核 1 条”是仪表盘未重新加载 IndexedDB；本版修复自动刷新。
- 产物：版本 2.2.1；`vue-tsc --noEmit` 通过；三处产物各 27 个文件哈希一致；交付 zip 519,283 字节，SHA256 `f7c818c013acf6508715ededb701b774ef5e8892c8fafaaf2d24900a61816c70`；上一代备份 `backup\20261217_v220_before_v221\`。

## 2026-12-17　V2.2.0 待审核自动复核最多3次消失 + 评论/点赞收藏加速

- **待审核自动消失**：台账新增 `expired` 状态；后台每分钟自动复核，`checkCount` 最多累计 3 次。复核到公开可见数量增加时立即转 `visible`；3 次后仍不可见则标记 `expired`，从“待审核 N 条”计数消失，不再自动重发，也不覆盖已有可见评论数。新增 `updateRecordPendingCount` 只更新待审核字段。
- **评论加速**：非 CSDN 评论间隔由 1.5–4 秒降为 0.6–1.2 秒；CSDN 由 12–18 秒降为 5–7 秒；评论任务全局/平台间隔由 1.5–4 秒降为 0.7–1.4 秒；连续失败/待确认自动放慢 3 倍。
- **点赞收藏加速**：平台间隔由 12–22 秒降为 2.5–4.5 秒；全局间隔由 7–13 秒降为 1.2–2.4 秒；纯点赞收藏任务在 ensureInteractions 已确认成功时跳过第二次完整扫描；操作窗口加载等待由 1250ms 降为 800ms。
- **产物**：版本 2.2.0；`vue-tsc --noEmit` 通过；三处产物各 27 个文件哈希一致；交付 zip 519,246 字节，SHA256 `7541ae73aa7c194c27b1a1d7c3ab6a73f206c5c38d72cbac5287e50560534d73`；上一代备份 `backup\20261217_v212_before_v220\`。

## 2026-12-17　V2.1.2 AI 运行解读返回值修正 + 实机验证

- **修正**：`clientCommand` 返回的是后台 `data`，`analyzeLogsWithAi` 误按 `response.success` 判断导致误报不可用；改为读取 `response.summary`。已在用户 Chrome 实机点击“AI 解读当前运行”，成功返回 6 行自然语言诊断（识别出知乎/百家号成功、CSDN 多次未提交、网易/搜狐/头条待平台展示，并建议暂停 CSDN 自动重试）。
- **备份**：v2.1.1 备份到 `backup\20261217_v211_before_v212\`。
- **产物**：版本 2.1.2；`vue-tsc --noEmit` 通过；三处产物各 27 个文件哈希一致；交付 zip 518,996 字节，SHA256 `2a38ee6a9d722b0697ce4b61d096a655186f95b39d998f21b817e9e34077e554`；Chrome 已重新加载并显示版本 v2.1.2。

## 2026-12-17　V2.1.1 CSDN 按钮就绪加固 + 实时日志自然语言 + AI 运行解读

- **CSDN 评论提交**：`readCsdnControls` 新增 `button` 滚动目标；输入后按钮短暂 disabled 时最多等待 12×250ms，并在第 4/8 次补发 `input/change` 事件唤醒 Vue 状态；按钮仍不可用且页面有滑块时明确返回滑块提示，不再笼统报按钮失败。
- **实时操作日志**：新增 `humanizeLog`，将技术错误码/URL/ID/原始 detail 隐藏，统一翻译为“需要人工验证 / 需要登录 / 等待平台展示 / 评论未提交 / AI 服务异常 / 评论截图”等自然语言分类与处理建议。
- **AI 运行解读**：后台 `local-client.ts` 通用化 `callAi` 支持自定义系统提示与提示词，新增 `ANALYZE_RUNTIME_LOGS` 命令（已加入 `CLIENT_COMMANDS`）；界面实时日志上方新增“AI 解读当前运行”按钮，把最近 35 条日志交给已配置的大模型，输出 3–6 行大白话状态、原因和下一步建议。
- **备份与产物**：上一代 v2.1.0 备份到 `backup\20261217_v2100_before_v211\`；v2.1.1 三处产物各 27 个文件哈希一致；交付 zip 519,006 字节，SHA256 `a838983a7e0565ec4e9a751ce52fc51d61e520f36b20abfb7eb2dc5aae0b0ee9`。

## 2026-12-17　V2.1.0 评论台账 / 滑块恢复 / 账号与截图修复 / 导入与审计增强

- **上一代备份**：`backup\20261217_before_optimize_v2100\`（源码、构建产物、旧客户目录、旧交付 zip）。
- **评论提交台账**：`chrome.storage.local.commentSubmissionLedger` 记录每条已提交评论（`submitted` / `visible` / `rejected`），扫描结果按公开可见数量推进；待审核评论计入 `pendingCommentCount`，不当作缺评论自动补发；后台 `chrome.alarms` 每分钟最多延迟复核 3 篇文章。
- **发布计数修复**：CSDN 中途失败时保留已成功发布的 `commentTexts.length`，不再把 `afterCommentCount` 写成 0；搜狐、网易 `postSohu/postNetease` 增加点击后逐条确认，未确认不再记为成功。
- **滑块暂停与恢复**：`RISK_CONTROL_BLOCKED` 不再清空队列、不再关闭操作窗口，自动聚焦操作窗口等待人工完成；界面出现“我已完成验证，继续任务”按钮，通过 `SUPPLEMENT_RESUME` 从剩余队列继续。所有平台的提交失败都会复查滑块/验证码；固定定位弹层用 `getClientRects` 判断可见性。
- **账号匹配**：`resolvePlatformUsername` 改为自动识别优先，手动配置仅作识别失败兜底；新增 `lastDetectedUsername:<platform>` 缓存处理网易懒加载偶发识别不到；`isSameAccountName` 与百家号 `isAuthorMatched` 收紧为精确/忽略大小写相等，不再剥后缀容差。
- **截图策略**：自动截图不再只截最后一条评论，按当前账号全部评论逐条定位；每篇最多保留 5 张不同评论截图，同评论旧图去重，超过 5 条以 5 张为策略上限不算缺少；每张截图使用独立保存时间，裁剪失败写错误日志，汇总只统计仍存在的截图。
- **导入与界面**：导入前显示逐行预览（平台、有效/重复/无效/第三方、规范化 URL）；批量导入使用单事务 `saveRecordsFast`；新导入记录 `scanStatus='pending'`，未首次扫描前不参与一键评论/点赞收藏；版本号改为读取 manifest。
- **扫描与速度**：批量检测并发从 5 降为 2；登录未登录判定改为连续 3 次 700ms 复检减少假未登录；AI 评论生成提前预取下一条，与当前评论输入提交并行。
- **评论审计**：新增 `shared/commentAudit.ts`，拦截混入字数限制、输入框、系统提示、AI 身份、Markdown/链接等无关内容的评论；AI 生成命中时自动重写一次，仍异常则拒绝发布；发布历史自动标记 `auditStatus/auditIssues`；界面新增“一键审计评论”，异常文章在列表标记。
- **产物**：版本 2.1.0；`vue-tsc --noEmit` 通过；`release-dist`、`dist`、`01_客户使用\浏览器插件` 三处各 27 个文件且哈希一致；交付 zip 516,870 字节，SHA256 `f00b8a9bd1d64341a23809ce8b6535bfe980eec32ee9c516f303e9db394180e8`。

## 2026-10-27（晚）　CSDN 点击校验误伤 + 百家号账号识别修复

用户反馈：CSDN 旧模板文章 `169165251` 评论报 `CSDN受信任输入失败：CLICK_TARGET_MISMATCH`；百家号「右上角登录账号（百度通行证登录名）与发评论实际昵称对不上」，导致实际评论了但复检为 0 条、且被「当前登录账号与手动配置账号不一致」阻断点赞/评论。

1. **CSDN 输入框定位回归（新旧模板均兼容）**（`src/background/index.ts`）：
   - `readCsdnControls` / `clickCsdnSubmitHandler` / `prepareCsdnEditor` 的 editor 选择由「单条 querySelectorAll + find(rendered)」改为**两轮优先**：先找 `textarea#comment_content` 等原生 textarea，找不到再退回 `.comment-input-box/.comment-editor` 的 contenteditable，最后才兜底任意 `[contenteditable="true"]`。原因：querySelectorAll 按文档顺序返回，把 textarea 写在选择器串前面并不能真正优先，页面上的其它 contenteditable 会被误当评论输入框。
   - editor 点击的 `CLICK_TARGET_MISMATCH` 不再硬失败：输入框中心被右侧浮层/占位覆盖时跳过坐标校验，交由后续 `prepareCsdnEditor` 的 JS focus 聚焦输入框，受信任输入链不受影响。
   - **发布按钮点击同样不再硬失败**：输入完文字后仍报 `CSDN评论发布按钮位置发生变化`，根因是 `dispatchTrustedClick` 的按钮校验选择器漏了 `[role="button"][class*="comment-submit" i]`（`readCsdnControls`/`clickCsdnSubmitHandler` 都有、唯独点击校验没有），且按钮中心被 CSDN 右侧浮层盖住时坐标校验过不去。现已补上该选择器，并把 `CLICK_TARGET_MISMATCH` 由「直接报错」改为「跳过受信任鼠标点击、改走 `clickCsdnSubmitHandler`（`button.click()`）兜底提交」。
2. **百家号账号识别**（`src/content/baijiahao.ts`）：
   - 新增 `detectUsernameFromCommentBox`：优先从评论区输入框（`textarea[placeholder="发表神评妙论"]` 所在 `.x-interact-publish` 等容器）旁的头像 `img[alt/title]` 与昵称元素读取**评论实际归属的昵称**。
   - `detectCurrentUsername` 探测顺序调整为：评论区昵称 → 顶部导航/个人中心 → localStorage → 最后才兜底百度通行证 `UN` Cookie（`UN` 存的是登录名，可能和百家号昵称不一致）。
   - `NON_ACCOUNT_TEXT` 增加「头像/用户头像/默认头像/我的头像/avatar」等占位文案，避免头像 alt 被当成昵称。
3. **产物**：版本号 **2.0.10**（`package.json` / `manifest.json`）；`release-dist`、`dist`、`01_客户使用\浏览器插件` 三处严格一致（各 27 个文件）；`vue-tsc --noEmit` 通过；交付包重打包 **510,291 字节**，SHA256 `83563c0f9c256f23dc79e9cfed11ece117d3a438c1e5327704c1a112cc505e04`，已更新 `SHA256SUMS.txt`；旧包备份为 `.zip.backup-20261027-v209` / `.zip.backup-20261027-v210a`。

## 2026-10-27　CSDN 旧模板评论输入框修复

用户反馈：CSDN 部分老文章（如 `blog.csdn.net/lygtian/article/details/169165251`）评论时报“找不到CSDN评论输入框”，实测该文仍为旧模板（`body.nodata`、有 `#toolBarBox`，非 simpleColumnTemplate），而其它新模板 CSDN 文章评论正常。

1. **根因**（真实浏览器 + CDP 复现）：旧模板的评论输入框 `textarea#comment_content` 初始被 `#commentSideBoxshadow`（`display:none` 的右侧评论抽屉）包裹，`readCsdnControls` 的 rendered 判定（要求宽高>0）恒找不到 editor。打开抽屉的入口是 `li.tool-item-comment` 内部的 `a.tool-item-href.go-side-comment`（a 链接），而 `openCsdnCommentPanel` 用 `document.querySelector` 会按 DOM 顺序先命中 `li.tool-item-comment`（li 容器），`li.click()` 不会打开抽屉，于是 editor 一直不渲染，最终落到“找不到CSDN评论输入框”。
2. **修复**（`src/background/index.ts`）：
   - `readCsdnControls` 的 opener 定位改为优先 a 链接（`el.tagName === 'A'`），li 容器仅兜底；
   - `openCsdnCommentPanel` 的 opener 选择器去掉裸 `li.tool-item-comment` 作首选，先查 a 链接（`a.tool-item-href.go-side-comment` 等），查不到才兜底 `li.tool-item-comment`。
   - 新旧模板均兼容：新模板 `a.sidebar-item.go-side-comment` 依然优先命中，行为不变。
   - 补充兜底：旧模板评论入口在固定定位的左侧工具栏里，`scrollIntoView` 对其无效、受信任坐标点击可能点到视口边缘而没打开抽屉；已在等不到 editor 时再用评论入口处理器（JS click）兜底打开一次并重新等待。
3. **产物**：版本号 **2.0.9**（`package.json` / `manifest.json`）；`release-dist`、`dist`、`01_客户使用\浏览器插件` 三处严格一致（各 27 个文件）；交付包重打包 **509,759 字节**，SHA256 `10496cb5da7b990372379ecead971f911ebf3ba1d777e2f5b7c5422b0dc6ec13`，已更新 `SHA256SUMS.txt`；旧包备份为 `.zip.backup-20261027`。

## 2026-10-26（下午四轮）　知乎发布确认延时加固、CSDN防点错收藏、全局任务停止与端口自动重试

用户反馈 2.0.7 实测仍有异常：知乎报“已点击知乎发布按钮，但页面未确认新评论”；CSDN 评论时误点击了收藏按钮；任务停止按钮在连接中断后无法停止后台任务；CSDN 偶报“Could not establish connection. Receiving end does not exist.”。

1. **知乎发布确认与深度加固**（`src/background/index.ts`）：
   - 实测证明受信任点击知乎“发布”按钮后 500ms 内 Draft.js 输入框会清空且按钮置灰，评论成功上屏；
   - 旧代码中 `operateZhihuSubmitButton` 与 `scrollZhihuSubmitButtonIntoView` 向上寻找按钮深度写死为 10，而实测知乎最新 Draft.js 编辑器与按钮的最大深度为 12，统一放宽到 12；
   - 发布后轮询等待时间从 3 秒（12次）延长至 7.2 秒（24次），且发布成功判定除了 Draft.js 清空外，扩大 `.CommentContent` 的选择器匹配（包含 `.CommentContent`, `[class*="CommentContent"]`, `[class*="comment-content"]`, `[class*="CommentItem"]`），避免网络延迟导致过早误判超时。
2. **CSDN 误点收藏彻底修复**（`src/content/actions.ts` 与 `src/background/index.ts`）：
   - `ensureInteractions` 在仅要求评论时（`actions = { comment: true, like: false, collect: false }`），旧逻辑判断使用 `actions.like !== false` 和 `actions.collect !== false`，当缺少显式否定或参数默认时引发点赞与收藏被误触发；已全部修复为显式强校验 `actions.like === true` 与 `actions.collect === true`；
   - `dispatchTrustedClick` 增加目标元素与文本正则校验机制（`CLICK_TARGET_MISMATCH` 拦截）：点击前在浏览器内做 `document.elementFromPoint` 验证，若当前落点元素被移动侧栏或广告覆盖、属于非预期目标，立即拒绝盲点，转由评论面板专用打开器处理，绝对不点收藏按钮。
3. **全局任务停止机制（彻底解决任务无法停止）**（`src/background/index.ts` 与 `src/dashboard/App.vue`）：
   - 旧代码在 port 连接断开或刷新时，`stopActiveTask`/`stopSupplement`/`stopBatch` 会提前退出导致用户点击停止无响应；
   - Service Worker 中引入全局 `activeTaskControllers` 注册池，并增加 `CANCEL_ALL_TASKS` 消息指令；无论 port 是否存活，前端点击“停止”时均向后台发送最高优先级取消指令，后台立即一键终止所有正在运行的批量扫描与智能补齐控制器，并关闭关联标签页。
4. **CSDN 通信通道自动重试与兜底注入**（`src/background/index.ts`）：
   - 新建 CSDN 窗口在 DOM 虽就绪但 content script 尚未挂载完成时，向页面发送 `SUPPLEMENT_PAGE` 改用 `sendMessageWithRetry`，失败时自动重试并尝试重新注入 `content/index.js`，彻底消除 `Receiving end does not exist` 报错。
5. **产物**：版本号升级为 **2.0.8**；`release-dist`、`dist`、`01_客户使用\浏览器插件` 三处严格一致（各 27 个文件，历史 hash 资源已清，无调试语句）；交付包重打包为 **509,531 字节**，SHA256 `f7337ea5b4fb141ea3745c44f862b81e9c9ec46ae873bd08420e6e5a5253ac93`，已更新 `SHA256SUMS.txt`；旧包备份为 `.zip.backup-20261026-r5`。

## 2026-10-26（下午三轮）　知乎“找不到输入框”根因修复 + 真实浏览器实测

用户实测 2.0.6 后仍反馈：知乎报“找不到当前知乎主评论输入框”、CSDN 报“找不到CSDN评论输入框”。本轮用 CDP 连真实浏览器（已登录知乎/CSDN）逐平台复现，不再盲猜选择器。

1. **知乎“找不到输入框”根因（`src/background/index.ts`）**：知乎文章页的评论编辑器是**页面底部内联的 Draft.js 输入框**（不在弹窗里，`getBoundingClientRect` 的 y≈4200，远超视口高）。旧 `readZhihuControls` 用 `findContext` **只有同时找到“发布”按钮才返回编辑器**——而知乎是先渲染编辑器、真实点击编辑器后才挂载“发布”按钮，按钮未挂载时连编辑器坐标一起被丢弃（返回空对象），后续判定自然误报“找不到输入框”。已改为**编辑器与发布按钮分开定位**：始终返回编辑器坐标（找不到按钮只置空 `buttonPoint`），并且每次读取都把编辑器 `scrollIntoView` 滚到视口中心（旧版 `readZhihuControls` 不滚动，只有 `readZhihuEditor` 滚，两处不一致）。
2. **真实浏览器实测结论**（`chrome.debugger` 受信任点击 `Input.dispatchMouseEvent`，与插件同机制）：知乎入口 `button.BottomActions-CommentBtn` 点击后编辑器挂载、`scrollIntoView` 在后台窗口也生效（scrollY 0→3815）、受信任点击编辑器后 `activeElement` 正确聚焦且“发布”按钮在共同祖先 6 层内挂载；CSDN 入口 `a.sidebar-item.go-side-comment` 受信任点击后 `textarea#comment_content` 立即可见（1100px 视口下 x≈617, w≈444）。**选择器与受信任点击机制均正常**，问题只在 `readZhihuControls` 的编辑器/按钮耦合逻辑。
3. **产物**：版本号升到 **2.0.7**（`package.json` / `manifest.json`）；`release-dist`、`dist`、`01_客户使用\浏览器插件` 三处一致（各 27 个文件，无 console/debugger、无源码与 map）；交付包按插件根目录重打包 **508,856 字节**，SHA256 `ad9702044a8c0f6a2edc83fb6c9fa1e7ad1d2936137dd88f0e41145d25303a11`，已更新 `SHA256SUMS.txt`；旧包备份为 `.zip.backup-20261026-r4`。
4. **仍需实测确认**：若 2.0.7 在已登录状态下仍有个别知乎文章失败，请导出「系统设置 → 诊断日志与问题反馈 → 完整诊断日志」JSON，重点看 `renderedEditorCount`（编辑器是否渲染）与 `buttonPoint`（发布按钮是否挂载）；网易“无法确认当前登录账号”仍是账号安全拦截，需确认已登录网易或在「账号设置」填写网易昵称。

## 2026-10-26（下午二轮）　AI 评论生成与失败原因可见性修复

用户实测 2.0.5 后反馈：知乎仍报“找不到当前知乎主评论输入框”、CSDN 报“找不到CSDN评论输入框”、知乎报“AI 生成了重复评论”、网易报“无法确认当前登录账号”；并指出批量检测只提示“失败 N 条”却不说明为什么失败。

1. **AIProxy Codex“返回内容不完整”（根因）**：`src/background/local-client.ts` 的 Responses（Codex）通道 `max_output_tokens` 只设了 **500**，而 Claude 通道是 2048、普通 Chat 是 1000，输出上限太低导致 Codex 频繁 `status: incomplete`。已改为 **2048**，与其它通道对齐。
2. **“AI 生成了重复评论”**：`generateComment` 原来只做精确匹配、命中即失败。现命中重复时**带“务必输出全新内容”的强调自动重试一次**，仍重复才报错，减少因模型偶发重复导致的整条任务失败。
3. **批量检测/重新检测失败原因可见**（`src/dashboard/App.vue`）：`rescanAllRecords` 与导入检测完成的汇总提示现在会带上**每条失败的平台与原因**（如“知乎：找不到当前知乎主评论输入框；CSDN：找不到CSDN评论输入框”，超 3 条折叠为“另有 N 条”），并把每条失败原因写入操作日志，不再只有“失败 N 条”。
4. **知乎“找不到输入框”补未登录判定**（`src/background/index.ts`）：`readZhihuControls` 读不到“编辑器+发布按钮”且重读编辑器也不在视口时，此前直接报“找不到输入框”，漏了登录判定；现先 `readZhihuLoginPrompt` 判定，未登录则明确提示“知乎当前未登录，请登录后重试”。
5. **CSDN“找不到评论输入框”补未登录/滑块判定**：打开评论面板后输入框未出现时，先读 `readCsdnNotice` 区分“CSDN 未登录”与“滑块验证”，再落到“找不到评论输入框”，避免把登录/验证问题误报成选择器失效。
6. **产物**：版本号升到 **2.0.6**（`package.json` / `manifest.json`）；`release-dist`、`dist`、`01_客户使用\浏览器插件` 三处一致（各 27 个文件，无 console/debugger、无源码与 map）；交付包按插件根目录重打包 **508,685 字节**，SHA256 `a03bd815ecab6f968ce483ccf7db7c2f1ebefd8299d7445c01b65232cdbd2206`，已更新 `SHA256SUMS.txt`；旧包备份为 `.zip.backup-20261026-r3`。
7. **仍需实测确认**：知乎/CSDN 若在**已登录**状态下仍报“找不到输入框”，说明是页面结构（编辑器/发布按钮选择器）又变了，需要导出「系统设置 → 诊断日志与问题反馈 → 完整诊断日志」JSON，按里面的 `renderedEditorCount`/`openerFound`/账号探测结果定位具体选择器；网易“无法确认当前登录账号”是账号安全拦截，需要确认已登录网易，或在「账号设置」填写网易昵称。

## 2026-10-26　CSDN 新模板（simpleColumnTemplate）适配

用户反馈：CSDN 文章页改版后，插件识别不到点赞、收藏和评论（示例链接 `https://blog.csdn.net/lygtian/article/details/167675157`）。

1. **根因**：CSDN 全站换成 `simpleColumnTemplate`，`#toolBarBox` / `.tool-item` / `li#is-like` / `#blog_detail_zk_collection` 全部消失（2024 年的老文章也按新模板渲染），点赞、收藏、评论入口搬到右侧栏 `#sidebar-like` / `#sidebar-collect` / `a.sidebar-item.go-side-comment`。
2. **点赞/收藏**（`src/content/actions.ts`）：`ensureCsdn` 优先定位新侧栏控件、旧选择器作兜底；新增 `csdnSidebarState` 按 `img.def` / `img.active` 的显示状态（外加外层 `active` class）读取，替代原来的 `#is-like-imgactive.isactive` 与 `.collect-status`。收藏弹窗改为优先点 `li:not(.collected) .collect-btn`；弹窗里已出现 `li.collected` 时直接判为已收藏、不再点击，避免把已收藏的文章点成取消收藏。
3. **评论入口**（`src/content/evidence.ts`）：新模板入口正文只有数字，原来“文本必须含评论”的判断恒不命中；改为 `.go-side-comment` 类名直接命中，并兼容 `.sidebar-item` 前缀。
4. **评论发布**（`src/background/index.ts`）：`readCsdnControls` 与 `openCsdnCommentPanel` 的 opener 选择器补 `a.sidebar-item.go-side-comment`，否则受信任输入通道报“找不到CSDN评论入口”。评论区 DOM 与评论接口本身未变，扫描与截图逻辑不需要改。
5. **实测**：在 1100px 与 760px 两种宽度下确认侧栏三个按钮均可见、`img.def`/`img.active` 状态互斥；新模板渲染的评论面板仍为 `.comment-side-content` + `.comment-list-box`，`textarea#comment_content`、`input.btn-comment-input` 可正常使用。
6. **产物**：版本号升到 **2.0.4**（`package.json` / `manifest.json`）；`release-dist`、`dist`、`01_客户使用\浏览器插件` 三处一致（各 27 个文件，无 console/debugger、无源码与 map）；交付包按插件根目录重打包，505,279 字节，SHA256 `bd9c2525526047b0402f898cb539121207a01134c7dcc35d843c781f6448fc20`，已同步 `SHA256SUMS.txt`；旧包备份为 `.zip.backup-20261026`。

## 2026-10-26（下午）　登录态误判、知乎评论框、CSDN 滑块提醒修复

用户反馈三件事：没登录的平台能正常显示“未登录”即可，但已登录的知乎“找不到评论框”、CSDN“有时只发出 1 条且点击后没确认”；搜狐明明未登录却显示点赞收藏正常，明显有 bug；另希望 CSDN 弹出滑块时提醒用户手动过滑块。

1. **搜狐登录判定彻底失效（根因）**：旧的 `#meComment .login-area` / `.header-login` / `a[href*="login.sohu.com"]` 三个选择器在当前搜狐文章页都不存在。实测未登录页头是 `#head-login` 下的 `button.login-sohu`（正文“登录”），评论区是 `.unlogin-area` / `.textarea-unlogin`（正文“点击登录”），官方用户接口 `/comment/api/user` 返回 `code 403 请先登录`。已把这些选择器写进 `detectLoginRequiredWithRetry`，并把“点击登录 / 登录/注册”加入登录文案正则；`#meComment .textarea-unlogin` 类名本身即未登录标记，单独作为可见性判据。
2. **搜狐“未登录却显示已赞”假成功（根因）**：未登录时点搜狐“点赞”不会提示登录，而是先把图标乐观地切成 `.like-icon`、计数 +1，并插入 `.dialog-login` 引导登录（引导可被用户关掉或记住“不再提示”，所以不能只靠弹窗判断）。`readSohuLiked`/`readSohuCollected` 增加页面级未登录兜底 `sohuPageLoggedOut()`（认 `#meComment .unlogin-area` 与页头登录按钮），未登录一律返回 false；`ensureSohu` 在未登录或出现登录弹窗时直接停下并告警，不再把假成功写进记录。同时把 `[class*="like-icon"]` / `[class*="collection-icon"]` 这类会误命中 `no-*` 图标的宽松判断收紧为整词类名。
3. **知乎“找不到当前知乎主评论输入框”（根因）**：`prepareZhihuEditor` 只要找到编辑器就返回 true，导致“真实点击编辑器以挂载发布按钮”的补救分支被跳过；后面 `readZhihuControls` 需要“编辑器 + 发布按钮”成对，读不到就报错。已把就绪条件统一改成“编辑器 + 发布按钮”成对：先点评论入口等编辑器，再真实点击编辑器等发布按钮。知乎未登录时点开评论区只会弹登录框，新增 `readZhihuLoginPrompt` 把“未登录”与“选择器失效”区分开，直接提示“知乎当前未登录”。
4. **CSDN 滑块/未确认定位与提醒**：`readCsdnNotice` 读取 CSDN 自己的提示与滑块容器（含 `iframe[src*="captcha"]`、`.nc-container` 等），在点击提交前后、40 次轮询期间任一时刻发现滑块就立即停止并明确提示“请在页面中手动拖动滑块完成验证后重新点击评论”；未登录弹窗同样给出“CSDN当前未登录”。页面提示文案（频控/重复/未登录等）一并写进错误信息与操作日志。`detectRiskControlMessage` 增加滑块容器与“拖动/滑块”文案识别。
5. **连续评论节奏**：CSDN 每两条评论之间由 1.5s~4s 拉长到 12s~18s，并夹一次风控复检，减少短时间连发触发滑块导致“只发出 1 条”。CSDN 安全验证类失败统一按 `RISK_CONTROL_BLOCKED` 处理，批量任务安全暂停并在界面弹出提醒。
6. **产物**：版本号升到 **2.0.5**；`release-dist`、`dist`、`01_客户使用\浏览器插件` 三处一致（各 27 个文件）；交付包重打包 **507,142 字节**，SHA256 `fdf5e147ad98c76976e847e42072a2ff102ed93b8d571563574fa849283f213a`，已更新 `SHA256SUMS.txt`；旧包备份为 `.zip.backup-20261026-r2`。

## 2026-10-20　代码上 GitHub + 客户目录残留清理

1. **更新已有仓库** `leidalin/cnsinda-ai-dist`（公开，GPL-3.0）至 **v2.0.3**：`01_客户使用/浏览器插件` 换成新产物（27 个文件，旧哈希文件已清）、交付 zip 与 `.sha256` 更新、`版本信息.json` 改为 2.0.3 / 2026-10-20；**新增** `02_完整源码/插件源码`（源码 + 构建工程）与 `03_需求与维护文档/DL评论助手_维护说明.md`；README 补源码/文档入口与 2.0.3 修复摘要；新增 `.gitignore`。仓库共 75 个文件，同步步骤见第十一章。
2. **交付包校验**：zip 505,137 字节，SHA256 `96662b0a6d8a02544996c18b0dd8209922f9f07dc87a5511faead53928d34da3`，与 `SHA256SUMS.txt`、`版本信息.json`、仓库内 `.sha256` 四处一致（已从远端下载回校验）。
3. **清掉 10-16 遗留待办**：删除 `01_客户使用\浏览器插件\assets\` 下 4 个无引用的历史哈希文件（`dashboard-Cls8zRJR.js`、`dashboard-lnQwee-z.css`、`evidence-NVFe9YMf.js`、`index-BxSlOgMd.js`）。已核对 HTML 引用表，无一被 `src/*.html` 引用；现 `dist`、`release-dist`、`01_客户使用\浏览器插件` 三者完全一致（各 27 个文件）。
4. **发布前自检复验通过**：`dist` 内无 `console.` / `debugger;`、无 `.map/.ts/.vue`、`manifest.json` 无 `nativeMessaging`、`content_scripts` 覆盖 6 个平台、源码无硬编码 Key。
5. **已知遗留**：`src/background/local-client.ts:223` 仍是内网网关默认回退值 `http://192.168.1.100:8084`。仓库 `cnsinda-ai-dist` 是**公开**的，该地址已随源码公开——它只是 AIProxy 未指定网关时的兜底值，不含任何凭据。如介意，改为占位符后需重新 `build:release` 并同步三处产物。

## 2026-10-16（下午）　百家号重复评论事故

用户反馈：百家号评论完了，但第二次检测还是 0，导致补齐重复判定为“没评上”并反复补发评论（诊断日志 `DL评论助手诊断日志_2026-10-16_0747.json`）。

日志证据：`SAVE_SCAN_RESULT` 里 `commentCount: 0` 而 `totalCommentCount` 从 4 → 7 → 10 一路增长（评论确实发出去了），同一篇文章被连发 2 轮共 6 条；手动配置昵称后重新检测立刻变成 `匹配到:6条`。

1. **根因：百家号账号识别抓到了站点导航文案。** 用户当时没填百家号昵称，`detectCurrentUsername` 把页面顶部的“到百度首页”链接文本当成当前账号，`resolvePlatformUsername` 据此返回 `到百度首页`，用它去匹配评论作者自然恒为 0 → 补齐先判“本账号 0 条”发 3 条，复扫又是 0 → 再发 3 条。已新增 `isPlausibleAccountName`（关键词 + 固定文案黑名单），并在自动识别不到账号时把手动配置昵称作为别名兜底（避免被判“账号未知”而暂停补齐）。
2. **安全网：本链接本轮点过“发表”就不再自动补发评论。** `runSupplement()` 的统一复扫补做阶段原本只看 `commentCount` 是否达标，不看本轮是否已经发过。现在对 `results` 里 `commentPosted` 的链接只补点赞/收藏，评论缺项改为写 `supplement-comment-retry-skipped` 日志并在进度条提示“本轮已发表评论，复扫数量暂未同步；已跳过重复发布”。这条对搜狐 `COMMENT_PENDING_CONFIRMATION` 的链接同样生效。
3. **账号一致性判定放宽到后缀容差**：`shared/account.ts` 新增 `isSameAccountName`（全等 / 忽略大小写 / 允许末尾 1~3 位字母数字后缀）与 `getConfiguredUsername`；`resolvePlatformUsername` 的“手动账号与自动识别不一致”判定改用它，避免“大叔的温柔”vs“大叔的温柔i”被判成账号不一致而中断任务。
4. **产物**：`release-dist` / `dist` / `01_客户使用\浏览器插件` 已对齐（27 个文件）；交付包从 `release-dist` 重打包（505,137 字节，SHA256 `96662b0a…d34da3`）并更新 `SHA256SUMS.txt`；旧包备份为 `DL评论助手_V2_客户使用_最终版.zip.backup-20261016`。版本号仍为 **2.0.3**（本次未递增）。
5. **待办**：`01_客户使用\浏览器插件\assets\` 下 4 个历史哈希文件（`dashboard-Cls8zRJR.js`、`dashboard-lnQwee-z.css`、`evidence-NVFe9YMf.js`、`index-BxSlOgMd.js`）本次无权限删除，需手工清理；本次交付包已从 `release-dist` 直接打包，不含这 4 个文件。

## 2026-10-16　导入检测失效 / 网易检测 / 诊断日志

用户反馈：①「导入并快速检测」点击无效 ②网易链接检测失效（几乎每月都要修）③缺详细日志无法报错，希望系统设置能导出。

1. **「导入并快速检测」失效**：模板绑定的 `importAndStartDetection` 在脚本里**根本没有定义**（10-09 改版改了函数名只留模板引用），点击无反应。已新增该函数：先落库再检测。`startBatch()` 改为可接收分类结果，**必须先按导入前的分类结果启动检测**——`importUrlsOnly` 会清空输入框，清空后分类集合为空会导致检测无目标。已全量扫描模板引用，确认仅此一处漏网。
2. **网易检测重构**（根因见第四章“网易”）：`netease.ts` 改为接口通道，不再依赖页面渲染评论区；修正登录误判；返回结构化诊断。`content/index.ts` 记录各平台抛出的具体原因，失败时返回 `扫描失败：<原因>` 而非笼统的“扫描无结果”。
3. **系统设置新增「诊断日志与问题反馈」**：一键导出完整 JSON（环境 + 配置快照 + 全部链接记录 + 三类日志 + 计数），另有 TXT 流水、复制摘要、刷新、清空。补齐此前缺失的操作日志（一键点赞收藏/评论/流水线/批量检测开始/配置导出恢复/批量删除），并修复 `loadClientLogs` 定义了却从未调用的问题。
4. **顺带修复**：`handleDeleteSelected` 调用了**不存在的** `saveRecordsToStorage()`（历史遗留，类型检查报 `TS2304`），表现为批量删除抛异常且只改内存不删库；改为逐条 `deleteRecord()`。修复后 `vue-tsc` 恢复 0 错误。
5. **产物清理**：`dist` 与客户目录累积了 **29 个历史哈希资源**，已移出到 `插件源码\_backup_20261016\`，两者与 `release-dist` 完全一致（27 个文件）；交付包重打包（503,420 字节）并更新 `SHA256SUMS.txt`。
6. **文档精简**：`03_需求与维护文档` 由 13 份合并为本文件，历史文档移入 `插件源码\_backup_20261016\docs\`。

## 2026-10-09　界面改版与截图存档增强

- 侧边栏精简为 **评论管理 / 截图存档 / 系统设置**；核心操作外显为 `★ 一键点赞+收藏`、`💬 一键评论`、`⚡ 全自动流水线`，其余收进“更多操作”。
- 视觉改为政务规范色（深蓝 `#1e3a8a`、浅灰蓝 `#f1f5f9`），统一 1px 实线边框与 3px 直角微弧，去渐变与阴影。
- 截图存档：平台分类 Tab、按链接分组卡片、相册网格大图预览、标题/URL 搜索、选择导出与一键导出 ZIP。
- 期间用户曾要求回退到 09-28 基准包（“现在改的都是问题”）。
- **遗留教训**：本轮把 `importAndStartDetection` 的实现删了却留了模板引用（10-16 才修）；文档记录的 zip 体积/哈希与实际产物不符（实际根目录包一直含历史残留，2.1MB）。

## 2026-09-28　搜狐与百家号检测修复 + 全链路诊断

- **搜狐**：报 0 的根因是翻页接口用错（`/comments/load` 传 `page_no=2` 只会重复返回第 1 页，必须用 `/wap/api/comments/pages`）＋后台标签页 `fixed` 容器 `offsetParent === null` 被误判不可见。改为 API 极速通道 + 登录态接口直读，DOM 仅兜底。
- **百家号**：报 0 的根因是昵称严格全等（实际“大叔的温柔i”vs 配置“大叔的温柔”）。新增容差匹配 `isAuthorMatched`，并加 background 直连官方评论接口通道。
- 新增 `diagnostics` 诊断串（声明数/载入数/配置账号/探测账号/匹配数），界面高亮并随流水导出；操作流水上限 300 → 2000。

## 2026-09-21　界面极简重构与四大一键操作

- 6 个 Tab 收敛为 3 个视窗；去图表改指标卡；新增四大一键操作与实时日志控制台。
- 全自动流水线在单标签页生命周期内连贯完成“检测→点赞→收藏→评论→截图”，耗时缩短 70%+。
- `clickAndConfirm` 轮询 450ms → 150ms；评论发布后校验改为每 300ms 主动探测。

## 2026-09-20　搜狐互动识别与扫描提速

- 修复搜狐点赞/收藏偶发未知：`visible()` 补 `offsetWidth/offsetHeight/getClientRects()` 容错，扩充选择器，综合子节点类名与 `aria-*` 判断。
- 搜狐扫描 100+ 秒 → 2.5 秒内（按声明评论数快速探测）。
- 扫描记录工具栏改双行排版，修复窄屏“清空全部记录”被遮挡；`build-release.js` 增加 `rmSync` 重试。

## 2026-08-28　AIProxy 接入与多平台兼容

- 新增 `AIProxy Claude` / `AIProxy Codex`：选择一次 `.aiproxy_sxd/config.json` 自动读网关与临时 session key；凭据只存 `storage.session`。
- 修复新命令未加入 `CLIENT_COMMANDS` 白名单导致的“不允许的插件命令”。
- 自定义 OpenAI 兼容接口：自动请求 `/models` 取真实模型并规范化 `/chat/completions`；兼容智谱 Anthropic 兼容地址 → `/v1/messages`。
- 推理兼容扩展到 GLM 5.x / Kimi / Moonshot，只取最终 `content`。
- 修复 CSDN 新版评论入口、CSDN 后台窗口宽度（760→1100px）、百家号/CSDN 发布兜底、搜狐与 CSDN 评论误判、连续补齐按钮被缓存状态永久禁用。

## 2026-08-24　控件兼容、连续补齐与截图稳定

- 百家号优先用已渲染输入框；知乎先真实点击现有 Draft.js 编辑器；头条先滚入视口再受信任点击。
- 智能补齐改为**连续补齐**（按“目标数-当前数”逐条，随机间隔 1.5~4 秒），风控/未确认时停止该文章剩余次数。
- 后台任务改用独立小型操作窗口，不再依赖用户当前标签页；截图定位后禁动画、等两帧 + 650ms 再截取完整视口。**不启用桌面采集**。
- 新增“按不足项扫描”（只重检状态，不自动互动）。

## 2026-08-21　搜狐平台适配

- 搜狐 `/a/<文章ID>_<作者ID>` 独立识别，不再与第三方共用旧 `sohu` 兼容值；评论/点赞/收藏/截图选择器落地；第三方记录用独立 `third_party` 类型。

## 2026-08-04　存档中心与逐条评论截图

- 存档从静态 HTML 快照改为**逐条评论截图**（WebP 88 + SHA-256，存 `commentEvidence`）。
- 五平台各自实现完整评论区打开、账号匹配、逐条定位与滚动；统一当前视口截图。
- 去重键含格式版本 `viewport-v2`；完整性用 `missingCount`，禁止把“只找到部分评论”标记为完整。
- 网易：先读原文章元数据再切完整跟贴页截图，翻页必须等列表签名变化（最长 6 秒）。
- 知乎新版弹窗：点“点击查看全部评论”开 `.Modal-content`，节点 `div[data-id]`，启动时先复位滚动到顶部。
- 无 Key 模式首次使用内置 10 条通用模板（仅存储键从未创建时注入）。

## 2026-07-31　V2 最终定版

- 完成 V2 最终验证并定版；正式客户包为纯插件，移除 Native Messaging、客户端 EXE、BAT、注册表与扩展 ID 授权。
- 知乎、头条、百家号评论改为**临时激活文章标签页**、结束后恢复原页面的稳定方案；非聚焦独立窗口方案永久下线。
- 保留头条 `/article/` 与 `/item/` 双格式、第三方链接持久记录、按动作分别回传结果、百家号完整输入校验、扫描记录与评论历史、加密配置备份、脱敏诊断日志。
- 完全下线消耗点、余额、充值、卡密（见第九章）。
