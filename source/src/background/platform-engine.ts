/**
 * 平台适配执行引擎（DOM 通道）。
 *
 * 内置统一的「评论发布状态机」，平台差异全部来自 CommentAdapterConfig：
 * 选择器 / 输入值字段 / 发布确认方式 / 兜底提交 / 错误文案。
 * 网站改版时只改配置，不改这里的流程。
 */
import type { CommentAdapterConfig, ControlSpec, NoticeSpec } from './platform-config'
import {
  dispatchTrustedClick,
  enableTrustedPageInteraction,
  normalizeTrustedInputValue,
  nudgeControlledInput,
  sendDebuggerCommand,
  sleep,
  typeTrustedCommentByKey,
  validViewportPoint,
  type Debuggee,
} from './trusted-input'

export interface PublishResult {
  success: boolean
  error?: string
}

interface ControlSnapshot {
  found: boolean
  point?: { x: number; y: number }
  /** textarea/input 的 value，或 contenteditable 的 textContent */
  value: string
  /** contenteditable 文本长度 */
  valueLength: number
  disabled: boolean
  viewportWidth: number
  viewportHeight: number
}

function pointInViewport(
  point: { x: number; y: number } | undefined,
  snapshot: ControlSnapshot,
): point is { x: number; y: number } {
  return Boolean(point && validViewportPoint(point)
    && point.x <= snapshot.viewportWidth && point.y <= snapshot.viewportHeight)
}

/** 生成页面内「渲染判定」公共片段，避免每个表达式重复。 */
const RENDERED_HELPER = `
  const rendered = (element) => {
    if (!(element instanceof HTMLElement)) return false;
    const rect = element.getBoundingClientRect();
    const style = getComputedStyle(element);
    return rect.width > 0 && rect.height > 0
      && style.display !== 'none' && style.visibility !== 'hidden' && style.opacity !== '0';
  };
  const inViewport = (element) => {
    const rect = element.getBoundingClientRect();
    return rect.right > 0 && rect.bottom > 0
      && rect.left < window.innerWidth && rect.top < window.innerHeight;
  };`

/**
 * 通用控件定位：按 spec 找元素，返回坐标/值/禁用态/视口尺寸。
 * 覆盖评论入口、输入框、以及直接选择器定位的发布按钮。
 */
async function readControl(
  target: Debuggee,
  spec: ControlSpec,
  valueField: 'value' | 'length',
): Promise<ControlSnapshot> {
  const selectorsJson = JSON.stringify(spec.selectors || [])
  const textFilter = spec.textFilter ? JSON.stringify(spec.textFilter) : 'null'
  const pick = spec.pick === 'nearestViewportCenter' ? '"nearestViewportCenter"' : '"renderedFirst"'
  const scroll = spec.scrollIntoView ? 'true' : 'false'

  const expression = `(() => {
    ${RENDERED_HELPER}
    const selectors = ${selectorsJson};
    const textFilter = ${textFilter};
    let candidates = [];
    for (const selector of selectors) {
      candidates = Array.from(document.querySelectorAll(selector)).filter(rendered);
      if (candidates.length) break;
    }
    if (textFilter) {
      candidates = candidates.filter((element) =>
        new RegExp(textFilter).test((element.textContent || element.getAttribute('aria-label') || '').trim()));
    }
    if (!candidates.length) {
      return { found: false, value: '', valueLength: 0, disabled: false,
        viewportWidth: window.innerWidth, viewportHeight: window.innerHeight };
    }
    let element;
    if (${pick} === 'nearestViewportCenter') {
      const visible = candidates.filter(inViewport);
      element = (visible.length ? visible : candidates).sort((left, right) => {
        const lr = left.getBoundingClientRect();
        const rr = right.getBoundingClientRect();
        return Math.abs(lr.top + lr.height / 2 - window.innerHeight / 2)
          - Math.abs(rr.top + rr.height / 2 - window.innerHeight / 2);
      })[0];
    } else {
      element = candidates[0];
    }
    if (${scroll} && !inViewport(element)) {
      element.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
    }
    const rect = element.getBoundingClientRect();
    const rawValue = typeof element.value === 'string' ? element.value : (element.textContent || '');
    return {
      found: true,
      point: { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 },
      value: rawValue,
      valueLength: (element.textContent || '').length,
      disabled: Boolean(element.disabled || element.getAttribute('aria-disabled') === 'true'),
      viewportWidth: window.innerWidth,
      viewportHeight: window.innerHeight,
    };
  })()`

  const response = await sendDebuggerCommand<{
    result?: { value?: ControlSnapshot }
    exceptionDetails?: { text?: string }
  }>(target, 'Runtime.evaluate', { expression, returnByValue: true })
  if (response.exceptionDetails) {
    throw new Error(`定位控件失败：${response.exceptionDetails.text || '页面脚本异常'}`)
  }
  return response.result?.value || {
    found: false, value: '', valueLength: 0, disabled: false, viewportWidth: 0, viewportHeight: 0,
  }
}

