# wealth-runner

A service on the Mac that does for a page what a browser can't, and gives the answer back. Plain Node, no dependencies, no build. **It is a middleman:** what to call or run, and what the
answer means, belong to the page. Nothing here knows Yahoo, Claude or a basket. The jobs, the reasons and the limits: `docs/architecture.md`. Installing and settings: `README.md`. The shared way of working is in `../CLAUDE.md`.

```sh
npm test
WEALTH_RUNNER_PORT=8799 WEALTH_RUNNER_HOME=<empty folder> npm start     # beside the installed one; WEALTH_RUNNER_SETTINGS=<file> for other settings
```

| File | Does |
|---|---|
| `runner.js` | The web server: who asks, whether they may, which job answers |
| `programs.js`, `process.js` | Runs a program and keeps what it said |
| `fetch.js` | Calls an address |
| `open.js`, `terminal.js` | A command in cmux or Terminal |
| `store.js` | What pages save, on disk |
| `pages.js` | The built pages of an app without a server, each folder on its own port |
| `server.js`, `install.sh` | Puts them together on `127.0.0.1:8771`, makes the code; the launchd service |

- **The code is the only thing that guards this Mac.** An origin can be made up by any program, a price script with the network among them. Every job but those of `guestRoutes` needs it, compared in constant time; never log it, serve it or put it in an answer.
- **Wealth Atlas and Stock Baskets share an origin,** so a request without a code is a guest's: the page of an app where the code was not saved, or a value script. Both apps may have the code, on the rule that
  neither runs a script in a page that has it. A guest reads what is in `read` and opens what is in `open`, with nothing of its own added.
- **Only known origins, and only JSON.** Never `*`, and never answer a request without an origin.
- **Never log what a page sends or gets,** only that it failed: it can hold holdings.
- **No job for one page or one source.** What only one page needs is built in that page, from these four.
- Pages that call it: `wealth-atlas/src/platform/Runner.ts`, an asset's value script there (`/store/unit-price/<n>`), and `stock-baskets/web/src/local/net.ts`.
- With `--allowedTools` or a permission mode in a command of `guests`, a click would start a session that can write without asking. Leave that to the user.
