# @iwsdk/dev (preview)

**This is a preview. Commands and output can change in any version.** For apps you ship, use
[`@iwsdk/cli`](https://www.npmjs.com/package/@iwsdk/cli), the default command line of the Immersive Web SDK.

A small command line for coding agents. It creates an IWSDK app and runs it without a browser, on time that moves only when a
command moves it, so the same commands give the same result.

```sh
npx @iwsdk/dev@next create my-app
cd my-app
npx @iwsdk/dev clock advance 3s   # starts the app and runs it for 3 seconds
npx @iwsdk/dev check              # before you finish
```

To play the app yourself, run `npm run dev` and open the address it prints. `npx @iwsdk/dev help` lists the commands.

## Requirements

- Node 24
- Linux x64, Windows x64 or macOS on Apple silicon
- On Windows also the Microsoft Visual C++ Redistributable (x64); the command line tells you when it is missing

## Limits

- It runs only on the [Node runtime](https://iwsdk.dev/ai/node-runtime), which has WebGL 2 but no scene editor and no HTML layout.
- The app loads files only from its own dev server while it runs there. Put copies of other files in `public/`.
- It creates new apps. It does not change existing ones.
- The Node runtime is a development tool, not a sandbox. Run only code you trust.

## License

MIT