/**
 * 定位发布按钮。支持两种：
 * 1. 直接选择器（spec.selectors）；
 * 2. editorScoped：从编辑器向上 N 层共同祖先内找文本匹配按钮（知乎）。
 */
async function readSubmitButton(target: Debuggee, config: CommentAdapterConfig): Promise<ControlSnapshot> {
  const spec = config.targets.submitButton
  if (!spec.editorScoped) {
    return readControl(target, spec, config.inputValueField)
  }

  const editorSelectorsJson = JSON.stringify(config.targets.editor.selectors || [])
  const depth = spec.editorScoped.ancestorDepth
  const pattern = JSON.stringify(spec.editorScoped.textPattern)

  const expression = `(() => {
    ${RENDERED_HELPER}
    const selectors = ${editorSelectorsJson};
    const editors = [];
    for (const selector of selectors) {
      editors.push(...Array.from(document.querySelectorAll(selector)).filter(rendered));
      if (editors.length) break;
    }
    for (const editor of editors) {
      let scope = editor.parentElement;
      for (let d = 0; scope && d < ${depth}; d++, scope = scope.parentElement) {
        const button = Array.from(scope.querySelectorAll('button'))
          .find((item) => rendered(item) && new RegExp(${pattern}).test((item.textContent || '').replace(/\\s+/g, '').trim()));
        if (button) {
          const rect = button.getBoundingClientRect();
          return {
            found: true,
            point: { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 },
            value: (typeof button.value === 'string' ? button.value : ''),
            valueLength: 0,
            disabled: Boolean(button.disabled || button.getAttribute('aria-disabled') === 'true'),
            viewportWidth: window.innerWidth,
            viewportHeight: window.innerHeight,
          };
        }
      }
    }
    return { found: false, value: '', valueLength: 0, disabled: true,
      viewportWidth: window.innerWidth, viewportHeight: window.innerHeight };
  })()`

  const response = await sendDebuggerCommand<{
    result?: { value?: ControlSnapshot }
    exceptionDetails?: { text?: string }
  }>(target, 'Runtime.evaluate', { expression, returnByValue: true })
  if (response.exceptionDetails) {
    throw new Error(`定位发布按钮失败：${response.exceptionDetails.text || '页面脚本异常'}`)
  }
  return response.result?.value || {
    found: false, value: '', valueLength: 0, disabled: true, viewportWidth: 0, viewportHeight: 0,
  }
}

interface NoticeState {
  login: boolean
  slider: boolean
}

