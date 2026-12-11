import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import * as io from "@actions/io";

export async function setupDockerAuth(host: string, basicAuth: string) {
  const dockerConfig = path.join(os.homedir(), ".docker", "config.json");
  await injectDockerAuthIntoFile(dockerConfig, {host, basicAuth});
}

export async function setupHelmAuth(host: string, basicAuth: string) {
  const helmConfig = path.join(os.homedir(), ".config", "helm", "registry", "config.json");
  await injectDockerAuthIntoFile(helmConfig, {host, basicAuth});
}

async function injectDockerAuthIntoFile(file: string, auth: {host: string; basicAuth: string}): Promise<void> {
  await io.mkdirP(path.dirname(file));
  const dockerConfig = await tryReadJsonFile(file);
  await writeJsonFile(file, injectDockerAuth(dockerConfig, auth));
}

type DockerConfig = {auths?: Record<string, unknown>; [key: string]: unknown};

export function injectDockerAuth(
  previousFile: unknown,
  auth: {
    host: string;
    basicAuth: string;
  },
): DockerConfig {
  const config: DockerConfig =
    previousFile && typeof previousFile === "object" && !Array.isArray(previousFile)
      ? (previousFile as DockerConfig)
      : {};
  config.auths = config.auths || {};
  config.auths[auth.host] = {auth: auth.basicAuth};
  return config;
}

async function tryReadJsonFile(file: string): Promise<unknown> {
  const content = (await tryReadFile(file)).trim();
  if (!content) {
    return null;
  }
  return JSON.parse(content);
}

async function tryReadFile(file: string): Promise<string> {
  try {
    return await fs.readFile(file, {encoding: "utf8"});
  } catch {
    return "";
  }
}

function writeJsonFile(file: string, data: unknown): Promise<void> {
  return fs.writeFile(file, JSON.stringify(data, null, 2));
}
