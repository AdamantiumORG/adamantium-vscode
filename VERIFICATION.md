# Verification

Verified on Linux, 2026-12-11, with Node.js 26.13.1, VS Code 1.144.0 and the sibling Adamantium 0.1.0 compiler.

- Inspected CLI argument parsing, project manifests/module loading, lexer, parser, type checker, diagnostic renderer, native formatter, bundled standard modules, example project and valid/invalid language fixtures before implementation.
- Strict TypeScript compilation and unused-code lint checks pass.
- 15 automated tests pass: verified CLI arguments, warning/error parsing and Windows paths, lexical declarations and shadowing, public visibility, project discovery, numeric/string/import TextMate tokenization, asynchronous processes, missing executables, timeouts, split UTF-8 output, terminal-to-UTF-16 conversion, completion contexts and real compiler integration.
- Compiler integration checks the existing feature example (including W004), then checks/builds/builds release/runs/formats a temporary project. Invalid syntax and undefined values produce compiler errors with parsed source locations.
- 18 real VS Code host checks pass: activation/command registration, symbols, definitions, hover, local completion, check/build/release/version/format commands, interactive run exit, Problems publication, automatic save diagnostics and Unicode positions, module paths, standard imports, public local imports, type completion and the completion setting.
- A deliberately inverted release-mode branch fails the CLI test; restoring it passes. That experiment found and closed a missing normal-build mode assertion.
- `vsce package --no-dependencies --allow-missing-repository` produces the VSIX. esbuild bundles the display-width library; ZIP verification checks the compiled entrypoint, manifest, grammar, language configuration and all seven command contributions.
- Compiler source checkout remains clean. No Git commit was created.

Limits: native Select Compiler dialog interaction remains manual; Windows/macOS have not been tested. Lexical editor features and project formatting boundaries are documented in README.md. The new VSCE development dependency tree reports seven moderate npm advisories; compatible `npm audit fix` did not resolve them. Those packaging dependencies are excluded from the VSIX. Bundled third-party licenses are included.
