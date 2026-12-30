const fs = require("node:fs");
const path = require("node:path");
const { execFile } = require("node:child_process");
const { promisify } = require("node:util");

const execFileAsync = promisify(execFile);

function createAttempts() {
  return ["default", "ios", "tv", "android_vr"].map((client) => ({ client }));
}

function createYtDlpCommands({
  configuredPath = process.env.YT_DLP_PATH,
  prefix = process.env.PREFIX || process.env.TERMUX_PREFIX,
  projectRoot = path.resolve(__dirname, ".."),
  platform = process.platform,
} = {}) {
  const joinProjectPath = platform === "win32" ? path.win32.join : path.posix.join;
  const venvExecutable = platform === "win32"
    ? joinProjectPath(projectRoot, ".venv", "Scripts", "yt-dlp.exe")
    : joinProjectPath(projectRoot, ".venv", "bin", "yt-dlp");
  const commands = [{ executable: venvExecutable, prefixArgs: [] }];
  if (configuredPath && configuredPath !== venvExecutable) {
    commands.push({ executable: configuredPath, prefixArgs: [] });
  }

  const joinPrefixPath = prefix && /^[a-z]:[\\/]/i.test(prefix)
    ? path.win32.join
    : path.posix.join;
  if (prefix) {
    commands.push({
      executable: joinPrefixPath(prefix, "bin", "yt-dlp"),
      prefixArgs: [],
    });
  }
  commands.push({ executable: "yt-dlp", prefixArgs: [] });

  if (prefix) {
    commands.push({
      executable: joinPrefixPath(prefix, "bin", "python"),
      prefixArgs: ["-m", "yt_dlp"],
    });
  }
  commands.push(
    { executable: "python3", prefixArgs: ["-m", "yt_dlp"] },
    { executable: "python", prefixArgs: ["-m", "yt_dlp"] },
  );
  return commands;
}

function buildArgs({ url, operation, outputTemplate, attempt }) {
  const args = [
    "--no-warnings",
    "--no-playlist",
    "--retries",
    "10",
    "--sleep-requests",
    "2",
    "--sleep-interval",
    "1",
    "--js-runtimes",
    "node",
    "--remote-components",
    "ejs:github",
  ];

  if (attempt.client !== "default") {
    args.push("--extractor-args", `youtube:player_client=${attempt.client}`);
  }

  if (operation === "metadata") {
    args.push("--dump-single-json", "--skip-download");
  } else {
    args.push("--output", outputTemplate, "--print", "after_move:filepath");
    if (operation === "audio") {
      args.push(
        "--format",
        "bestaudio/best",
        "--extract-audio",
        "--audio-format",
        "mp3",
        "--audio-quality",
        "192K",
      );
    } else {
      args.push("--format", "bestvideo+bestaudio/best", "--merge-output-format", "mp4");
    }
  }

  args.push(url);
  return args;
}

async function runAttempt(args) {
  const commands = createYtDlpCommands();
  for (const command of commands) {
    try {
      return await execFileAsync(
        command.executable,
        [...command.prefixArgs, ...args],
        {
          encoding: "utf8",
          maxBuffer: 50 * 1024 * 1024,
          windowsHide: true,
        },
      );
    } catch (error) {
      if (error.code === "ENOENT") continue;
      const details = error.stderr || error.message || "yt-dlp failed.";
      throw new Error(details.trim());
    }
  }

  throw new Error(
    "yt-dlp was not found. In Termux run 'pkg install yt-dlp' or set YT_DLP_PATH to the result of 'command -v yt-dlp'.",
  );
}

