# Contributing

Thanks for your interest in contributing to the `simple_model` VSCode extension.

## Development workflow

All commands run from `packages/vscode/`:

```bash
cd packages/vscode
npm install
npm run compile         # bundles src/ into dist/extension.js via esbuild
npx tsc --noEmit        # type-check without emitting
npx vsce package --no-dependencies   # build the .vsix locally
```

## Testing the extension in VSCode

1. Open the `packages/vscode/` folder in VSCode.
2. Press **F5** to launch a new Extension Development Host window.
3. The new window has the extension loaded; open a `.json` file (or use the `JSON Model: New` command) to try it.

## Submitting changes

1. Fork the repo and create a feature branch from `master`.
2. Make your changes — keep the TypeScript build clean (`npx tsc --noEmit` must pass).
3. Run `npm run compile` to ensure `dist/` is up to date.
4. Open a pull request against `master`.

## Coding style

- TypeScript, 2-space indent, semicolons.
- Keep dependencies minimal — this extension ships with a tiny footprint.
- Don't commit `dist/`, `node_modules/`, or `*.vsix` (already gitignored).