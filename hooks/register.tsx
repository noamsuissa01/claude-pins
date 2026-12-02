import { atom, read, update } from 'claude-code'
import type { Register } from 'claude-code'

import type { Pin } from '../types'

const PANE = 'pins'
const TITLE = 'Pins'
// Bump the tag when a Pin's fields change: it declines what an older version stored.
const pins = atom({ plugin: 'pins', key: 'list' } as const, [], {
  shape: 'pins-1',
})

/** The first line of a reply with its markdown marks taken off, for a pane row. */
export function snippet(markdown: string): string {
  const line =
    markdown
      .split('\n')
      .map(one => one.trim())
      .find(one => one.length > 0 && !one.startsWith('```')) ?? ''
  const plain = line
    .replace(/^(#{1,6}\s+|[-*+]\s+|>\s*|\d+[.)]\s+)/, '')
    .replace(/[*_`~]/g, '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .trim()

  return (plain || '(reply)').slice(0, 200)
}

function cut(text: string, width: number): string {
  return text.length <= width ? text : `${text.slice(0, Math.max(1, width - 1))}…`
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: 'pins',
      description: 'Show pinned Claude replies in a side panel',
    })

    return next(e)
  })

  on('command.run', { command: 'pins' }, async $ => {
    await $.ui.open({ id: PANE, title: TITLE })
    const list = await read($, pins)

    return {
      text:
        list.length === 0
          ? 'Pins panel opened. Click 📌 next to a reply to pin it.'
          : `Pins panel opened (${list.length} pinned).`,
    }
  })

  // Each reply block gets a 📌 at its right edge; a press pins or unpins it.
  on('ui.render', { component: 'AssistantMessage' }, async ($, e, next) => {
    const row = await next(e)
    const list = await read($, pins)
    const isPinned = list.some(pin => pin.id === e.requestId)
    const { Box, Button } = $.ui.resolve(e)
    const id = e.requestId
    const text = snippet(e.props.text)

    const toggle = async () => {
      const pinnedAt = await $.clock.now()
      const after = await update(
        $,
        pins,
        current =>
          current.some(pin => pin.id === id)
            ? current.filter(pin => pin.id !== id)
            : [...current, { id, text, pinnedAt }],
        { lasts: 'transcript' },
      )
      if (after.some(pin => pin.id === id)) {
        await $.ui.open({ id: PANE, title: TITLE })
      }
    }

    return (
      <Box flexDirection="row">
        <Box flexDirection="column" flexGrow={1} flexShrink={1}>
          {row}
        </Box>
        <Box flexShrink={0} marginLeft={1}>
          <Button
            key={`pin:${id}`}
            plain
            dimColor={!isPinned}
            label={isPinned ? '📌' : '📍'}
            onPress={toggle}
          />
        </Box>
      </Box>
    )
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Button, Text } = $.ui.resolve(e)
    const list = await read($, pins)
    const width = Math.max(10, (e.props.bodyColumns ?? 40) - 8)

    const jump = async (id: string) => {
      const why = await $.ui
        .scroll({ to: { requestId: id }, block: 'start' })
        .then(
          moved => moved.deny,
          (error: unknown) => String(error),
        )
      if (why !== undefined) {
        $.ui.toast(`Can't scroll to that reply here (${why})`)
      }
    }
    const unpin = (id: string) =>
      update($, pins, current => current.filter(pin => pin.id !== id), {
        lasts: 'transcript',
      })

    if (list.length === 0) {
      return (
        <Box flexDirection="column">
          <Text dimColor>No pins yet.</Text>
          <Text dimColor>Click 📍 beside a reply to pin it.</Text>
        </Box>
      )
    }

    return (
      <Box flexDirection="column">
        {list.map((pin, index) => (
          <Box key={`row:${pin.id}`} flexDirection="row">
            <Box flexGrow={1} flexShrink={1}>
              <Button key={`go:${pin.id}`} plain onPress={() => jump(pin.id)}>
                {`${index + 1}. ${cut(pin.text, width)}`}
              </Button>
            </Box>
            <Box flexShrink={0} marginLeft={1}>
              <Button
                key={`unpin:${pin.id}`}
                plain
                dimColor
                label="✕"
                onPress={() => unpin(pin.id)}
              />
            </Box>
          </Box>
        ))}
      </Box>
    )
  })
}