/** 探测未登录 / 滑块验证码。 */
async function detectNotice(target: Debuggee, spec: NoticeSpec): Promise<NoticeState> {
  const selectorsJson = JSON.stringify(spec.selectors || [])
  const loginTexts = JSON.stringify(spec.loginTexts || [])
  const sliderTexts = JSON.stringify(spec.sliderTexts || [])

  const expression = `(() => {
    ${RENDERED_HELPER}
    const selectors = ${selectorsJson};
    const loginTexts = ${loginTexts};
    const sliderTexts = ${sliderTexts};
    const nodes = [];
    for (const selector of selectors) {
      nodes.push(...Array.from(document.querySelectorAll(selector)).filter(rendered));
    }
    const texts = nodes.map((n) => n.textContent || '').join(' ');
    const login = loginTexts.some((t) => texts.includes(t));
    const slider = sliderTexts.some((t) => texts.includes(t));
    return { login, slider };
  })()`

  const response = await sendDebuggerCommand<{
    result?: { value?: NoticeState }
    exceptionDetails?: { text?: string }
  }>(target, 'Runtime.evaluate', { expression, returnByValue: true })
  if (response.exceptionDetails) return { login: false, slider: false }
  return response.result?.value || { login: false, slider: false }
}

/** 聚焦编辑器（contenteditable 会把光标放到末尾）。 */
async function focusEditor(target: Debuggee, spec: ControlSpec): Promise<boolean> {
  const selectorsJson = JSON.stringify(spec.selectors || [])
  const expression = `(() => {
    ${RENDERED_HELPER}
    const selectors = ${selectorsJson};
    let element = null;
    for (const selector of selectors) {
      element = Array.from(document.querySelectorAll(selector)).find(rendered);
      if (element) break;
    }
    if (!element) return false;
    element.focus();
    if (element.isContentEditable) {
      const selection = window.getSelection();
      const range = document.createRange();
      range.selectNodeContents(element);
      range.collapse(false);
      selection.removeAllRanges();
      selection.addRange(range);
    }
    return document.activeElement === element || Boolean(element.isContentEditable);
  })()`
  const response = await sendDebuggerCommand<{
    result?: { value?: boolean }
    exceptionDetails?: { text?: string }
  }>(target, 'Runtime.evaluate', { expression, returnByValue: true })
  if (response.exceptionDetails) return false
  return response.result?.value === true
}

/** 输入是否与目标评论一致。 */
function inputMatches(snapshot: ControlSnapshot, comment: string, field: 'value' | 'length'): boolean {
  if (field === 'length') return snapshot.valueLength === comment.length
  return normalizeTrustedInputValue(snapshot.value) === normalizeTrustedInputValue(comment)
}

/** 发布后是否已确认：输入框清空 或 评论列表出现正文（依配置）。 */
async function isPublished(target: Debuggee, config: CommentAdapterConfig, comment: string): Promise<boolean> {
  const mode = config.confirm.mode
  if (mode === 'editorCleared' || mode === 'either') {
    const editor = await readControl(target, config.targets.editor, config.inputValueField)
    const cleared = config.inputValueField === 'value'
      ? normalizeTrustedInputValue(editor.value).length === 0
      : editor.valueLength === 0
    if (cleared) return true
  }
  if (mode === 'listContains' || mode === 'either') {
    const listSelectorsJson = JSON.stringify(config.confirm.listSelectors || [])
    const expected = JSON.stringify(comment.trim())
    const expression = `(() => Array.from(document.querySelectorAll(${listSelectorsJson}))
      .some((element) => (element.textContent || '').replace(/\\s+/g, ' ').trim() === ${expected}))()`
    const response = await sendDebuggerCommand<{
      result?: { value?: boolean }
      exceptionDetails?: { text?: string }
    }>(target, 'Runtime.evaluate', { expression, returnByValue: true })
    if (!response.exceptionDetails && response.result?.value === true) return true
  }
  return false
}

