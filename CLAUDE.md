# wealth-runner

A service on the Mac that does for the workspace's pages what a browser can't. Plain Node, no dependencies, no build. It knows nothing of baskets or wealth: figures and
decisions belong to the pages. The jobs, the reasons and the limits: `docs/architecture.md`. Installing and settings: `README.md`. The shared way of working is in `../CLAUDE.md`.

```sh
npm test
WEALTH_RUNNER_PORT=8799 WEALTH_RUNNER_HOME=<empty folder> npm start     # beside the installed one; WEALTH_RUNNER_SETTINGS=<file> for other settings
```

| File | Does |
|---|---|
| `runner.js` | The web server: which page asks, what it may ask, which job answers |
| `open.js`, `terminal.js` | Claude Code in cmux or Terminal, on a named task |
| `yahoo.js` | The five calls to Yahoo, and its session |
| `script.js`, `script-child.mjs` | A price script in its own locked-down Node |
| `ask.js` | Questions to the Claude CLI, 8 at once |
| `store.js` | Backups and unit prices on disk |
| `pages.js` | The built pages of an app without a server, each folder on its own port |
| `process.js`, `errors.js` | Running a program; an error that is told to the page |
| `server.js`, `install.sh` | Puts them together on `127.0.0.1:8771`; the launchd service |

- **The expensive mistake here is a page that can do more than its job.** No job takes a path, a command, an address or a tool from a page. A new job gets its own word in a
  page's `may`, and a test that the other pages don't have it.
- **Wealth Atlas gets as little as possible:** it runs the user's scripts in its page. Give it nothing that costs money, writes or starts a program.
- **Only known origins, and only JSON.** Never `*`, and never answer a request without an origin.
- **Claude gets web search or nothing.** Never another tool, a setting source or an MCP server.
- **Never log what a page sends or gets,** only that it failed: it can hold holdings.
- Pages that call it: `wealth-atlas/src/features/plan/openReview.ts`, `stock-baskets/web/src/api.ts` (`discuss`) and `stock-baskets/web/src/local/net.ts`. Wealth Atlas reads `/unit-price` from an asset's value script, which the user keeps in the app.
  Prompts name skills in those repos.
- With `--allowedTools` or a permission mode in `command`, a click would start a session that can write without asking. Leave that to the user.
