import { atom, read, update } from 'claude-code'
import type { Color, Register } from 'claude-code'

import type { Pin } from '../types'

const PANE = 'pins'
const TITLE = 'Pins'
// Bump the tag when a Pin's fields change: it declines what an older version stored.
const pins = atom({ plugin: 'pins', key: 'list' } as const, [], {
  shape: 'pins-1',
})
// The card shown open, where the chat can't be scrolled to its reply.
const open = atom({ plugin: 'pins', key: 'open' } as const, '')
// A pin keeps this much of its reply's markdown, to show when the card opens.
const FULL_MAX = 20_000

// Each card takes the next color, and its reply's badge takes the same one.
const PALETTE: readonly Color[] = [
  'claude',
  'suggestion',
  'success',
  'warning',
  'merged',
  'ide',
  'autoAccept',
  'planMode',
]
const colorOf = (index: number): Color => PALETTE[index % PALETTE.length] ?? 'claude'
const scopeOf = (id: string) => `pin:${id}`.slice(0, 64)

/** A reply's text with its markdown marks taken off, lines joined, for a card. */
export function snippet(markdown: string): string {
  let inFence = false
  const lines: string[] = []
  for (const raw of markdown.split('\n')) {
    const line = raw.trim()
    if (line.startsWith('```')) {
      inFence = !inFence
      continue
    }
    if (inFence || line.length === 0 || /^[-|:\s]+$/.test(line)) continue
    lines.push(
      line
        .replace(/^(#{1,6}\s+|[-*+]\s+|>\s*|\d+[.)]\s+|\|)/, '')
        .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
        .replace(/[*_`~|]/g, '')
        .trim(),
    )
    if (lines.join(' ').length > 300) break
  }

  return (lines.join(' ').replace(/\s+/g, ' ').trim() || '(reply)').slice(0, 300)
}

function cut(text: string, room: number): string {
  return text.length <= room ? text : `${text.slice(0, Math.max(1, room - 1)).trimEnd()}…`
}

function age(ms: number): string {
  const minutes = Math.floor(ms / 60_000)
  if (minutes < 1) return 'just now'
  if (minutes < 60) return `${minutes}m ago`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours}h ago`

  return `${Math.floor(hours / 24)}d ago`
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: 'pins',
      description: 'Show pinned Claude replies on a pinboard beside the chat',
    })
    // Open the pinboard at launch. Unasked, the engine seats it only where the
    // terminal is wide enough to dock it beside the chat, and waits otherwise.
    void $.ui.open({ id: PANE, title: TITLE })

    return next(e)
  })

  on('command.run', { command: 'pins' }, async $ => {
    await $.ui.open({ id: PANE, title: TITLE })
    const list = await read($, pins)

    return {
      text:
        list.length === 0
          ? 'Pinboard opened. Click 📍 beside a reply to pin it.'
          : `Pinboard opened (${list.length} pinned).`,
    }
  })

  // Each reply block gets a 📍 at its top right; pinned, a colored 📌 and its number.
  on('ui.render', { component: 'AssistantMessage' }, async ($, e, next) => {
    const row = await next(e)
    const list = await read($, pins)
    const index = list.findIndex(pin => pin.id === e.requestId)
    const { Box, Button, Text } = $.ui.resolve(e)
    const id = e.requestId
    const text = snippet(e.props.text)
    const full = e.props.text.slice(0, FULL_MAX)

    const toggle = async () => {
      const pinnedAt = await $.clock.now()
      const after = await update(
        $,
        pins,
        current =>
          current.some(pin => pin.id === id)
            ? current.filter(pin => pin.id !== id)
            : [...current, { id, text, pinnedAt, full }],
        { lasts: 'transcript' },
      )
      if (after.some(pin => pin.id === id)) {
        await $.ui.open({ id: PANE, title: TITLE })
      }
    }

    // The badge floats over the blank row above the reply, outside the flow, so the
    // reply keeps its full width: a table drawn to that width must not wrap.
    return (
      <Box flexDirection="column">
        {row}
        <Box position="absolute" top={0} right={0}>
          {index < 0 ? (
            <Button key={`pin:${id}`} plain dimColor label="📍" onPress={toggle} />
          ) : (
            <Button key={`pin:${id}`} label={`Unpin ${index + 1}`} plain onPress={toggle}>
              <Text
                color={colorOf(index)}
                bold
                hover={{ scope: scopeOf(id), inverse: true }}
              >
                {`📌${index + 1}`}
              </Text>
            </Button>
          )}
        </Box>
      </Box>
    )
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Button, Markdown, Text } = $.ui.resolve(e)
    const list = await read($, pins)
    const now = await $.clock.now()
    const columns = Math.max(16, e.props.bodyColumns ?? 40)
    // Inside a card: two border cells and one cell of padding each side.
    const inner = Math.max(10, columns - 4)

    const shown = await read($, open)
    // A desktop draws a Button natively, on one line, so there the preview is
    // plain wrapping text and the card gets a small Show / Hide button instead.
    const isTerminal = e.surface === 'terminal'

    // Scroll the chat to the reply. Where the chat can't be scrolled (the desktop
    // app, a reply no longer drawn), open the card to show the reply instead.
    const jump = async (id: string) => {
      if (shown === id) {
        await update($, open, () => '')
        return
      }
      const why = await $.ui
        .scroll({ to: { requestId: id }, block: 'start' })
        .then(
          moved => moved.deny,
          (error: unknown) => String(error),
        )
      if (why !== undefined) {
        await update($, open, () => id)
      }
    }
    const unpin = async (id: string) => {
      await update($, pins, current => current.filter(pin => pin.id !== id), {
        lasts: 'transcript',
      })
      if (shown === id) await update($, open, () => '')
    }

    const header = (
      <Box flexDirection="row" gap={1} marginBottom={1}>
        {/* mono: off the terminal, the drawing must sit on a fixed-width grid. */}
        <Box flexDirection="column" flexShrink={0} mono>
          <Text color="claude">╭─╮</Text>
          <Text>
            <Text color="claude">│</Text>
            <Text color="error">●</Text>
            <Text color="claude">│</Text>
          </Text>
          <Text color="claude">╰┬╯</Text>
          <Text dimColor> ╵</Text>
        </Box>
        <Box flexDirection="column" flexShrink={1}>
          <Text bold color="claude">
            P I N B O A R D
          </Text>
          <Text dimColor>
            {list.length === 0
              ? 'nothing pinned yet'
              : `${list.length} pinned · ${isTerminal ? 'click a card to see it' : 'Show opens the reply'}`}
          </Text>
        </Box>
      </Box>
    )

    if (list.length === 0) {
      return (
        <Box flexDirection="column">
          {header}
          <Box
            flexDirection="column"
            borderStyle="round"
            borderDimColor
            paddingX={1}
            alignItems="center"
          >
            <Text dimColor>·   ·   ·   ·</Text>
            <Text dimColor>No pins yet.</Text>
            <Text dimColor>·   ·   ·   ·</Text>
          </Box>
          <Text dimColor>Click 📍 beside a reply to pin it.</Text>
        </Box>
      )
    }

    return (
      <Box flexDirection="column" gap={isTerminal ? 0 : 1}>
        {header}
        {list.map((pin, index) => {
          const color = colorOf(index)
          const scope = scopeOf(pin.id)

          return (
            <Box
              key={`card:${pin.id}`}
              flexDirection="column"
              borderStyle="round"
              borderColor={color}
              borderDimColor
              paddingX={1}
              hover={{ scope, borderDimColor: false, borderStyle: 'bold' }}
            >
              <Box flexDirection="row" gap={1}>
                <Text backgroundColor={color} color="inverseText" bold>
                  {` ${index + 1} `}
                </Text>
                <Box flexGrow={1}>
                  <Text dimColor>{age(now - pin.pinnedAt)}</Text>
                </Box>
                {isTerminal ? null : (
                  <Button
                    key={`go:${pin.id}`}
                    plain
                    dimColor
                    label={shown === pin.id ? 'Hide' : 'Show'}
                    onPress={() => jump(pin.id)}
                  />
                )}
                <Button
                  key={`unpin:${pin.id}`}
                  plain
                  dimColor
                  label="✕"
                  onPress={() => unpin(pin.id)}
                />
              </Box>
              {!isTerminal ? (
                shown === pin.id ? (
                  <Markdown key={`full:${pin.id}`} text={pin.full ?? pin.text} />
                ) : (
                  <Text>{cut(pin.text, 200)}</Text>
                )
              ) : shown === pin.id ? (
                <Box flexDirection="column">
                  <Button key={`go:${pin.id}`} plain onPress={() => jump(pin.id)}>
                    <Text color={color} hover={{ scope, bold: true }}>
                      ▾ close
                    </Text>
                  </Button>
                  <Markdown key={`full:${pin.id}`} text={pin.full ?? pin.text} />
                </Box>
              ) : (
                <Button key={`go:${pin.id}`} plain onPress={() => jump(pin.id)}>
                  <Text hover={{ scope, color }}>{cut(pin.text, inner * 2)}</Text>
                </Button>
              )}
            </Box>
          )
        })}
      </Box>
    )
  })
}
