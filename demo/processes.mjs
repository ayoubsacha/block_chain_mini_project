import { spawn } from "node:child_process";

export function start(executable, args, { cwd, env, onLine } = {}) {
  const child = spawn(executable, args, { cwd, env, windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
  const output = [];
  for (const stream of [child.stdout, child.stderr]) {
    stream.setEncoding("utf8");
    let partial = "";
    stream.on("data", (data) => {
      const lines = (partial + data).split(/\r?\n/);
      partial = lines.pop();
      for (const line of lines) if (!onLine || onLine(line) !== false) output.push(line);
    });
    stream.on("end", () => {
      if (partial && (!onLine || onLine(partial) !== false)) output.push(partial);
    });
  }
  const done = new Promise((resolve, reject) => {
    child.once("error", reject);
    child.once("close", (code, signal) => resolve({ code, signal, output: output.join("\n") }));
  });
  // Also used for long-lived processes whose result is inspected after shutdown.
  done.catch(() => {});
  return { child, done, output };
}

export async function run(executable, args, options) {
  const result = await start(executable, args, options).done;
  if (result.code !== 0) {
    throw new Error("Commande en échec (" + (result.code ?? result.signal) + ")\n" + result.output.slice(-4000));
  }
  return result.output;
}

