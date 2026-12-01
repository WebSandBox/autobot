import { execFile as nodeExecFile } from "node:child_process";
import { promisify } from "node:util";
import { chmod, mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve, isAbsolute } from "node:path";
import { randomUUID } from "node:crypto";

const execFile = promisify(nodeExecFile);
const REF = /^[A-Za-z0-9][A-Za-z0-9._/-]{0,99}$/;
const REPO = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;

function safePatchPaths(patch) {
  const paths = [];
  for (const line of patch.split("\n")) {
    if (!line.startsWith("+++ ") && !line.startsWith("--- ")) continue;
    const raw = line.slice(4).split("\t")[0];
    if (raw === "/dev/null") continue;
    const value = raw.replace(/^[ab]\//, "");
    if (!value || value.includes("\\") || isAbsolute(value) || value.split("/").some(part => !part || part === "." || part === ".." || part === ".git" || part.startsWith(".env"))) {
      throw new Error("Patch contains an unsafe path.");
    }
    paths.push(value);
  }
  if (!paths.length) throw new Error("Patch contains no file paths.");
  return [...new Set(paths)];
}

export class IsolatedRepositoryWorkspace {
  constructor({
    root = process.env.AGENT_WORKSPACE_ROOT || join(tmpdir(), "agent-autorun-workspaces"),
    allowedRepositories = (process.env.AGENT_ALLOWED_REPOSITORIES || "").split(",").map(x => x.trim()).filter(Boolean),
    image = process.env.AGENT_SANDBOX_IMAGE || "agent-autorun-sandbox:node22",
    enabled = process.env.AGENT_SANDBOX_ENABLED === "true",
    clone = async (url, ref, destination) => execFile("git", ["clone", "--depth", "1", "--branch", ref, "--", url, destination], { timeout: 120000, maxBuffer: 1024 * 1024 }),
    execute = async (args, options = {}) => execFile("docker", args, { timeout: options.timeoutMs || 120000, maxBuffer: 1024 * 1024 })
  } = {}) {
    this.root = resolve(root);
    this.allowedRepositories = new Set(allowedRepositories);
    this.image = image;
    this.enabled = enabled;
    this.clone = clone;
    this.execute = execute;
  }

  async applyAndTest({ repository, ref = "main", patch, taskId }) {
    if (!this.enabled) throw new Error("Docker sandbox is disabled. Set AGENT_SANDBOX_ENABLED=true on the isolated staging host.");
    if (!REPO.test(repository || "") || !this.allowedRepositories.has(repository)) throw new Error("Repository is not in AGENT_ALLOWED_REPOSITORIES.");
    if (!REF.test(ref) || ref.includes("..") || ref.includes("//")) throw new Error("Repository ref is invalid.");
    if (typeof patch !== "string" || patch.length < 1 || patch.length > 1024 * 1024) throw new Error("Patch is empty or exceeds 1 MB.");
    const paths = safePatchPaths(patch);
    await mkdir(this.root, { recursive: true, mode: 0o700 });
    const workspace = await mkdtemp(join(this.root, "task-" + String(taskId || randomUUID()) + "-"));
    const patchFile = join(workspace, ".agent-approved.patch");
    const repoDir = join(workspace, "repo");
    try {
      await chmod(workspace, 0o711);
      await this.clone("https://github.com/" + repository + ".git", ref, repoDir);
      await execFile("chmod", ["-R", "a+rwX", repoDir], { timeout: 30000 });
      await writeFile(patchFile, patch, { encoding: "utf8", mode: 0o600 });
      await chmod(patchFile, 0o444);
      const dockerBase = [
        "run", "--rm", "--network=none", "--read-only",
        "--memory=512m", "--memory-swap=512m", "--cpus=1",
        "--pids-limit=96", "--ulimit", "nofile=1024:1024",
        "--cap-drop=ALL", "--security-opt=no-new-privileges",
        "--user=10001:10001",
        "--env", "GIT_CONFIG_COUNT=1", "--env", "GIT_CONFIG_KEY_0=safe.directory", "--env", "GIT_CONFIG_VALUE_0=/workspace",
        "--tmpfs", "/tmp:rw,noexec,nosuid,size=64m",
        "--mount", "type=bind,src=" + repoDir + ",dst=/workspace",
        "--mount", "type=bind,src=" + patchFile + ",dst=/tmp/approved.patch,readonly",
        "--workdir", "/workspace", this.image
      ];
      const apply = await this.execute([...dockerBase, "sh", "-lc", "git apply --check /tmp/approved.patch && git apply /tmp/approved.patch"], { timeoutMs: 30000 });
      let tests;
      try {
        tests = await this.execute([...dockerBase, "sh", "-lc", "if [ -f package.json ]; then npm test; else echo 'No supported npm test manifest found'; exit 2; fi"], { timeoutMs: 180000 });
      } catch (error) {
        tests = { stdout: error.stdout || "", stderr: error.stderr || error.message, code: error.code ?? 1 };
      }
      let diff;
      try {
        diff = await this.execute([...dockerBase, "sh", "-lc", "git add -N -- . && git diff --no-ext-diff --binary HEAD --"], { timeoutMs: 30000 });
      } catch (error) {
        throw new Error("Post-execution diff collection failed: " + (error.stderr || error.message));
      }
      return {
        repository, ref, paths,
        applied: true,
        testExitCode: tests.code ?? 0,
        testOutput: ((tests.stdout || "") + (tests.stderr || "")).slice(-24000),
        diff: (diff.stdout || "").slice(0, 256000),
        applyOutput: ((apply.stdout || "") + (apply.stderr || "")).slice(-4000)
      };
    } finally {
      await rm(workspace, { recursive: true, force: true });
    }
  }
}

export { safePatchPaths };
