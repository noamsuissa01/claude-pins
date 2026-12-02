/** One pinned reply: the transcript message id, a snippet of its text, when it was pinned. */
export type Pin = { id: string; text: string; pinnedAt: number }

declare module 'claude-code' {
  interface PluginState {
    pins: { list: Shaped<Pin[]> }
  }
}
