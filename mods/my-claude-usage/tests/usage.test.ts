import type { RenderElement } from 'claude-code'
import { describe, expect, mock, test } from 'claude-code/testing'

import { bar, tokens, untilReset } from '../hooks/register'

const NOW = Date.parse('2026-10-05T12:00:00Z')
const BAND = {
  component: 'AbovePrompt',
  props: {
    hasSurvey: false,
    isWorking: false,
    maxRows: 10,
    bodyColumns: 120,
    scroll: { offset: 0, bodyRows: 10 },
    view: {},
  },
} as const

describe('formatting', () => {
  test('bar, tokens and reset countdown', async () => {
    expect(bar(0)).toBe('░░░░░░░░░░')
    expect(bar(50)).toBe('█████░░░░░')
    expect(bar(100)).toBe('██████████')
    expect(tokens(54_321)).toBe('54k')
    expect(tokens(1_000_000)).toBe('1M')
    expect(untilReset('2026-10-05T14:30:00Z', NOW)).toBe('2h 30m')
    expect(untilReset('2026-10-08T15:00:00Z', NOW)).toBe('3d 3h')
    expect(untilReset(undefined, NOW)).toBe('')
  })
})

test('band shows session, weekly and context after a measurement', async ($, on) => {
  mock.clock(on, { now: NOW })
  on('session.measure', ($, e) => ({ changed: e.changed }))
  await $.session.measure({
    context: { tokens: 54_000, window: 200_000, percent: 27 },
    rateLimits: [
      { kind: 'five_hour', percentUsed: 42, resetsAt: '2026-10-05T14:30:00Z' },
      { kind: 'seven_day', percentUsed: 13.5, resetsAt: '2026-10-08T15:00:00Z' },
    ],
    changed: ['context', 'rateLimits'],
  })

  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({ plugin: 'my-claude-usage', surface, ...BAND })
    expect((await ui.find({ key: 'session' }))?.text).toContain('42%')
    expect((await ui.find({ key: 'session' }))?.text).toContain('resets in 2h 30m')
    expect((await ui.find({ key: 'weekly' }))?.text).toContain('13.5%')
    expect((await ui.find({ key: 'weekly' }))?.text).toContain('resets in 3d 3h')
    expect((await ui.find({ key: 'context' }))?.text).toContain('54k / 200k (27%)')
    await ui.unmount()
  }
})

test('band stays out of the way while Claude is working', async ($, on) => {
  mock.clock(on, { now: NOW })
  on('ui.render', { component: 'AbovePrompt' }, ($, e) => {
    const { Text } = $.ui.resolve(e)
    return h(Text, { key: 'engine' }, 'engine band') as RenderElement
  })
  on('session.measure', ($, e) => ({ changed: e.changed }))
  await $.session.measure({
    context: { tokens: 1000, window: 200_000, percent: 1 },
    rateLimits: [],
    changed: ['context'],
  })
  const ui = await $.ui.mount({
    plugin: 'my-claude-usage',
    surface: 'terminal',
    component: 'AbovePrompt',
    props: { ...BAND.props, isWorking: true },
  })
  expect(await ui.find({ key: 'context' })).toBeUndefined()
  await ui.unmount()
})
