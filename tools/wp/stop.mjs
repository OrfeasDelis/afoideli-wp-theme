// npm run wp:stop: stops the server wp:start started (its own process group, by the PID it wrote).
import { stopServer } from "./lib.mjs";

console.log((await stopServer()) ? "Test WordPress stopped" : "Test WordPress was not running");