/** 清空输入（重试前）。 */
async function clearInput(target: Debuggee): Promise<void> {
  await sendDebuggerCommand(target, 'Input.dispatchKeyEvent', {
    type: 'keyDown', key: 'Backspace', code: 'Backspace', windowsVirtualKeyCode: 8, nativeVirtualKeyCode: 8,
  })
  await sendDebuggerCommand(target, 'Input.dispatchKeyEvent', {
    type: 'keyUp', key: 'Backspace', code: 'Backspace', windowsVirtualKeyCode: 8, nativeVirtualKeyCode: 8,
  })
}

/** 兜底提交：handlerClick（调用按钮自身处理器）/ focusEnter（聚焦后按回车）。 */
async function fallbackSubmit(target: Debuggee, config: CommentAdapterConfig): Promise<boolean> {
  const mode = config.fallback.mode
  if (mode === 'none') return false

  // 统一用「调用按钮自身处理器」的方式（等价旧 operateXxxSubmitButton('click')）
  const expression = `(() => {
    ${RENDERED_HELPER}
    const selectors = ${JSON.stringify(config.targets.submitButton.selectors || [])};
    const buttons = [];
    for (const selector of selectors) {
      buttons.push(...Array.from(document.querySelectorAll(selector)).filter(rendered));
      if (buttons.length) break;
    }
    const button = buttons.find((b) => b instanceof HTMLButtonElement || b.tagName === 'BUTTON')
      || buttons.find((b) => b instanceof HTMLInputElement);
    if (!button) return false;
    if (${mode === 'focusEnter' ? 'true' : 'false'}) {
      button.focus();
      return true;
    }
    button.click();
    return true;
  })()`

  const response = await sendDebuggerCommand<{
    result?: { value?: boolean }
    exceptionDetails?: { text?: string }
  }>(target, 'Runtime.evaluate', { expression, returnByValue: true })
  if (response.exceptionDetails) return false
  const clicked = response.result?.value === true

  // focusEnter 模式：聚焦后发送回车
  if (mode === 'focusEnter' || (mode === 'both' && clicked)) {
    await sendDebuggerCommand(target, 'Input.dispatchKeyEvent', {
      type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13,
    })
    await sendDebuggerCommand(target, 'Input.dispatchKeyEvent', {
      type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13,
    })
  }
  return clicked
}

/**
 * 配置驱动的评论发布主状态机。
 * 覆盖知乎/头条/百家号/CSDN 的共性流程，差异全部来自 config。
 */
