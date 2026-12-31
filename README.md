# Wealth runner

A small service on the Mac that does for a web page what a browser can't, and gives the answer back: call an address, run a program, open a terminal, save to the disk.
The page decides what; the runner knows nothing of Yahoo, Claude or baskets. Stock Baskets and Wealth Atlas use it.
It listens on `http://127.0.0.1:8771`. It also serves the pages of an app that has no server of its own.

## Install

Needs Node 25 or later, and this repo cloned next to the others.

```sh
./install.sh            # starts now and at every login. Run it again after pulling code
./install.sh --remove
```

A page that may use it needs the code, once in each browser: `pbcopy < ~/Library/Application\ Support/wealth-runner/code`, then paste it in the page's settings (Wealth Atlas: **Settings → Claude**).
**Who has the code can run anything as you.** For a new one, delete the file and run `./install.sh` again.

A terminal opens in a new cmux workspace, or as a Terminal window when cmux isn't running. On the deployed Wealth Atlas, Chrome may ask once to let the site
reach this computer: allow it.

## Settings

`settings.json`. A change counts from the next request; only `serve` needs `./install.sh` again.

- `serve`: for each port the folder with the built pages. Build them in their own repo first.
- `origins`: the addresses of the pages that may do everything, with the code.
- `guests`: the addresses of pages that send no code (one can be in `origins` too), what they may read of what is saved, and the commands that they may open by name.

## Where things are

| | |
|---|---|
| Log | `~/Library/Logs/wealth-runner.log` |
| What pages saved: the last 10 of each name, and the last of each of 30 days | `~/Library/Application Support/wealth-runner/backups/` |
| The code | `~/Library/Application Support/wealth-runner/code` |

## When a button does nothing

- "The runner on this Mac is not reachable": run `./install.sh`, and in Chrome allow the site to reach this computer.
- "The code of the runner is missing or wrong": paste it again.
- The terminal opens with an error: the command is wrong. Try it in a terminal.
- Claude can't reach Wealth Atlas: keep its tab open, switch on **Settings → Claude**, and close other sessions in `wealth-atlas`.

How it works: [docs/architecture.md](docs/architecture.md).
