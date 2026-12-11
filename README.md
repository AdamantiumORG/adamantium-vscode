# Adamantium for Visual Studio Code

Adamantium 0.1 language support, backed by the actual compiler in the sibling `compiler/` checkout. Requires VS Code 1.90 or later. Recognizes UTF-8 `.ad` files. Compiler execution requires a trusted filesystem workspace.

## Features

- [x] VS Code syntax highlighting: actual declarations, parameters, variables, types, literals, comments, operators, imports and built-ins.
- [x] VS Code language extension: file associations, bracket pairs, indentation and folding configuration.
- [x] Language Server Protocol: a separate Node process, with IPC in VS Code and stdio for other editors.
- [x] Autocomplete: keywords, types, built-ins, visible declarations, imported functions and module paths.
- [x] Go to Definition: local declarations, explicit public project imports, qualified project calls and loaded module files.
- [x] Find References: scope-aware local symbols and public project declarations across imports and qualified calls.
- [x] Rename Symbol: versioned workspace edits; rejects reserved names, overlapping bindings, import conflicts and reference capture.
- [x] Diagnostics: real compiler errors/warnings, original messages/codes/help/context, terminal-column-to-UTF-16 conversion.
- [x] Formatting: standard Format Document for saved or unsaved buffers; optional native whole-project formatting.
- [x] Code snippets: `main`, `fun`, `for`, `while`, `until`, `loop`, `if`, `var`, `print`, `input`, `assert`.
- [x] Debugging support: native generated-C debugging through CodeLLDB or Microsoft C/C++.
- [x] Integrated test runner: compiler-discovered tests in Test Explorer, individual/selected/project runs, exclusions, cancellation and result output.

Navigation uses compiler-derived lexical syntax rather than an invented language grammar. Its boundaries are listed below.

## Projects and compiler discovery

Open a project containing `settings.toml` (`[heading]`) or legacy `project.toml`, `requirement.toml` with `[packages]`, and `code/main.ad`. The extension uses the nearest ancestor project manifest; it supports multiple workspace folders.

Compiler discovery checks:

1. `adamantium.compilerPath`: executable path or command; relative paths resolve against the active workspace folder. Do not put arguments in this setting.
2. Workspace builds, prioritizing the active folder: `compiler/target/debug`, `compiler/target/release`, `target/debug`, `target/release`, and `bin`.
3. `adamantium` on PATH (`adamantium.exe` on Windows).

Build/install the compiler separately. The extension neither downloads nor modifies it. Native builds still require its platform toolchain.

## Commands

| Command | Behavior |
| --- | --- |
| Adamantium: Build | `adamantium --no-color build PROJECT`, optionally `--release` |
| Adamantium: Build Release | `adamantium --no-color build PROJECT --release` |
| Adamantium: Check | `adamantium --no-color check PROJECT` |
| Adamantium: Run | Interactive process task: `adamantium --no-color run PROJECT` |
| Adamantium: Select Compiler | Choose an executable and update the effective path setting |
| Adamantium: Show Compiler Version | `adamantium --version` |
| Adamantium: Format Project | `adamantium --no-color fmt PROJECT` |
| Adamantium: Debug Native Program | Build the native debug profile and launch the installed native debugger |
| Adamantium: Refresh Tests | Refresh compiler-discovered Test Explorer items |
| Adamantium: Run Tests | Run all discovered project tests with a cancellable progress notification |

Explicit commands save dirty project documents before compiling. Run uses `-O2` in release mode because the actual `run` CLI supports optimization levels rather than configurable build profiles. Stop interactive programs through VS Code's task controls. Run's task matcher retains primary diagnostic messages; server checks retain help and context too.

## Formatting

Use **Format Document**, including on unsaved `.ad` buffers. The language server copies the buffer into an isolated temporary project and calls the existing compiler `fmt` command. It returns editor text edits and removes the temporary project. Formatting does not save or rewrite workspace files. Results from outdated document versions are discarded.

**Format Project** is a separate explicit command. It saves project documents and lets the compiler rewrite every `.ad` file under `code/`. It retains the compiler's native project-formatting behavior.

## Tests

Put tests in `code/tests.ad` using the compiler's actual syntax:

```adamantium
#[test]
fun addition_works() {
    assert(2 + 2 == 4);
}
```

Open Test Explorer or run **Adamantium: Refresh Tests**. Discovery runs `adamantium --no-color test list PROJECT`; test names are supplied by the compiler, not guessed from a regex. Click the run icon for an individual test or project, or use **Adamantium: Run Tests**. Execution uses `adamantium --no-color test run PROJECT [TEST_NAME] --verbose`. Complete project runs retain compiler parallel/stop directives. Selected/excluded tests use exact-name filtering. Tests omitted by a stop directive are marked skipped; compilation/tool failures are marked errored.

Test output appears both in Test Explorer and the Adamantium Output channel. Closing/canceling a run terminates its compiler process tree. Discovery/execution requires a trusted workspace and saved sources. The Refresh Tests command returns a project/test catalog; Run Tests returns passed/failed/skipped/errored name arrays for command automation.

## Native debugging

Install **CodeLLDB** (`vadimcn.vscode-lldb`) or **Microsoft C/C++** (`ms-vscode.cpptools`). Select **Adamantium: Debug Native Program**, or use this launch configuration:

```json
{
  "type": "adamantium",
  "request": "launch",
  "name": "Debug Adamantium",
  "stopOnEntry": true,
  "args": []
}
```

