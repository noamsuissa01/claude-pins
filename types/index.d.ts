/**
 * One pinned reply: the transcript message id, a snippet of its text, when it was
 * pinned, and its full markdown (absent on pins saved before 0.2.0).
 */
export type Pin = { id: string; text: string; pinnedAt: number; full?: string }

declare module 'claude-code' {
  interface PluginState {
    pins: {
      list: Shaped<Pin[]>
      /** The id of the card the pinboard shows open, or '' for none. */
      open: string
    }
  }
}
