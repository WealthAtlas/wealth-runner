# Architecture

What the runner does for each page, and why it is so narrow. When code and this file differ, the code wins and this file gets fixed.

## The picture

```mermaid
flowchart LR
    WA["Wealth Atlas"] -->|"open its review, read a unit price"| runner
    SB["Stock Baskets"] -->|"every job"| runner
    runner["runner.js: may this page ask this?"] --> open["open.js: Claude Code in a terminal"]
    runner --> yahoo["yahoo.js: Yahoo"]
    runner --> script["script.js: Node with the network only"]
    runner --> ask["ask.js: Claude CLI with web search only"]
    runner --> store[("store.js: backups, unit prices")]
    pages["pages.js: built pages"] --> SB
```

## The jobs

JSON in and out, on `http://127.0.0.1:8771`. An error is `{"error": "…"}`.

| Request | Send | Answer |
|---|---|---|
| `POST /open` | `task`, and `id` when its prompt has `{id}` | `{opened}`: the terminal opened. A wrong `command` shows its error there |
| `POST /yahoo` | `call`: `chart` (`symbol`, `from`, `to` in seconds), `summary` (`symbol`), `quote` (`symbols`, up to 100), `search` (`text`) or `screen` (`query`, `offset`, `size`) | What Yahoo said, untouched |
| `POST /script` | `script`, `from`, `to` as days | `{ok}`: what the script gave, unchecked. Or `{error}` |
| `POST /ask` | `prompt`, `system`, `schema`, `search`, `model`, `effort` | `{job}` |
| `GET /ask/<job>` | | `{state}`: `running`; `done` with `answer` and `searches`; `failed` with `error` |
| `POST /backup` | The backup, any object | `{at}` |
| `GET /backup` | | `{at, backup}`, the last one of this page. `{at: null}` without one |
| `POST /unit-price` | `basket`, `price`, `currency`, `as_of` | `{saved}` |
| `GET /unit-price/<basket>` | | `{price, currency, as_of}` |

| Status | Why |
|---|---|
| 400, 413, 415 | What was sent is wrong, too long or not JSON |
| 403 | Not a known page, or the page may not ask for this (`may` in `settings.json`) |
| 404 | No such job, task, symbol, question or price |
| 429 | Claude was opened 3 seconds ago, or asked 100 times in the last hour |
| 502 | Yahoo refused or can't be reached |
| 500 | A fault: see the log |

**The pages** in `serve` of the settings are on their own ports, so that each app has its own address and with it its own data in the browser. Only `GET`, only files in that folder, only under
`127.0.0.1`: under another name the browser would keep the data apart, or another website could get in. An address that is no file gets the first page, as the app knows its own addresses.

## Decisions

- **A page is known by its origin.** JSON makes the browser ask first (a preflight), so another website is stopped before its request is sent. A program on the Mac can
  send any origin, but could do all of this by itself anyway.
- **Each page has its own jobs.** Wealth Atlas runs the user's value scripts in its page, and they can send whatever the page can. So it may open its review and read a price, no more.
  Stock Baskets runs no script in its page, so its questions to Claude can be sent whole.
- **A task, never a command, prompt or folder** for a terminal, where Claude has all its tools. For the same reason the command is a file on the Mac and not a setting of a page.
- **A price script may use the network,** so it can reach this service and pretend to be Stock Baskets. Its worst is a question to Claude, a junk backup or a wrong unit price. The
  limits below are for that.
- **Yahoo's answers are passed on as they are.** What the figures mean, and where Yahoo is wrong, is the page's to know. Only this service knows the addresses. The session (a cookie
  and a token) is shared and made again when it runs out.
- **A question is a job with a number,** because a check takes minutes: a reload of the page loses nothing. Answers are kept an hour, in memory: after a restart the page asks again.
- **A backup has the page's name, given by the runner.** It is written whole or not at all. The latest 10 are kept, and the last of each of 30 days, so a day of many changes doesn't push out the older ones.
- **A unit price is kept after its page is closed,** with its day, so that Wealth Atlas can always read it.
- **The terminal runs the user's interactive shell,** so that aliases work. The prompt is put in single quotes, which sh, zsh and fish read the same, and one with a quote, a backslash or
  a line break is refused. Questions are run without a shell.
- **Not a `claude-cli://` link:** that starts plain `claude` and has no way to choose another command or account.
- **cmux has to accept commands from outside:** its automation setting, not "cmuxOnly". Checked from launchd on 30 December 2026.

## Limits

| | |
|---|---|
| Questions to Claude | 8 at once, 100 an hour, 5 minutes and 10 turns each |
| A price script | 2 minutes |
| A call to Yahoo | 20 seconds |
| A backup | 100 MB |

- Only on the Mac that the page is open on.
- Two sessions in `wealth-atlas` can't share the app's data: its MCP server holds one port, so a review opened while another session runs there can't read it.
