// Starts the local development servers (AGENTS.md 「ローカルでの開発サーバー」,
// kan/game docs/GAME_GUIDE.md「ローカルの開発」): the kan-game.app ID platform
// (kan/game's cf dev) and the game (vite). The screen and the Worker (the API)
// are both served by vite through @cloudflare/vite-plugin, so there is no /api
// proxy. The ID platform takes free ports, so another project's dev server
// cannot collide. The API reaches it through the dev registry,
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
import { parse } from "dotenv";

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

/**
 * The variables of a .dev.vars or .env file; none if there is no file. Read
 * with dotenv, as wrangler and vite-plugin read them (`export` prefixes,
 * `KEY: value`, a later line winning).
 */
function devVars(file) {
  return new Map(
    existsSync(file) ? Object.entries(parse(readFileSync(file))) : [],
  );
}

// kan/game beside this repository, unless KAN_GAME_DIR says otherwise.
const gameDir = resolve(
  process.env.KAN_GAME_DIR ??
    fileURLToPath(new URL("../../game", import.meta.url)),
);
const publicKeys = devVars(resolve(gameDir, ".dev.vars")).get("ID_PUBLIC_KEYS");
if (!publicKeys) {
  console.error(
    `kan/game is needed at ${gameDir} with its local key: run \`npm install\`, \`npm run generate-key -- --dev-vars\` and \`npm run db:migrate:local\` there (see its README), or set KAN_GAME_DIR.`,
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
// A CLOUDFLARE_ENV left in the shell would start this Worker with an env of
// its wrangler.jsonc, and vite would read that env's files too
// (kan/vegtab#135). kan/game gets `--mode local` besides.
delete registryEnv.CLOUDFLARE_ENV;

// The vars the API's Worker gets under vite, as JSON in NYORO_DEV_VARS
// (vite.config.ts devVars). It checks the ID cookie with kan/game's local
// public key.
const apiVars = {
  ID_PUBLIC_KEYS: publicKeys,
  ALLOWED_ORIGINS: screenOrigins,
};
// What vite gives the Worker besides (wrangler's getVarsForDev): .dev.vars
// alone if there is one, else .env and then .env.local, the later winning.
// CLOUDFLARE_ENV is kept from both processes (registryEnv), so the .<env>
// files are not read.
const ownPath = (name) => fileURLToPath(new URL(`../${name}`, import.meta.url));
const ownFiles = (
  existsSync(ownPath(".dev.vars")) ? [".dev.vars"] : [".env", ".env.local"]
).map((name) => ({ name, vars: devVars(ownPath(name)) }));
const ownVars = new Map(ownFiles.flatMap(({ vars }) => [...vars]));
// The key of the daily seeds (DESIGN.md 25.2). A fixed local-only value:
// local daily boards need no secret, and the deployed key is never here. A
// value in those files wins.
if (!ownVars.has("DAILY_SEED_SECRET"))
  apiVars.DAILY_SEED_SECRET = "nyoro-local-daily-secret";
else if (!ownVars.get("DAILY_SEED_SECRET")) {
  // vite would give the Worker the empty value, and every daily board would
  // answer 503 daily_unavailable.
  console.error(
    "DAILY_SEED_SECRET is empty in the file vite reads: set a value, or remove the line for a local one.",
  );
  process.exit(1);
}
// The daily notice (DESIGN.md 25.8) stays off locally unless a key pair is
// given in the environment (scripts/generate-vapid-keys.ts). vite takes from
// those files only the names wrangler.jsonc's top level declares and the ones
// passed here, so a key in a file alone is not used, and one also given here
// is a clash.
for (const name of ["VAPID_PUBLIC_KEY", "VAPID_PRIVATE_KEY"])
  if (process.env[name]) apiVars[name] = process.env[name];
// Under vite a value in those files beats the one passed here (unlike
// `wrangler dev --var`), so it would be used silently: roji's origin would be
// refused, or the cookie checked with another key. Whatever its value, as
// whether it matches would depend on how the servers were started.
const clashes = ownFiles.flatMap(({ name, vars }) =>
  Object.keys(apiVars)
    .filter((key) => vars.has(key))
    .map((key) => `${key} (${name})`),
);
if (clashes.length > 0) {
  console.error(
    `scripts/dev.mjs passes these itself, but vite would use the value in the file instead: ${clashes.join(", ")}. Remove them from the file.`,
  );
  process.exit(1);
}
// Without .dev.vars vite reads the process environment too: these names come
// through NYORO_DEV_VARS alone.
const viteEnv = { ...registryEnv };
for (const name of Object.keys(apiVars)) delete viteEnv[name];

// The ID platform takes requests from the screen (through the API) and serves
// its own portal pages. cf passes what follows `--` to wrangler dev.
const gameArgs = [
  "dev",
  "--mode",
  "local",
  "--",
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
  // presses, so it is this repository's vite. cf is kan/game's own: it is not
  // installed here.
  spawn(
    resolve(gameDir, "node_modules/.bin", shell ? "cf.cmd" : "cf"),
    gameArgs,
    {
      cwd: gameDir,
      stdio: ["ignore", "inherit", "inherit"],
      shell,
      env: registryEnv,
    },
  ),
  // A moved port would be an origin the Workers reject, so fail instead.
  spawn("vite", ["--port", screenPort, "--strictPort"], {
    stdio: "inherit",
    shell,
    env: {
      ...viteEnv,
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
