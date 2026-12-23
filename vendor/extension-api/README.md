# @tradeglotnpm/extension-api

Types, checks and a test host for [Glot Studio](https://studio-preview.tradeglot.com/) extensions, following the [Glot Extension API 1.0](https://github.com/tradeglot/glot-extension-api/blob/main/spec/extension-api-1.0.md).

```bash
npm install --save-dev @tradeglotnpm/extension-api
```

| Import                                 | What it has                                                                                     |
| -------------------------------------- | ----------------------------------------------------------------------------------------------- |
| `@tradeglotnpm/extension-api`          | `defineExtension`, the types of `activate(ctx)`, `LIMITS`, `THEME_TOKENS`. No dependencies      |
| `@tradeglotnpm/extension-api/manifest` | `checkManifest(tomlText)`, `checkTheme(colors)` and the JSON Schemas (Node and browsers)        |
| `@tradeglotnpm/extension-api/package`  | `checkPackage(folder)`: everything the registry checks (Node)                                   |
| `@tradeglotnpm/extension-api/testing`  | `testHost(manifest, data)`: runs your extension in a unit test under the manifest's permissions |

```ts
import { defineExtension } from "@tradeglotnpm/extension-api";

export default defineExtension({
  activate(ctx) {
    ctx.commands.register("hello", () => ctx.log("Hello from my extension"));
  },
});
```

Bundle your code into the one file `main` names, then check the folder:

```bash
npx esbuild src/index.ts --bundle --format=esm --outfile=dist/index.js
npx glot-extension check .
```

No extension can place, change or cancel orders, read broker accounts or credentials, or deploy a strategy: the API has no such call. Working examples: [glot-extension-samples](https://github.com/tradeglot/glot-extension-samples). License: Apache 2.0.
