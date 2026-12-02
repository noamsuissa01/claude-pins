# pins: pin Claude's replies in Claude Code

A Claude Code mod that lets you pin any of Claude's replies and jump back to it later from a side panel.

- A 📍 sits at the right edge of each reply. Click it to pin the reply. It turns into 📌; click again to unpin.
- Pinning opens the **Pins** panel beside the chat. Each row shows the start of a pinned reply. Click a row to scroll the chat back to that reply, or ✕ to unpin it.
- `/pins` opens the panel at any time.
- Pins are saved with the conversation, so `claude --resume` brings them back.

## Install

At the prompt of a Claude Code terminal session:

```
/plugin install pins --marketplace noamsuissa01/claude-pins
```

Answer `y` to add the marketplace, then pick a scope (user scope is the default).

From a shell:

```
claude plugin install pins --marketplace noamsuissa01/claude-pins
```

In the desktop app, where `/plugin` does not run: click + next to the prompt box, then Plugins, Add marketplace with `noamsuissa01/claude-pins`, then Add plugin.

## Notes

- In the terminal the panel docks beside the chat in the fullscreen layout once the window is at least 110 columns wide. Elsewhere it opens inline.
- Clicking a pin scrolls the chat only where the chat can scroll in place: the fullscreen terminal layout and the desktop app. Where it can't, you get a short notice instead.
- Built on Claude Code's function-hooks plugin API, which is in early access and may change between releases.

## Develop

```
claude --plugin-dir .          # run a session with the mod loaded
claude plugin validate .
claude plugin test .
```

## License

MIT
