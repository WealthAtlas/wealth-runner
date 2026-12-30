# Architecture

How a button on a page becomes a Claude Code session. When code and this file differ, the code wins and this file gets fixed.

## The picture

```mermaid
flowchart LR
    WA["Wealth Atlas: Review with Claude"] -->|"task"| launcher
    SB["Stock Baskets: Discuss with Claude"] -->|"task, basket id"| launcher
    launcher["launcher.js: may it, and what"] --> settings[("settings.json")]
    launcher --> terminal["terminal.js"]
    terminal --> cmux["cmux workspace"]
    terminal -.->|"when cmux fails"| Terminal
    cmux --> claude["your command, in the task's repo"]
    claude -->|"MCP server of that repo"| app["the app's data"]
```

The launcher is done once the terminal is open. It never sees the conversation or any of the user's data: the session reads that through the MCP server of
the repo it starts in.

## The request

`POST http://127.0.0.1:8771/open` with JSON.

| Field | |
|---|---|
| `task` | A name under `tasks` in `settings.json` |
| `id` | A whole number above 0, only for a prompt with `{id}` in it |

The answer is `{"opened": true}`, or `{"error": "…"}` with one of these:

| Status | Why |
|---|---|
| 400, 413, 415 | Not JSON, too long, sent as something else, or the `id` is missing or wrong |
| 403 | The page is not in `origins`, or the address asked for is not this machine |
| 404 | No such task, or another path |
| 429 | Something was opened in the last 3 seconds |
| 500 | The settings can't be read, a folder is missing, or no terminal opened: see the log |

`opened` means that the terminal opened, not that Claude started: a wrong `command` shows its error in the terminal.

## Decisions

- **The page names a task, never a command, prompt or folder.** Wealth Atlas runs the user's value scripts in its page, and they can send whatever the
  page can. The worst one can do here is to open a review. For the same reason the command is a file on the Mac and not a setting of a page.
- **Who may ask is checked by origin.** JSON makes the browser ask first (a preflight), so another website is stopped before its request is sent.
  This keeps web pages out. A program that runs on the Mac can send any origin, but could start Claude by itself anyway.
- **The command runs in the user's interactive shell,** so that aliases such as `claude-sahaj` work. The prompt is put in single quotes, which sh, zsh and
  fish read the same, and a prompt with a quote, a backslash or a line break is refused.
- **A service of its own,** not a part of Stock Baskets: neither app needs the other. It is not a `claude-cli://` link either, because that link starts
  plain `claude` and has no way to choose another command or account.
- **Settings are read at each request.** A change needs no restart.
- **cmux has to accept commands from outside:** its automation setting, not "cmuxOnly". Checked from launchd on 30 December 2026.

## Limits

- Only on the Mac that the page is open on.
- Two sessions in `wealth-atlas` can't share the app's data: its MCP server holds one port, so a review opened while another session runs there can't read it.
