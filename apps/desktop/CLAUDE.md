# @glot-studio/desktop

The desktop app: a Tauri 2 shell (Rust) that shows the hosted Studio in the system's web view. No user interface of its own except the first page (`splash/`), so a Studio change reaches the app without a new build.

| File                                    | Responsibility                                                                         |
| --------------------------------------- | -------------------------------------------------------------------------------------- |
| `src/main.rs`                           | Window, the page's commands, which origin may call them, downloads                     |
| `src/links.rs`                          | Which addresses stay in the window (the Studio's origin) and which open in the browser |
| `src/project.rs`                        | Project files in `~/Glot Studio/<project>/`; refuses paths and links that leave it     |
| `src/sign_in.rs`                        | Sign-in through the person's browser: loopback listener, PKCE, state                   |
| `splash/`                               | First page: opens the Studio, or says there is no connection                           |
| `tauri.conf.json`, `build.rs`, `icons/` | Bundle settings, command permissions, app icon                                         |

The page's side is `apps/web/src/desktop/` (`bridge.ts` is the only file that talks to the shell).

- Commands: `cargo test --locked`, `pnpm --filter @glot-studio/desktop dev`, `... build:app`. Another Studio: set `GLOT_STUDIO_URL` when building. Linux needs `libwebkit2gtk-4.1-dev`.
- A new command goes in `build.rs`, `COMMANDS` and the handler in `main.rs`, and `bridge.ts`. Never add one that trades, reads an account or a credential, runs a program or reaches files outside the project folder.
- The hosted page and an installed app can differ in version: keep existing commands working.
- Builds are unsigned (ad-hoc on macOS); `.github/workflows/desktop.yml` makes them for macOS and Windows.
