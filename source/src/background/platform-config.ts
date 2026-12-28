/**
 * 平台适配配置层（配置化改造 · 阶段 1）
 *
 * 目标：把「评论发布的平台差异」（选择器 / 输入值字段 / 发布确认方式 / 兜底提交 / 错误文案）
 * 从 background/index.ts 的硬编码里抽出来，变成可远程更新的 JSON 配置。
 *
 * 引擎（platform-engine.ts）内置统一的发布状态机；本文件只提供「数据 + 加载」。
 * 网站改版时只改这里导出的默认配置（或远程 JSON），无需重写状态机。
 *
 * MV3 合规：这里只是数据（TypeScript 常量 / 远程 JSON），不是远程可执行代码。
 */
import type { Platform } from '../shared/types'

/** 受信任输入用到的视口坐标 */
export interface ViewportPoint {
  x: number
  y: number
}

/** 单个控件（评论入口 / 输入框 / 发布按钮）的定位规格 */
export interface ControlSpec {
  /** 候选选择器，按顺序取第一个「已渲染」的命中 */
  selectors: string[]
  /** 多个命中时的挑选策略 */
  pick?: 'renderedFirst' | 'nearestViewportCenter'
  /** 定位时是否先滚入视口（block=center） */
  scrollIntoView?: boolean
  /** 从候选中按文本正则再筛一次（如知乎评论入口只挑带“评论”二字的按钮） */
  textFilter?: string
  /**
   * 从编辑器向上 N 层共同祖先内找按钮。
   * 用于知乎：发布按钮只有点击编辑器后才挂载，不能直接按全局选择器定位。
   */
  editorScoped?: {
    ancestorDepth: number
    textPattern: string
  }
}

/** 未登录 / 滑块验证码的探测规格 */
export interface NoticeSpec {
  selectors: string[]
  /** 命中这些文本判定为「未登录」 */
  loginTexts?: string[]
  /** 命中这些文本判定为「滑块/验证码」 */
  sliderTexts?: string[]
}

/** 页面地址与内容约束 */
export interface PageRule {
  /** 域名正则（字符串形式，引擎里 new RegExp 使用） */
  hostname: string
  /** 路径正则（可选） */
  pathname?: string
  /** 评论最大长度（超出报错） */
  maxLength: number
  /** 平台中文名（用于错误文案） */
  label: string
}

/** 发布确认方式：输入框清空 / 评论列表出现正文 / 任一满足 */
export type ConfirmMode = 'editorCleared' | 'listContains' | 'either'

/** 兜底提交方式 */
export type FallbackMode = 'handlerClick' | 'focusEnter' | 'both' | 'none'

/** 单个平台的评论发布适配配置 */
export interface CommentAdapterConfig {
  schemaVersion: 1
  platform: Platform
  page: PageRule
  targets: {
    /** 评论入口（可无；无则直接找输入框） */
    opener?: ControlSpec
    /** 评论输入框（必填） */
    editor: ControlSpec
    /** 发布按钮 */
    submitButton: ControlSpec
    /** 未登录/滑块探测（可选） */
    notice?: NoticeSpec
  }
  /**
   * 输入值读取字段：
   * - value：textarea / 普通输入框，读 value
   * - length：contenteditable（Draft.js 等），读文本长度
   */
  inputValueField: 'value' | 'length'
  confirm: {
    mode: ConfirmMode
    /** mode 含 listContains 时，在这些节点内找评论正文 */
    listSelectors?: string[]
    timeoutMs: number
  }
  fallback: {
    mode: FallbackMode
  }
  messages: {
    editorNotFound: string
    buttonNotFound: string
    focusFailed: string
    inputIncomplete: string
    notConfirmed: string
    loginRequired?: string
    sliderRequired?: string
  }
}

// ---------------------------------------------------------------------------
// 内置默认配置（随插件发布，断网时兜底）
// ---------------------------------------------------------------------------

