/**
 * 受信任输入通用原语（CDP chrome.debugger）。
 *
 * 从 background/index.ts 抽出的平台无关工具，供「旧硬编码通道」与「配置化引擎」
 * 共同使用，避免两套实现分叉。
 */
export type Debuggee = chrome.debugger.Debuggee

export function validViewportPoint(point: { x: number; y: number } | undefined): boolean {
  return Boolean(point)
    && Number.isFinite(point!.x) && Number.isFinite(point!.y)
    && point!.x >= 0 && point!.y >= 0 && point!.x <= 10000 && point!.y <= 10000
}

export async function sendDebuggerCommand<T = unknown>(
  target: Debuggee,
  method: string,
  params: Record<string, unknown>,
): Promise<T> {
  return await chrome.debugger.sendCommand(target, method, params) as T
}

/**
 * 独立操作窗口不抢用户焦点时，部分受控编辑器会忽略滚动、focus 或真实输入。
 * CDP 焦点模拟只影响当前操作页，不会把窗口切到用户面前。
 */
export async function enableTrustedPageInteraction(target: Debuggee): Promise<void> {
  await sendDebuggerCommand(target, 'Emulation.setFocusEmulationEnabled', { enabled: true }).catch(() => {})
  await sendDebuggerCommand(target, 'Page.setWebLifecycleState', { state: 'active' }).catch(() => {})
}

export async function dispatchTrustedClick(
  target: Debuggee,
  point: { x: number; y: number },
): Promise<void> {
  await sendDebuggerCommand(target, 'Input.dispatchMouseEvent', { type: 'mouseMoved', x: point.x, y: point.y })
  await sendDebuggerCommand(target, 'Input.dispatchMouseEvent', {
    type: 'mousePressed', x: point.x, y: point.y, button: 'left', buttons: 1, clickCount: 1,
  })
  await new Promise(resolve => setTimeout(resolve, 90))
  await sendDebuggerCommand(target, 'Input.dispatchMouseEvent', {
    type: 'mouseReleased', x: point.x, y: point.y, button: 'left', buttons: 0, clickCount: 1,
  })
}

/** 逐字受信任键盘输入（insertText 失效时的兜底，中文不丢字）。 */
export async function typeTrustedCommentByKey(target: Debuggee, comment: string): Promise<void> {
  for (const character of Array.from(comment)) {
    await sendDebuggerCommand(target, 'Input.dispatchKeyEvent', {
      type: 'keyDown', key: character, text: character, unmodifiedText: character,
    })
    await sendDebuggerCommand(target, 'Input.dispatchKeyEvent', {
      type: 'keyUp', key: character,
    })
    await new Promise(resolve => setTimeout(resolve, 24 + Math.floor(Math.random() * 28)))
  }
}

/**
 * 整段 insertText 虽会显示中文，但部分受控框架不会更新内部状态；
 * 一个带完整 code/keyCode 的标准键盘输入会触发状态同步，随后立即退格，保证内容不被修改。
 */
export async function nudgeControlledInput(target: Debuggee): Promise<void> {
  await sendDebuggerCommand(target, 'Input.dispatchKeyEvent', {
    type: 'keyDown', key: 'a', code: 'KeyA', text: 'a', unmodifiedText: 'a',
    windowsVirtualKeyCode: 65, nativeVirtualKeyCode: 65,
  })
  await sendDebuggerCommand(target, 'Input.dispatchKeyEvent', {
    type: 'keyUp', key: 'a', code: 'KeyA', windowsVirtualKeyCode: 65, nativeVirtualKeyCode: 65,
  })
  await new Promise(resolve => setTimeout(resolve, 120))
  await sendDebuggerCommand(target, 'Input.dispatchKeyEvent', {
    type: 'keyDown', key: 'Backspace', code: 'Backspace', windowsVirtualKeyCode: 8, nativeVirtualKeyCode: 8,
  })
  await sendDebuggerCommand(target, 'Input.dispatchKeyEvent', {
    type: 'keyUp', key: 'Backspace', code: 'Backspace', windowsVirtualKeyCode: 8, nativeVirtualKeyCode: 8,
  })
}

export function normalizeTrustedInputValue(value: string): string {
  return value
    .replace(/[\u200B-\u200D\u2060\uFEFF]/g, '')
    .replace(/\r\n/g, '\n')
    .trim()
}

export function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms))
}
