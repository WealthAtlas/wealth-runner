# Architecture

What the runner does for a page, and what guards it. When code and this file differ, the code wins and this file gets fixed.

## The picture

```mermaid
flowchart LR
    SB["Stock Baskets, with the code"] -->|"every job"| runner
    WA["Wealth Atlas, with the code"] -->|"run scripts and Claude, open a review"| runner
    G["A guest: a value script, a page without the code"] -->|"read a unit price"| runner
    runner["runner.js: who asks, may they?"] --> programs["programs.js: run a program"]
    runner --> fetch["fetch.js: call an address"]
    runner --> open["open.js: a command in a terminal"]
    runner --> store[("store.js: save, read the last")]
    pages["pages.js: built pages"] --> SB
```

## The jobs

JSON in and out, on `http://127.0.0.1:8771`, with `Authorization: Bearer <code>`. An error is `{"error": "…"}`.

| Request | Send | Answer |
|---|---|---|
| `POST /run` | `program` (a name or a whole path), `args`, `input`, `timeout` in ms, `env` | `{job}` |
| `GET /run/<job>` | | `{state}`: `running`; `done` with `code`, `stdout`, `stderr`, `stopped` (`time`, `size` or empty); `failed` with `error`: it did not start |
| `POST /fetch` | `url`, `method`, `headers`, `body` as text, `redirect`, `cache` | `{status, headers, text}`, of a refusal too. `headers` is a list of pairs |
| `POST /open` | `title`, `folder` (from the folder of the repos, or whole), `command` | `{opened}`: the terminal opened. A wrong command shows its error there |
| `POST /store/<name>` | Any object | `{at}` |
| `GET /store/<name>` | | `{at, value}`, the last one |
| `GET /check` | | `{ok}`: the code is right |

**`cache`** is `{key, ttl, refresh}`. An answer that is kept under `key` and is younger than `ttl` seconds comes back without a call; `refresh: true` calls anyway, and the new answer takes its place.
Without `cache` every request is a call.

**A guest** sends no code. It has `GET /store/<name>` for the names that start as in `read`, and nothing else.

| Status | Why |
|---|---|
| 400, 413, 415 | What was sent is wrong, too long or not JSON |
| 401 | The code is wrong, or missing from a page that is no guest |
| 403 | Not a known page, or a guest that asks for more |
| 404 | No such job, or nothing saved under that name |
| 429 | A terminal was opened 3 seconds ago |
| 502 | The address can't be reached |
| 500 | A fault: see the log |

**The pages** in `serve` of the settings are on their own ports, so that each app has its own address and with it its own data in the browser. Only `GET`, only files in that folder, only under
`127.0.0.1`: under another name the browser would keep the data apart, or another website could get in. An address that is no file gets the first page, as the app knows its own addresses.

## Decisions

- **A middleman** (the user's choice, 30 December 2026): the page decides what to call and run, and the runner does it. Before, it had a job for Yahoo, for price scripts and for Claude, and took no command from a page.
- **So it asks for a code.** The origin keeps other websites out, but a program can send any origin, and a price script has the network: without the code it could run anything. It is made at the first start, in a
  file that only the user can read, and pasted into the page once. The price: whoever gets into that page can run programs as the user. It is published by GitHub Pages, so also whoever can publish there.
- **Wealth Atlas has the code too** (the user's choice, 31 December 2026), so that it decides what is run, as Stock Baskets does. In a browser that has it, its value scripts run here in a locked Node and not in
  the page, where they could read the code. In a browser where only Stock Baskets has it they still can, as both apps share an origin.
- **A program is a job with a number,** because it can take minutes: a reload of the page loses nothing. Results are kept an hour, in memory: after a restart the page asks again.
- **The page says what is kept and for how long** (the user's choice, 31 December 2026), to spare the sources and their rate limits: only the page knows what goes stale. It also names it, as an address can
  hold a session or the time of now. The key has to hold all that changes the answer. Both apps share the keys, so a key starts with its source.
- **Only a good answer is kept** (2xx), in memory: a refusal is asked again. The same key asked twice at once is one call.
- **It runs without a shell, in an empty folder, with few variables:** an API key of the runner's would be billed, and Claude would read the settings of the folder it is in. `env` from the page takes the place of all of them.
- **What is saved is written whole or not at all,** as a new file. The latest 10 of a name are kept, and the last of each of 30 days, so a day of many changes doesn't push out the older ones.
- **It can be read after its page is closed,** such as a unit price by Wealth Atlas.
- **The terminal runs the user's interactive shell,** so that aliases work. Put a prompt in single quotes, which sh, zsh and fish read the same.
- **Not a `claude-cli://` link:** that starts plain `claude` and has no way to choose another command or account.
- **cmux has to accept commands from outside:** its automation setting, not "cmuxOnly". Checked from launchd on 30 December 2026.

## Limits

| | |
|---|---|
| Programs | 8 at once of the same one, the rest wait; 10 minutes each, 20 million characters of answer |
| An address | 20 seconds |
| Kept answers | 100 million characters, then the oldest goes; none after a restart |
| Saved | 100 MB each; anything else sent, 1 MB |

- Only on the Mac that the page is open on.
- Two sessions in `wealth-atlas` can't share the app's data: its MCP server holds one port, so a review opened while another session runs there can't read it.