const ZHIHU_CONFIG: CommentAdapterConfig = {
  schemaVersion: 1,
  platform: 'zhihu',
  page: {
    hostname: '(^\\.)?zhihu\\.com$',
    pathname: '/(p|answer)/\\d+',
    maxLength: 1000,
    label: '知乎',
  },
  targets: {
    opener: {
      selectors: [
        'button.BottomActions-CommentBtn',
        '[data-za-detail-view-element_name="Comment"]',
        'button[aria-label*="评论"]',
      ],
      pick: 'renderedFirst',
      scrollIntoView: true,
      textFilter: '评论',
    },
    editor: {
      selectors: [
        '.DraftEditor-editorContainer > div[role="textbox"][contenteditable="true"]',
        '.CommentEditorV2-inputWrap [role="textbox"][contenteditable="true"]',
      ],
      pick: 'nearestViewportCenter',
      scrollIntoView: true,
    },
    submitButton: {
      // 知乎发布按钮点击编辑器后才挂载，需从编辑器祖先里找
      selectors: [],
      editorScoped: { ancestorDepth: 12, textPattern: '^(发布|发表|发送)$' },
    },
    notice: {
      selectors: ['.signFlowModal', '.Modal-wrapper', '[role="dialog"]'],
      loginTexts: ['扫码登录', '密码登录', '验证码登录', '登录/注册', '立即登录'],
    },
  },
  inputValueField: 'length',
  confirm: {
    mode: 'listContains',
    listSelectors: ['.CommentContent'],
    timeoutMs: 10000,
  },
  fallback: { mode: 'both' },
  messages: {
    editorNotFound: '找不到当前知乎主评论输入框',
    buttonNotFound: '找不到知乎发布按钮',
    focusFailed: '知乎评论输入框无法获得焦点',
    inputIncomplete: '知乎评论输入框未接收到完整文字',
    notConfirmed: '已点击知乎发布按钮，但页面未确认新评论',
    loginRequired: '知乎当前未登录，请登录后重试',
  },
}

/**
 * 内置默认配置表。目前只有知乎（样板平台），其余平台在「铺开」阶段逐个补齐；
 * 未配置的平台 loadCommentAdapterConfig 返回 null，调用方回退到旧的硬编码通道。
 */
export const BUILTIN_CONFIGS: Partial<Record<Platform, CommentAdapterConfig>> = {
  zhihu: ZHIHU_CONFIG,
}

// ---------------------------------------------------------------------------
// 配置加载器（远程 → 缓存 → 内置默认）
// ---------------------------------------------------------------------------

const CONFIG_STORAGE_KEY = 'dl_platform_adapter_configs_v1'

/**
 * 自托管配置服务地址。留空表示只用内置默认配置。
 * 后续可做成「设置」里可填；填入后插件启动/开跑前会拉取远程 JSON 覆盖内置默认。
 */
const REMOTE_CONFIG_BASE_URL: string = ''

export type ConfigSource = 'remote' | 'cache' | 'builtin'

export interface LoadedConfig {
  config: CommentAdapterConfig
  source: ConfigSource
  /** 远程/缓存配置带的版本号（可选） */
  version?: number
}

function isCommentAdapterConfig(value: unknown): value is CommentAdapterConfig {
  if (!value || typeof value !== 'object') return false
  const config = value as Partial<CommentAdapterConfig>
  return config.schemaVersion === 1
    && typeof config.platform === 'string'
    && Boolean(config.page)
    && Boolean(config.targets?.editor)
}

/** 从远程服务拉取全量配置（返回 map）。失败返回 null。 */
async function fetchRemoteConfigs(): Promise<Partial<Record<Platform, CommentAdapterConfig>> | null> {
  if (!REMOTE_CONFIG_BASE_URL) return null
  try {
    const response = await fetch(`${REMOTE_CONFIG_BASE_URL.replace(/\/$/, '')}/comment-adapters.json`, {
      cache: 'no-store',
    })
    if (!response.ok) return null
    const data: unknown = await response.json()
    if (!data || typeof data !== 'object') return null
    const result: Partial<Record<Platform, CommentAdapterConfig>> = {}
    for (const [platform, raw] of Object.entries(data as Record<string, unknown>)) {
      if (!isCommentAdapterConfig(raw)) continue
      result[platform as Platform] = raw
    }
    return Object.keys(result).length ? result : null
  } catch {
    return null
  }
}

/**
 * 加载某个平台的评论发布配置：
 * 1. 优先远程（若配置了服务地址且拉取成功）；
 * 2. 其次上次缓存（storage.local）；
 * 3. 最后内置默认；
 * 4. 都没有 → null（调用方回退旧通道）。
 */
export async function loadCommentAdapterConfig(platform: Platform): Promise<LoadedConfig | null> {
  const builtin = BUILTIN_CONFIGS[platform]

  // 远程优先
  const remote = await fetchRemoteConfigs()
  if (remote?.[platform]) {
    const config = remote[platform]!
    await chrome.storage.local.set({ [CONFIG_STORAGE_KEY]: remote }).catch(() => {})
    return { config, source: 'remote', version: (config as { version?: number }).version }
  }

  // 缓存兜底
  try {
    const stored = await chrome.storage.local.get(CONFIG_STORAGE_KEY)
    const raw = stored?.[CONFIG_STORAGE_KEY] as Partial<Record<Platform, CommentAdapterConfig>> | undefined
    const cached = raw?.[platform]
    if (isCommentAdapterConfig(cached)) {
      return { config: cached, source: 'cache', version: (cached as { version?: number }).version }
    }
  } catch {
    // ignore，落到内置默认
  }

  // 内置默认
  if (builtin) return { config: builtin, source: 'builtin' }
  return null
}
