# AGENTS.md

This is a StartOS service-package repository — it builds a `.s9pk` for StartOS.

Develop it inside a StartOS packaging workspace created by `start-cli s9pk init-workspace`,
which provides the packaging guide and agent context one level up. If you're reading this in a
bare clone with no workspace, the full guide is at <https://docs.start9.com/packaging>.

## This package

- **Keep the image on a glibc base with OpenCode's glibc release binary.** The agent
  installs prebuilt wheels, Node modules and toolchains that assume glibc; upstream's
  Alpine image breaks them.
- **Run OpenCode as the image's `opencode` user (uid 1000, `runUid` in `utils.ts`).**
  Anything the package writes into `main` from the JS side must go through
  `giveToRunUser`, or OpenCode loses write access to it.
- **Keep the image's `WORKDIR` at `/home/opencode` (the home directory itself).**
  The image workdir is the cwd of every command the package runs in that image, and
  `main` is mounted over `~`, so a workdir below `~` — `~/projects`, say — does not
  exist until the package creates it. A command whose cwd is missing cannot start at
  all, not even the `mkdir` that would create it, so the daemon takes
  `cwd: ~/projects` in `main.ts` instead of the image declaring it.
- **Deliver the password and provider API keys only through the environment.** OpenCode
  reads the password from `OPENCODE_PASSWORD` and each provider key from
  `OPENCODE_KEY_<ID>`; don't write either into a config file.
- **Keep `main` mounted over the whole of `/home/opencode`, and keep `/root` a symlink
  to it.** OpenCode spreads its state across `~/.local`, `~/.config` and `~/.cache`,
  user-level tools install under `~`, and sessions from releases before 2.4.1:3 record
  `/root/...` paths.
- **The Configure Model Providers action owns only the providers it writes.** They are
  the `opencode.json` entries carrying `package: @opencode/ai/providers/openai-compatible`;
  rebuild those from the form, and leave every other entry — and a `model` that names
  none of them — as you found it.
- **Hand local-model backends to OpenCode only through `OPENCODE_CONFIG_CONTENT`.**
  `startos/localModels.ts` rebuilds them from live bridge addresses on every start;
  written into `opencode.json` they would outlive an uninstall or a port change.
  Keep the Ollama entry's id `ollama`: OpenCode's built-in Ollama provider is what
  discovers its models.
