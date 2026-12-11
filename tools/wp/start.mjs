// npm run wp:start: PHP's built-in server for the test WordPress, 4 workers, on port 8881.
import { harness, startServer } from "./lib.mjs";

const pid = await startServer();
console.log(`Test WordPress at ${harness().url} (pid ${pid})`);
