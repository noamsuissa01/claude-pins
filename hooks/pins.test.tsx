import { expect, test } from 'claude-code/testing'

const PANE = {
  plugin: 'pins',
  component: 'Pane',
  requestId: 'pins',
  props: {
    title: 'Pins',
    isFocused: false,
    bodyColumns: 40,
    placement: 'dock',
    scroll: { offset: 0, bodyRows: 20 },
    view: {},
  },
} as const

const reply = (requestId: string, text: string) =>
  ({
    plugin: 'pins',
    component: 'AssistantMessage',
    requestId,
    props: { text, isFirstOfReply: true },
  }) as const

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function engine(on: any) {
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('clock.now', () => ({ value: 1_700_000_000_000 }))
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  on('ui.render', ($: any, e: any) => {
    const { Text } = $.ui.resolve(e)

    return <Text>reply body</Text>
  })
}

test('pinning a reply lists it in the pane, and ✕ unpins it', async ($, on) => {
  engine(on)

  for (const surface of ['terminal', 'desktop'] as const) {
    const msg = await $.ui.mount({
      ...reply('m1', '## Plan\n\nThe **first** step is here.'),
      surface,
    })
    expect((await msg.find({ key: 'pin:m1' }))?.text).toBe('📍')
    await msg.press({ key: 'pin:m1' })
    expect((await msg.find({ key: 'pin:m1' }))?.text).toBe('📌1')

    const pane = await $.ui.mount({ ...PANE, surface })
    // The terminal presses the preview itself; a desktop, a Show button beside ✕.
    const terminal = surface === 'terminal'
    expect((await pane.find({ key: 'go:m1' }))?.text).toBe(
      terminal ? 'Plan The first step is here.' : 'Show',
    )
    expect(
      (await pane.find({ type: 'Text', text: /^Plan The first/ }))?.text,
    ).toBe('Plan The first step is here.')
    expect((await pane.find({ type: 'Text', text: /^1 pinned · / }))?.text).toBe(
      terminal ? '1 pinned · click a card to see it' : '1 pinned · Show opens the reply',
    )

    // The kit has no transcript to scroll, as the desktop app: the card opens to
    // show the whole reply instead, and a second press closes it.
    await pane.press({ key: 'go:m1' })
    expect((await pane.find({ key: 'full:m1' }))?.text).toContain('The **first** step')
    expect((await pane.find({ key: 'go:m1' }))?.text).toBe(terminal ? '▾ close' : 'Hide')
    await pane.press({ key: 'go:m1' })
    expect(await pane.find({ key: 'full:m1' })).toBeUndefined()

    await pane.press({ key: 'unpin:m1' })
    expect(await pane.find({ key: 'go:m1' })).toBeUndefined()
    expect((await msg.find({ key: 'pin:m1' }))?.text).toBe('📍')
    await pane.unmount()
    await msg.unmount()
  }
})

test('the empty pane says how to pin', async ($, on) => {
  engine(on)
  const pane = await $.ui.mount({ ...PANE, surface: 'terminal' })
  expect((await pane.find({ type: 'Text', text: /No pins yet/ }))?.text).toBe(
    'No pins yet.',
  )
  await pane.unmount()
})

test('a value an older version stored is declined', async ($, on) => {
  engine(on)
  on('state.get', () => ({ value: { value: [{ id: 'x' }], version: 1 } }))
  const pane = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect((await pane.find({ type: 'Text', text: /No pins yet/ }))?.text).toBe(
    'No pins yet.',
  )
  await pane.unmount()
})

test('the pinboard opens at session start', async ($, on) => {
  const opened: unknown[] = []
  on('command.register', () => ({ value: { command: 'pins' } }))
  on('ui.open', (_: unknown, e: unknown) => {
    opened.push(e)
    return { value: { isPlaced: true } }
  })
  on('session.start', (_: unknown, e: { cwd: string }) => ({ cwd: e.cwd }))

  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  expect(JSON.stringify(opened)).toContain('"pins"')
})
