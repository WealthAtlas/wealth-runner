# Claude launcher

Opens Claude Code in a terminal when you press a button in Wealth Atlas ("Review with Claude") or Stock Baskets
("Discuss with Claude"). Runs on the Mac only, at `http://127.0.0.1:8771`.

## Install

Needs Node 22 or later, and this repo cloned next to the others.

```sh
./install.sh            # starts now and at every login
./install.sh --remove
```

It opens a new cmux workspace, or a Terminal window when cmux isn't running. The log is `~/Library/Logs/claude-launcher.log`.
On the deployed Wealth Atlas, Chrome may ask once to let the site reach this computer: allow it.

## Settings

`settings.json`. A change counts from the next click, no restart.

- `command`: what runs Claude, such as `claude-personal --provider anthropic` or `claude-sahaj`. It runs in your own shell, so
  aliases and functions work. Claude starts on the prompt straight away.
- `tasks`: the folder and prompt behind each button. `{id}` is a number from the page.
- `origins`: the pages that may ask.

## When a button does nothing

- "Claude launcher is not reachable": run `./install.sh`, and in Chrome allow the site to reach this computer.
- The terminal opens with an error: the `command` is wrong. Try it in a terminal.
- Claude can't reach Wealth Atlas: keep its tab open, switch on **Settings → Claude**, and close other sessions in `wealth-atlas`.

How it works: [docs/architecture.md](docs/architecture.md).
