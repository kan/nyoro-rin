// Starts the local development servers (AGENTS.md 「ローカルでの開発サーバー」,
// kan/game docs/GAME_GUIDE.md「ローカルの開発」): the kan-game.app ID platform
// (kan/game's wrangler dev) and the game (vite). The screen and the Worker
// (the API) are both served by vite through @cloudflare/vite-plugin, so there
// is no /api proxy. The ID platform takes free ports, so another project's
// wrangler dev cannot collide. The API reaches it through the dev registry,
// which links the `ID` service binding to the running kan/game Worker.
//
// Under `roji run`, vite listens on the port roji chose and both Workers
// accept the URL roji assigned as an origin. Without roji the screen keeps
// 5173 and fails if that is taken: the Workers accept only the origins they
// were given.
import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { createServer } from "node:net";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/** `count` distinct free ports: all are held until every one is chosen. */
async function freePorts(count) {
  const servers = await Promise.all(
    Array.from(
      { length: count },
      () =>
        new Promise((resolve, reject) => {
          const server = createServer();
          server.once("error", reject);
          server.listen(0, "127.0.0.1", () => resolve(server));
        }),
    ),
  );
  const ports = servers.map((server) => String(server.address().port));
  await Promise.all(
    servers.map((server) => new Promise((resolve) => server.close(resolve))),
  );
  return ports;
}

/** One variable of a .dev.vars file, unquoted. */
function devVar(file, name) {
  for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)$/);
    if (match?.[1] !== name) continue;
    const value = match[2].trim();
    return /^(['"]).*\1$/.test(value) ? value.slice(1, -1) : value;
  }
  return undefined;
}

// kan/game beside this repository, unless KAN_GAME_DIR says otherwise.
const gameDir = resolve(
  process.env.KAN_GAME_DIR ??
    fileURLToPath(new URL("../../game", import.meta.url)),
);
const gameVars = resolve(gameDir, ".dev.vars");
const publicKeys = existsSync(gameVars)
  ? devVar(gameVars, "ID_PUBLIC_KEYS")
  : undefined;
if (!publicKeys) {
  console.error(
    `kan/game is needed at ${gameDir} with its local key: run \`npm install\`, \`npm run generate-key -- --dev-vars\` and \`npx wrangler d1 migrations apply DB --local\` there (see its README), or set KAN_GAME_DIR.`,
  );
  process.exit(1);
}

// The ID platform's port, and a devtools port for each Worker.
const [gamePort, apiInspector, gameInspector] = await freePorts(3);
const rojiUrl = process.env.ROJI_URL;
const screenPort = (rojiUrl && process.env.PORT) || "5173";
const screenOrigins = [
  ...(rojiUrl ? [new URL(rojiUrl).origin] : []),
  `http://localhost:${screenPort}`,
].join(",");
const portal = `http://localhost:${gamePort}`;

// npm puts .cmd shims on the PATH on Windows; those need a shell.
const shell = process.platform === "win32";

// One dev registry for both processes: vite-plugin's default
// (~/.config/cloudflare/dev-registry/v5) differs from wrangler dev's, and `ID`
// would then fail with `Worker "kan-game-local" not found`. The path is the
// one kan/game docs/GAME_GUIDE.md「ローカルの開発」 settles on (wrangler's
// default on Linux; elsewhere wrangler's default differs, but both processes
// get this value anyway).
const registryEnv = {
  ...process.env,
  CLOUDFLARE_DEV_REGISTRY_PATH: join(
    homedir(),
    ".config",
    ".wrangler",
    "registry",
  ),
};

// The vars the API's Worker gets under vite, as JSON in NYORO_DEV_VARS
// (vite.config.ts devVars). It checks the ID cookie with kan/game's local
// public key.
const apiVars = {
  ID_PUBLIC_KEYS: publicKeys,
  ALLOWED_ORIGINS: screenOrigins,
  // The key of the daily seeds (DESIGN.md 25.2). A fixed local-only value:
  // local daily boards need no secret, and the deployed key is never here.
  DAILY_SEED_SECRET: "nyoro-local-daily-secret",
};
// The daily notice (DESIGN.md 25.8) stays off locally unless a key pair is
// given in the environment (scripts/generate-vapid-keys.ts).
for (const name of ["VAPID_PUBLIC_KEY", "VAPID_PRIVATE_KEY"])
  if (process.env[name]) apiVars[name] = process.env[name];

// The ID platform takes requests from the screen (through the API) and serves
// its own portal pages.
const gameArgs = [
  "dev",
  "--port",
  gamePort,
  "--inspector-port",
  gameInspector,
  "--var",
  `ALLOWED_ORIGINS:${screenOrigins}`,
  "--var",
  `PORTAL_ORIGIN:${portal}`,
];

const children = [
  // Only one process may read the keyboard: two readers would split the key
  // presses, so it is this repository's vite.
  spawn("wrangler", gameArgs, {
    cwd: gameDir,
    stdio: ["ignore", "inherit", "inherit"],
    shell,
    env: registryEnv,
  }),
  // A moved port would be an origin the Workers reject, so fail instead.
  spawn("vite", ["--port", screenPort, "--strictPort"], {
    stdio: "inherit",
    shell,
    env: {
      ...registryEnv,
      NYORO_DEV_VARS: JSON.stringify(apiVars),
      NYORO_INSPECTOR_PORT: apiInspector,
      VITE_KAN_GAME_PORTAL: portal,
    },
  }),
];

let stopping = false;
function stop(code) {
  if (stopping) return;
  stopping = true;
  process.exitCode = code;
  for (const child of children) child.kill("SIGTERM");
  // A server that ignores SIGTERM must not keep its port.
  setTimeout(() => {
    for (const child of children) child.kill("SIGKILL");
  }, 5000).unref();
}

for (const child of children) {
  child.once("error", (error) => {
    console.error(error);
    stop(1);
  });
  // No server alone is a working app.
  child.once("exit", (code) => stop(code ?? 1));
}
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => stop(0));
