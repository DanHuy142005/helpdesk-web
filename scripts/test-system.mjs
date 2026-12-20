// npm run test:system — every browser suite against a throw-away system.
import { spawn } from "node:child_process";
import { once } from "node:events";
import { startQaStack } from "./qa-stack.mjs";

const suites = ["system", "management", "policy", "auth"];
const stack = await startQaStack();
const failed = [];
try {
  for (const suite of suites) {
    const started = Date.now();
    const child = spawn(process.execPath, [`e2e/${suite}.mjs`], {
      stdio: "inherit",
      env: {
        ...process.env,
        E2E_ORIGIN: stack.origin,
        E2E_ACCOUNTS_FILE: stack.accountsFile,
        E2E_POLICY_QA: "1",
        TEST_DATABASE_URL: stack.databaseUrl,
      },
    });
    const [code] = await once(child, "exit");
    if (code !== 0) failed.push(suite);
    const seconds = Math.round((Date.now() - started) / 1000);
    console.log(`${code === 0 ? "PASS" : "FAIL"} ${suite} (${seconds}s)`);
  }
} finally {
  await stack.stop();
}
console.log(failed.length ? `Failed: ${failed.join(", ")}` : "All browser suites passed.");
process.exitCode = failed.length ? 1 : 0;