export async function postCommentViaConfig(
  tabId: number,
  text: string,
  config: CommentAdapterConfig,
): Promise<PublishResult> {
  const comment = String(text || '').trim()
  if (!comment || comment.length > config.page.maxLength) {
    return { success: false, error: `评论内容为空或超过 ${config.page.maxLength} 字` }
  }

  const tab = await chrome.tabs.get(tabId)
  let pageUrl: URL
  try {
    pageUrl = new URL(tab.url || '')
  } catch {
    return { success: false, error: `无法确认${config.page.label}页面地址` }
  }
  const hostOk = new RegExp(config.page.hostname, 'i').test(pageUrl.hostname)
  const pathOk = !config.page.pathname || new RegExp(config.page.pathname).test(pageUrl.pathname)
  if (!hostOk || !pathOk) {
    return { success: false, error: `受信任输入只允许用于${config.page.label}文章页面` }
  }

  const target: Debuggee = { tabId }
  try {
    await chrome.debugger.attach(target, '1.3')
    await enableTrustedPageInteraction(target)

    // 1. 定位编辑器
    let editor = await readControl(target, config.targets.editor, config.inputValueField)
    for (let attempt = 0; attempt < 20 && !pointInViewport(editor.point, editor); attempt++) {
      await sleep(250)
      editor = await readControl(target, config.targets.editor, config.inputValueField)
    }
    if (!pointInViewport(editor.point, editor) && config.targets.opener) {
      let opener = await readControl(target, config.targets.opener, 'value')
      for (let attempt = 0; attempt < 32 && !pointInViewport(opener.point, opener); attempt++) {
        await sleep(250)
        opener = await readControl(target, config.targets.opener, 'value')
      }
      if (!pointInViewport(opener.point, opener)) {
        return { success: false, error: `${config.page.label}页面未找到评论输入框或评论入口` }
      }
      await dispatchTrustedClick(target, opener.point)
      for (let attempt = 0; attempt < 24; attempt++) {
        await sleep(300)
        editor = await readControl(target, config.targets.editor, config.inputValueField)
        if (pointInViewport(editor.point, editor)) break
      }
    }
    if (!pointInViewport(editor.point, editor)) {
      if (config.targets.notice) {
        const notice = await detectNotice(target, config.targets.notice)
        if (notice.login && config.messages.loginRequired) return { success: false, error: config.messages.loginRequired }
      }
      return { success: false, error: config.messages.editorNotFound }
    }

    // 2. 点击编辑器 + 聚焦
    await dispatchTrustedClick(target, editor.point)
    await sleep(150)
    if (!await focusEditor(target, config.targets.editor)) {
      return { success: false, error: config.messages.focusFailed }
    }

    // 3. 输入文字
    await sendDebuggerCommand(target, 'Input.insertText', { text: comment })
    await sleep(500)
    let after = await readControl(target, config.targets.editor, config.inputValueField)
    if (!inputMatches(after, comment, config.inputValueField)) {
      await focusEditor(target, config.targets.editor)
      await clearInput(target)
      await typeTrustedCommentByKey(target, comment)
      await sleep(650)
      after = await readControl(target, config.targets.editor, config.inputValueField)
    }
    if (!inputMatches(after, comment, config.inputValueField)) {
      return { success: false, error: config.messages.inputIncomplete }
    }

    // 4. 定位发布按钮，必要时 nudge
    let submit = await readSubmitButton(target, config)
    if (submit.disabled) {
      await nudgeControlledInput(target)
      await sleep(350)
      submit = await readSubmitButton(target, config)
    }
    if (submit.disabled) {
      return { success: false, error: `${config.page.label}已显示评论文字，但发布按钮仍未启用` }
    }
    if (!pointInViewport(submit.point, submit)) {
      return { success: false, error: config.messages.buttonNotFound }
    }

    // 5. 提交前滑块预检
    if (config.targets.notice) {
      const notice = await detectNotice(target, config.targets.notice)
      if (notice.slider && config.messages.sliderRequired) {
        return { success: false, error: config.messages.sliderRequired }
      }
    }

    // 6. 点发布
    await dispatchTrustedClick(target, submit.point)

    // 7. 等待确认
    const pollCount = Math.max(1, Math.ceil(config.confirm.timeoutMs / 250))
    for (let attempt = 0; attempt < pollCount; attempt++) {
      await sleep(250)
      if (await isPublished(target, config, comment)) return { success: true }
      if (config.targets.notice) {
        const notice = await detectNotice(target, config.targets.notice)
        if (notice.slider && config.messages.sliderRequired) {
          return { success: false, error: config.messages.sliderRequired }
        }
      }
    }

    // 8. 兜底提交
    if (await fallbackSubmit(target, config)) {
      for (let attempt = 0; attempt < pollCount; attempt++) {
        await sleep(250)
        if (await isPublished(target, config, comment)) return { success: true }
      }
    }

    // 9. 最终探测 + 明确错误
    if (config.targets.notice) {
      const notice = await detectNotice(target, config.targets.notice)
      if (notice.slider && config.messages.sliderRequired) return { success: false, error: config.messages.sliderRequired }
      if (notice.login && config.messages.loginRequired) return { success: false, error: config.messages.loginRequired }
    }
    return { success: false, error: config.messages.notConfirmed }
  } catch (error) {
    return { success: false, error: `${config.page.label}受信任输入失败：${String((error as Error)?.message || error)}` }
  } finally {
    await chrome.debugger.detach(target).catch(() => {})
  }
}
