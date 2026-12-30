# Wealth runner

A small service on the Mac for the WealthAtlas pages. It does what a page in a browser can't: read Yahoo, run a price script safely, ask Claude,
write a backup to disk, and open Claude Code in a terminal ("Review with Claude" in Wealth Atlas, "Discuss with Claude" in Stock Baskets).
It listens on `http://127.0.0.1:8771`, for those pages only. It also serves the pages of an app that has no server of its own.

## Install

Needs Node 25 or later, and this repo cloned next to the others.

```sh
./install.sh            # starts now and at every login. Run it again after pulling code
./install.sh --remove
```

Claude Code opens in a new cmux workspace, or in a Terminal window when cmux isn't running. On the deployed Wealth Atlas, Chrome may ask once to let the site
reach this computer: allow it.

## Settings

`settings.json`. A change counts from the next request; only `serve` needs `./install.sh` again.

- `command`: what runs Claude, such as `claude-personal --provider anthropic` or `claude-sahaj`. It has to be a program on disk: an alias works for opening a
  terminal, but not for the questions that a page asks.
- `tasks`: the folder and prompt behind each button. `{id}` is a number from the page.
- `pages`: for each page its addresses, and what it may ask for.
- `serve`: for each port the folder with the built pages. Build them in their own repo first.

## Where things are

| | |
|---|---|
| Log | `~/Library/Logs/wealth-runner.log` |
| Backups and unit prices | `~/Library/Application Support/wealth-runner/` |

## When a button does nothing

- "The runner on this Mac is not reachable": run `./install.sh`, and in Chrome allow the site to reach this computer.
- The terminal opens with an error: the `command` is wrong. Try it in a terminal.
- Claude can't reach Wealth Atlas: keep its tab open, switch on **Settings → Claude**, and close other sessions in `wealth-atlas`.

How it works: [docs/architecture.md](docs/architecture.md).
