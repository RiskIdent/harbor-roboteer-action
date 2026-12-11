import * as core from "@actions/core";
import {setupDockerAuth, setupHelmAuth} from "./util/auth-setup";
import {createRobotAccount, deleteRobotAccount, testRegistryLogin} from "./util/roboteer";
import {addCleanupState, getCleanupStates, isPost} from "./util/state-helpers";

interface Inputs {
  url: string;
  roboteerUrl: string;
  robotName: string;
  setupDockerAuth: boolean;
  setupHelmAuth: boolean;
  audience: string;
}

function getInput(): Inputs {
  const url = core.getInput("url", {required: true});
  return {
    url: url,
    roboteerUrl: core.getInput("roboteer-url") || url,
    robotName: core.getInput("robot-name") || "",
    setupDockerAuth: core.getBooleanInput("setup-docker-auth"),
    setupHelmAuth: core.getBooleanInput("setup-helm-auth"),
    audience: core.getInput("audience") || "roboteer",
  };
}

async function main() {
  const input = getInput();
  const githubToken = await core.getIDToken(input.audience);

  const payload = JSON.parse(Buffer.from(githubToken.split(".")[1], "base64").toString());
  await core.group("GitHub OIDC JWT claims", async () => console.log(payload));

  try {
    const resp = await createRobotAccount({
      jwt: githubToken,
      robotName: input.robotName,
      roboteerUrl: input.roboteerUrl,
    });

    core.setSecret(resp.robot.password);
    core.setSecret(resp.deleteToken);

    core.info(`Created robot account: '${resp.robot.username}' (id=${resp.robot.id})`);

    const basicAuth = Buffer.from(`${resp.robot.username}:${resp.robot.password}`).toString("base64");

    core.setOutput("username", resp.robot.username);
    core.setOutput("password", resp.robot.password);
    core.setOutput("robot-id", resp.robot.id);
    core.setOutput("auth", basicAuth);
    core.setOutput("delete-token", resp.deleteToken);

    addCleanupState({deleteToken: resp.deleteToken, robotId: resp.robot.id});

    if (input.setupDockerAuth || input.setupHelmAuth) {
      const hostname = new URL(input.url).hostname;
      if (input.setupDockerAuth) {
        core.info(`Adding auth for '${hostname}' to ~/.docker/config.json`);
        await setupDockerAuth(hostname, basicAuth);
      }
      if (input.setupHelmAuth) {
        core.info(`Adding auth for '${hostname}' to ~/.config/helm/registry/config.json`);
        await setupHelmAuth(hostname, basicAuth);
      }
      core.info(`Testing credentials against '${input.url}'`);
      await testRegistryLogin({
        url: input.url,
        username: resp.robot.username,
        password: resp.robot.password,
      });
    }
  } catch (e) {
    core.setFailed(`${e}`);
  }
}

async function cleanup() {
  const input = getInput();
  const cleanupStates = getCleanupStates();
  if (cleanupStates.length === 0) {
    core.info(`No robot accounts to clean up.`);
    return;
  }
  for (const state of cleanupStates) {
    try {
      await deleteRobotAccount({
        roboteerUrl: input.roboteerUrl,
        deleteToken: state.deleteToken,
        robotId: state.robotId,
      });
      core.info(`Cleaned up robot account id=${state.robotId}`);
    } catch (e) {
      core.setFailed(`Failed to delete robot account: ${e}`);
    }
  }
}

if (isPost) {
  cleanup().catch(e => core.setFailed(`${e}`));
} else {
  main().catch(e => core.setFailed(`${e}`));
}
