# claude-launcher

A service on the Mac that opens Claude Code in a terminal when one of the workspace's pages asks. Plain Node, no dependencies, no build.
The request, the reasons and the limits: `docs/architecture.md`. Installing and settings: `README.md`. The shared way of working is in `../CLAUDE.md`.

```sh
npm test
CLAUDE_LAUNCHER_PORT=8799 npm start     # beside the installed one; CLAUDE_LAUNCHER_SETTINGS=<file> for other settings
```

| File | Does |
|---|---|
| `launcher.js` | Which page may ask, for which task, and the command that makes |
| `terminal.js` | Opens cmux, or Terminal |
| `server.js` | Reads `settings.json`, listens on `127.0.0.1:8771` |
| `install.sh` | The launchd service |

- **A page names a task and at most a number.** Never let it send a command, prompt or folder.
- **Only known origins, and only JSON.** Never `*`, and never answer a request without an origin.
- The expensive mistake here is a page that can run something else. Tests cover that; the rest is checked by clicking.
- Pages that call it: `wealth-atlas/src/features/plan/openReview.ts`, `discuss` in `stock-baskets/web/src/api.ts`. Prompts name skills in those repos.
- A new button: a task in `settings.json`, and the call in the page.
- With `--allowedTools` or a permission mode in `command`, a click would start a session that can write without asking. Leave that to the user.