async function withFallback(url, operation, outputTemplate) {
  let lastError;
  const attempts = createAttempts();

  for (const [index, attempt] of attempts.entries()) {
    console.log("[download-engine] yt-dlp attempt", {
      operation,
      attempt: index + 1,
      uses_cookies: false,
    });
    const args = buildArgs({ url, operation, outputTemplate, attempt });
    try {
      const result = await runAttempt(args);
      console.log("[download-engine] yt-dlp attempt succeeded", {
        operation,
        attempt: index + 1,
        uses_cookies: false,
      });
      return result;
    } catch (error) {
      lastError = error;
      const message = error.message.toLowerCase();
      const reason = /\b403\b/.test(message)
        ? "HTTP 403 Forbidden"
        : message.includes("requested format is not available")
          ? "requested format unavailable"
          : message.includes("javascript runtime")
            ? "JavaScript runtime unavailable"
          : message.includes("sign in") || message.includes("cookies")
            ? "YouTube requires sign-in or rejected cookies"
            : "yt-dlp attempt failed";
      const detail = error.message
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean)
        .pop()
        ?.slice(0, 300);
      console.warn("[download-engine] yt-dlp attempt failed", {
        operation,
        attempt: index + 1,
        uses_cookies: false,
        reason,
        detail,
      });
    }
  }

  throw lastError || new Error("yt-dlp could not process this URL.");
}

async function getVideoInfo(url) {
  const { stdout } = await withFallback(url, "metadata");
  try {
    return JSON.parse(stdout);
  } catch {
    throw new Error("yt-dlp returned invalid video metadata.");
  }
}

function findDownloadedFile(outputDirectory, operation, printedPath) {
  const directory = path.resolve(outputDirectory);
  const expectedExtensions =
    operation === "audio"
      ? [".mp3"]
      : [".mp4", ".mkv", ".webm", ".mov", ".m4v"];
  const printed = printedPath.trim().split(/\r?\n/).filter(Boolean).pop();

  if (printed) {
    const resolvedPrintedPath = path.resolve(printed);
    const relativePath = path.relative(directory, resolvedPrintedPath);
    if (
      relativePath &&
      !relativePath.startsWith(`..${path.sep}`) &&
      relativePath !== ".." &&
      !path.isAbsolute(relativePath) &&
      fs.existsSync(resolvedPrintedPath) &&
      fs.statSync(resolvedPrintedPath).isFile() &&
      expectedExtensions.includes(path.extname(resolvedPrintedPath).toLowerCase())
    ) {
      return resolvedPrintedPath;
    }
  }

  const files = fs.readdirSync(directory, { withFileTypes: true })
    .filter((entry) => entry.isFile() && !/\.(part|ytdl)$/i.test(entry.name))
    .map((entry) => path.join(directory, entry.name));
  return expectedExtensions
    .map((extension) => files.find((file) => path.extname(file).toLowerCase() === extension))
    .find(Boolean) || null;
}

async function downloadMedia(url, outputTemplate, operation = "video") {
  const { stdout } = await withFallback(url, operation, outputTemplate);
  const outputDirectory = path.dirname(outputTemplate);
  const downloadedPath = findDownloadedFile(outputDirectory, operation, stdout);
  if (!downloadedPath) {
    const expectedType = operation === "audio" ? "MP3" : "video";
    throw new Error(`yt-dlp finished but no ${expectedType} file was found in its output folder.`);
  }
  return downloadedPath;
}

function isYouTubeUrl(value) {
  try {
    const parsed = new URL(value);
    const host = parsed.hostname.toLowerCase().replace(/\.$/, "");
    return (
      ["http:", "https:"].includes(parsed.protocol) &&
      !parsed.username &&
      !parsed.password &&
      (host === "youtu.be" ||
        host === "youtube.com" ||
        host.endsWith(".youtube.com") ||
        host === "youtube-nocookie.com" ||
        host.endsWith(".youtube-nocookie.com"))
    );
  } catch {
    return false;
  }
}

module.exports = {
  buildArgs,
  createAttempts,
  createYtDlpCommands,
  downloadMedia,
  findDownloadedFile,
  getVideoInfo,
  isYouTubeUrl,
};
