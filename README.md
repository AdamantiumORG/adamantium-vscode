# Adamantium for Visual Studio Code

Language support for the Adamantium 0.1 compiler in the sibling `compiler/` repository. Recognizes UTF-8 `.ad` files. Requires VS Code 1.90 or later; compiler execution requires a trusted local or remote filesystem workspace.

## Features

- TextMate highlighting for actual Adamantium declarations, parameters, variables, types, numbers, strings, comments, operators, imports and built-ins.
- Bracket matching, automatic closing and surrounding pairs, brace indentation, indentation folding and optional `// #region` markers.
- Keyword, type, built-in and lexically visible local symbol completion. `pack`/`use` path completion includes project modules and bundled standard modules. `use module:[...]` suggests public source declarations; bundled module APIs are extracted from compiler sources.
- Keyword, type, built-in and local declaration hover; local lexical Go to Definition and project module navigation.
- Document symbols for functions, variables, classes, enums, traits, aliases and loaded modules.
- Compiler errors and warnings in Problems, with original messages, codes, help and context. Compiler columns are converted from terminal display positions (including expanded tabs) to VS Code UTF-16 positions. Raw output is retained in the **Adamantium** Output channel.
- Snippets: `main`, `fun`, `for`, `while`, `until`, `loop`, `if`, `var`, `print`, `input`, `assert`.

## Projects and compiler discovery

The compiler operates on projects, not individual source files. Open a project containing `settings.toml` (`[heading]`) or legacy `project.toml`, `requirement.toml` with `[packages]`, and `code/main.ad`. The extension finds the nearest ancestor manifest of the active file; a workspace project picker handles multiple roots when needed.

Compiler discovery checks:

1. `adamantium.compilerPath`: an executable path or command; relative paths resolve against the active workspace folder. Arguments do not belong in this setting.
2. Workspace builds, prioritizing the active folder: `compiler/target/debug`, `compiler/target/release`, `target/debug`, `target/release`, and `bin`.
3. `adamantium` on PATH (`adamantium.exe` on Windows).

Build the compiler separately if needed. The extension neither downloads nor modifies it. Native builds still require the compiler's supported platform toolchain.

## Commands

| Command | Verified compiler invocation |
| --- | --- |
| Adamantium: Build | `adamantium --no-color build PROJECT` (adds `--release` in release mode) |
| Adamantium: Build Release | `adamantium --no-color build PROJECT --release` |
| Adamantium: Check | `adamantium --no-color check PROJECT` |
| Adamantium: Run | `adamantium --no-color run PROJECT` (adds `-O2` in release mode) |
| Adamantium: Select Compiler | Choose an executable and update the effective compiler path setting |
| Adamantium: Show Compiler Version | `adamantium --version` |
| Adamantium: Format Project | `adamantium --no-color fmt PROJECT` |

Explicit project commands save dirty project documents first and stop if a save fails. Run uses a process task with an interactive terminal and a compiler problem matcher. Stop it through VS Code's task controls. Run's release setting selects `-O2`: the current `run` CLI supports optimization levels rather than the build command's configurable release profile.

**Format Project rewrites every `.ad` file under `code/` using the existing compiler formatter.** It is an explicit command because the CLI offers neither single-document nor stdin formatting. It is not registered as a document formatter.

## Settings

| Setting | Default |
| --- | --- |
| `adamantium.compilerPath` | `""` (discover automatically) |
| `adamantium.defaultBuildMode` | `"dev"` (`"release"` also supported) |
| `adamantium.enableDiagnostics` | `true` |
| `adamantium.enableCompletion` | `true` |
| `adamantium.enableHover` | `true` |

Automatic checks run on opening and saving clean source documents, debounced per project by 400 ms. Editing invalidates that project's results; checks wait until its open documents are saved. Superseded checks are canceled. Background failures appear in Output; explicit command failures also show a notification. Checks/builds/formatting have a two-minute timeout and an 8 MiB output limit. Different projects can check independently.

## Install locally

Development requires Node.js 20 or later and npm. From this directory:

```sh
npm ci
npm test
npm run lint
npm run package
code --install-extension adamantium-0.1.0.vsix
```

Alternatively use **Extensions: Install from VSIX…**. Press F5 in this extension folder to open an Extension Development Host (the included launch configuration compiles first).

## Tests and architecture

`src/core.ts` contains the pure lexical symbol index, project discovery, CLI argument mapping and diagnostic parser. `src/compiler/` owns process execution, compiler discovery, project commands and Problems publication. `src/providers/` adapts lexical language features to the VS Code API. `src/language.ts` and `src/stdlib.json` record compiler-derived language data. The single runtime library, `string-width`, maps compiler display columns. esbuild bundles it into the extension; users install no separate npm dependencies.

`npm test` runs lexical, diagnostic, process, TextMate/Oniguruma and real compiler integration tests. Integration tests use `../compiler/target/debug/adamantium` by default; override with `ADAMANTIUM_COMPILER`. They check the compiler's example project and build/run/format disposable projects under the OS temporary directory, including invalid programs. `npm run lint` enforces strict TypeScript and unused-code checks; no separate style linter is configured.

`test/host.cjs` runs inside a real VS Code extension test host. Supply an isolated trusted project whose first two lines define `twice(value:int)` and `main` calling `twice(21)`, and configure its compiler path. Run `code --extensionDevelopmentPath=ABS_EXTENSION --extensionTestsPath=ABS_EXTENSION/test/host.cjs TEMP_PROJECT --user-data-dir=TEMP_PROFILE --extensions-dir=TEMP_EXTENSIONS --wait`. This test edits and formats its disposable project; never point it at working sources. Results are written to `host-results.json` in that project.

Regenerate bundled module signatures after compiler changes with `npm run compile && node scripts/extract-stdlib.cjs && npm run compile`.

## Boundaries

Editor symbol features use a lexical index, not the compiler's semantic model. They do not resolve inferred member types, overloads, imported symbol definitions, package APIs, generic specialization or compiler-generated declarations. Unsaved buffers are not compiled. Only modules reachable from the compiler entry point receive compiler diagnostics. Module discovery is bounded to 1,000 project source files. Standard signatures reflect this compiler checkout, not arbitrary future compiler versions. Run task diagnostics retain the primary compiler message; check/build diagnostics also retain help and context.

The extension host and compiler integration were tested on Linux. Windows/macOS process paths are supported but need platform validation. Compiler selection's native file dialog requires manual interaction. This package is prepared for local installation; Marketplace publication requires ownership of the configured publisher identifier.

The bundled API signatures originate from Adamantium compiler standard modules. This extension is distributed under GPL-3.0-only; see LICENSE. VS Code API integration follows Microsoft's [programmatic language features](https://code.visualstudio.com/api/language-extensions/programmatic-language-features) and [Workspace Trust](https://code.visualstudio.com/api/extension-guides/workspace-trust) guidance.
