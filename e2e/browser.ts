// browser.ts: the one chromium a test file's drives share. harness.ts starts
// it with bun run, a process of its own because drive() blocks the test's:
// it prints the websocket endpoint the drives connect to, and closes the
// browser when its stdin ends, the test file's end or death.
import { chromium } from "playwright-core";

const server = await chromium.launchServer({
  executablePath: process.env.BURK_CHROME,
  headless: true,
  // the viewers' audio scenarios play from a script, with no click.
  args: ["--autoplay-policy=no-user-gesture-required"],
});
console.log(server.wsEndpoint());
await Bun.stdin.text();
await server.close();
process.exit(0);
