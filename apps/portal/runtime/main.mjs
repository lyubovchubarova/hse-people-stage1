#!/usr/bin/env node
import { resolve } from "node:path";
import { startServer, seedDemo, initAdmin } from "./index.mjs";
const args = process.argv.slice(2);
const command = args[0] && !args[0].startsWith("-") ? args.shift() : "start";
const value = (flag, fallback) => {
  const index = args.indexOf(flag);
  return index >= 0 ? args[index + 1] : fallback;
};
const dataDir = resolve(
  value("--data-dir", process.env.PEOPLE_DATA_DIR || "var/people"),
);
try {
  if (command === "seed-demo") {
    console.log(
      JSON.stringify(
        await seedDemo({ dataDir, ifEmpty: args.includes("--if-empty") }),
      ),
    );
  } else if (command === "init-admin") {
    const password = process.env.PEOPLE_ADMIN_PASSWORD;
    if (!password)
      throw new Error("Set PEOPLE_ADMIN_PASSWORD without printing it");
    console.log(
      JSON.stringify(
        initAdmin({
          dataDir,
          email: value("--email", undefined),
          name: value("--name", "Администратор"),
          password,
        }),
      ),
    );
  } else if (command === "start") {
    const app = await startServer({
      dataDir,
      host: value("--host", process.env.PEOPLE_HOST || "127.0.0.1"),
      port: Number(value("--port", process.env.PEOPLE_PORT || 8782)),
      staticDir: resolve(
        value("--static-dir", process.env.PEOPLE_STATIC_DIR || "dist"),
      ),
      origin: process.env.PEOPLE_ORIGIN,
      logger: (event) => console.log(JSON.stringify(event)),
    });
    console.log(
      JSON.stringify({
        event: "started",
        url: app.url,
        authentication: "local-password-not-SSO",
      }),
    );
    for (const signal of ["SIGINT", "SIGTERM"])
      process.on(signal, () => app.close().then(() => process.exit(0)));
  } else throw new Error("Commands: start, seed-demo, init-admin");
} catch (error) {
  console.error(
    JSON.stringify({
      error: error.status ? error.message : "Runtime initialization failed",
    }),
  );
  process.exitCode = 1;
}
