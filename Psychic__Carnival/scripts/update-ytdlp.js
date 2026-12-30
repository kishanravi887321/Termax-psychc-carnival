const fs = require("node:fs");
const path = require("node:path");
const { execFile } = require("node:child_process");
const { promisify } = require("node:util");

const execFileAsync = promisify(execFile);
const projectRoot = path.resolve(__dirname, "..");
const windows = process.platform === "win32";
const environmentPython = windows
  ? path.join(projectRoot, ".venv", "Scripts", "python.exe")
  : path.join(projectRoot, ".venv", "bin", "python");

async function run(executable, args) {
  try {
    const { stdout, stderr } = await execFileAsync(executable, args, {
      cwd: projectRoot,
      encoding: "utf8",
      maxBuffer: 5 * 1024 * 1024,
      windowsHide: true,
    });
    if (stdout) process.stdout.write(stdout);
    if (stderr) process.stderr.write(stderr);
  } catch (error) {
    if (error.code === "ENOENT") {
      throw new Error(`Could not run ${executable}. Install Python and ensure it is available.`);
    }
    if (error.stdout) process.stdout.write(error.stdout);
    if (error.stderr) process.stderr.write(error.stderr);
    throw new Error(`${executable} failed with exit code ${error.code ?? "unknown"}.`);
  }
}

async function main() {
  if (!fs.existsSync(environmentPython)) {
    await run(process.env.PYTHON || (windows ? "python" : "python3"), [
      "-m",
      "venv",
      path.join(projectRoot, ".venv"),
    ]);
  }
  await run(environmentPython, ["-m", "pip", "install", "--upgrade", "yt-dlp"]);
}

main().catch((error) => {
  console.error(`[download-engine] yt-dlp update failed: ${error.message}`);
  process.exitCode = 1;
});