An optional `project` selects a project directory relative to the workspace. The extension builds with the verified arguments `build PROJECT --profile debug --target native --emit executable`, reads the compiler-reported artifact path, opens its generated C source and delegates debugging to the installed adapter. The explicit emission option selects the native C pipeline. CodeLLDB stops at generated C `main` by default. Breakpoints, stepping, stack frames and variable inspection are supplied by the native debugger.

**Debug information describes generated C, not Adamantium source.** The current compiler emits no `.ad` source maps. Set breakpoints in generated C; `.ad` line breakpoints and Adamantium-level variable names are not promised. Source-level Adamantium mapping requires compiler work. The chosen debug profile must retain debug symbols and avoid stripping them. CodeLLDB was exercised on Linux; the Microsoft adapter and other operating systems require platform validation.

## Settings

| Setting | Default |
| --- | --- |
| `adamantium.compilerPath` | `""` (discover automatically) |
| `adamantium.defaultBuildMode` | `"dev"` (`"release"` also supported) |
| `adamantium.enableDiagnostics` | `true` (automatic saved-source checks) |
| `adamantium.enableCompletion` | `true` |
| `adamantium.enableHover` | `true` |
| `adamantium.debugger` | `"auto"` (`lldb`, `cppdbg`, `cppvsdbg`) |
| `adamantium.debuggerPath` | `""` (optional GDB/LLDB MI executable for Microsoft C/C++) |

Saved-project checks are debounced by 400 ms and canceled when superseded. Dirty project buffers prevent compiling stale disk sources. Revision guards prevent delayed save/file-change notifications from publishing stale diagnostics. Checks/builds/test invocations have a two-minute timeout; document formatting has a 30-second timeout. Captured compiler output is bounded. Work is asynchronous and the language server runs outside the extension host.

## Install and develop

Development requires Node.js 20+ and npm:

```sh
npm ci
npm test
npm run lint
npm run package
code --install-extension adamantium-0.2.0.vsix
```

Or use **Extensions: Install from VSIX…**. Press F5 in this extension folder to compile/bundle and open a development host. `npm run bundle` produces self-contained `dist/extension.js` and `dist/server/main.js`. No separate npm installation is required by extension users.

For another LSP editor, launch:

```sh
node /absolute/path/to/adamantium-vscode/dist/server/main.js --stdio
```

It supports standard completion, hover, definition, references, prepare-rename/rename, symbols, formatting and push diagnostics. Supply initialization options for compiler execution:

```json
{
  "allowCompilerExecution": true,
  "compilerPath": "/absolute/path/to/adamantium",
  "settings": { "enableDiagnostics": true }
}
```

Compiler execution defaults to disabled for standalone clients until explicitly allowed. Other editors may supply per-document settings through `workspace/configuration`. Without a configured compiler path, the standalone server uses `adamantium` from PATH; VS Code additionally supplies workspace discovery.

## Architecture and verification

- `src/server/`: protocol wiring, shared language features, scope/import-aware source workspace and compiler diagnostics scheduling.
- `src/compiler/`: executable discovery, asynchronous process trees, commands and isolated native formatting.
- `src/testing/`: compiler test discovery, queued Test Explorer execution and structured result summaries.
- `src/debug/`: verified debug builds and native adapter configuration.
- `src/core.ts`, `src/language.ts`, `src/stdlib.json`: compiler-derived lexical and language data.

`npm test` covers real IPC/stdin-stdout LSP processes, compiler checks/builds/runs/formatting, passing/failing tests, native debug builds, cross-file references/rename, scope capture, symlink boundaries, Unicode diagnostics, cancellation and TextMate/Oniguruma tokenization. Set `ADAMANTIUM_COMPILER` to override the default sibling debug compiler for integration tests. `npm run lint` enforces strict TypeScript and unused-code checks. Some restricted execution sandboxes block Node stdio pipes; run protocol tests outside such a sandbox instead of disabling those tests.

`test/host.cjs` runs in real VS Code against an isolated disposable project. Its first two source lines must define `twice(value:int)` and `main` calling `twice(21)`. Add `code/tests.ad` with `works` (passing) and `fails` (failing) tests; configure the compiler path. It verifies editor commands, diagnostic publication, Test Explorer results and, when CodeLLDB is installed, an actual generated-C debug stack. It rewrites that temporary project. It writes `host-results.json` into that disposable project.

Regenerate signatures with `npm run compile && node scripts/extract-stdlib.cjs`. Regenerate runtime license notices with `node scripts/third-party-notices.cjs`.

## Boundaries

References/rename follow lexical binding identity, explicit public project imports and qualified module calls. They exclude comments, strings and unresolved member accesses. Inferred members, enum variants, package APIs, overloads and generic specialization require a compiler semantic API. Method and entry-point renames are rejected rather than applying incomplete edits. Rename checks are deliberately conservative around overlapping scopes and imported names. Project navigation is limited to 10,000 source files and rejects module symlinks escaping `code/`.

Compiler diagnostics apply to saved modules reachable from `code/main.ad`; unsaved text is used for language features and document formatting. Standard signatures reflect this compiler checkout. Windows/macOS and the native Select Compiler dialog need manual validation. Marketplace publication requires ownership of the configured publisher identifier.

GPL-3.0-only; see LICENSE. Bundled runtime licenses are in THIRD_PARTY_NOTICES.md. Integration uses Microsoft's [LSP libraries](https://github.com/microsoft/vscode-languageserver-node), [Testing API](https://code.visualstudio.com/api/extension-guides/testing) and [debugger API](https://code.visualstudio.com/api/extension-guides/debugger-extension).
