export type Limit = { percentUsed: number; resetsAt?: string }

export type Usage = {
  session: Limit | null
  weekly: Limit | null
  contextTokens?: number
  contextWindow: number
  contextPercent?: number
}

declare module 'claude-code' {
  interface PluginState {
    'my-claude-usage': { usage: Usage | null }
  }
}
