import { atom, read, update } from 'claude-code'
import type { Register, SessionContextUsage, SessionRateLimit } from 'claude-code'

import type { Limit, Usage } from '../types'

const usage = atom({ plugin: 'my-claude-usage', key: 'usage' } as const, null)

const BAR_WIDTH = 10

function toUsage(context: SessionContextUsage, rateLimits: SessionRateLimit[]): Usage {
  const pick = (kind: string): Limit | null => {
    const limit = rateLimits.find(l => l.kind === kind)
    return limit ? { percentUsed: limit.percentUsed, resetsAt: limit.resetsAt } : null
  }

  return {
    session: pick('five_hour'),
    weekly: pick('seven_day'),
    contextTokens: context.tokens,
    contextWindow: context.window,
    contextPercent: context.percent,
  }
}

export function bar(percent: number): string {
  const filled = Math.max(0, Math.min(BAR_WIDTH, Math.round((percent / 100) * BAR_WIDTH)))
  return '█'.repeat(filled) + '░'.repeat(BAR_WIDTH - filled)
}

export function tokens(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`
  if (n >= 1000) return `${Math.round(n / 1000)}k`
  return String(n)
}

export function untilReset(resetsAt: string | undefined, now: number): string {
  if (!resetsAt) return ''
  const at = Date.parse(resetsAt)
  if (Number.isNaN(at)) return ''
  const minutes = Math.max(0, Math.round((at - now) / 60_000))
  const days = Math.floor(minutes / 1440)
  const hours = Math.floor((minutes % 1440) / 60)
  const mins = minutes % 60
  if (days > 0) return `${days}d ${hours}h`
  if (hours > 0) return `${hours}h ${mins}m`
  return `${mins}m`
}

function clockTime(resetsAt: string | undefined): string {
  if (!resetsAt) return ''
  const at = new Date(resetsAt)
  if (Number.isNaN(at.getTime())) return ''
  try {
    return at.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  } catch {
    return `${String(at.getHours()).padStart(2, '0')}:${String(at.getMinutes()).padStart(2, '0')}`
  }
}

function colorFor(percent: number): string {
  if (percent >= 90) return 'red'
  if (percent >= 70) return 'yellow'
  return 'green'
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const result = await next(e)
    const now = await $.session.usage()
    await update($, usage, () => toUsage(now.context, now.rateLimits))
    return result
  })

  on('session.measure', async ($, e, next) => {
    await update($, usage, () => toUsage(e.context, e.rateLimits))
    return next(e)
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const u = await read($, usage)
    if (e.props.hasSurvey || e.props.isWorking || u === null) {
      return next(e)
    }

    const { Box, Text } = $.ui.resolve(e)
    const now = await $.clock.now()

    const limit = (label: string, key: string, l: Limit | null, showClock: boolean) => {
      if (!l) {
        return (
          <Box key={key}>
            <Text dimColor>{label} n/a</Text>
          </Box>
        )
      }
      const inTime = untilReset(l.resetsAt, now)
      const at = showClock ? clockTime(l.resetsAt) : ''
      const reset = inTime ? ` · resets in ${inTime}${at ? ` (${at})` : ''}` : ''
      return (
        <Box key={key}>
          <Text>
            <Text bold>{label} </Text>
            <Text color={colorFor(l.percentUsed)}>{bar(l.percentUsed)}</Text>
            <Text> {l.percentUsed}%</Text>
            <Text dimColor>{reset}</Text>
          </Text>
        </Box>
      )
    }

    const ctxPercent = u.contextPercent ?? 0
    const ctxText =
      u.contextTokens === undefined
        ? `– / ${tokens(u.contextWindow)}`
        : `${tokens(u.contextTokens)} / ${tokens(u.contextWindow)} (${ctxPercent}%)`

    return (
      <Box flexDirection="row" flexWrap="wrap" columnGap={3}>
        {limit('Session', 'session', u.session, true)}
        {limit('Weekly', 'weekly', u.weekly, false)}
        <Box key="context">
          <Text>
            <Text bold>Context </Text>
            <Text color={colorFor(ctxPercent)}>{bar(ctxPercent)}</Text>
            <Text> {ctxText}</Text>
          </Text>
        </Box>
      </Box>
    )
  })
}
