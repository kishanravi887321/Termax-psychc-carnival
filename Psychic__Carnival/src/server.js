require("dotenv").config();

const crypto = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { execFile } = require("node:child_process");
const { promisify } = require("node:util");
const archiver = require("archiver");
const express = require("express");
const { rateLimit } = require("express-rate-limit");
const {
  downloadMedia,
  getVideoInfo,
  isYouTubeUrl,
} = require("./downloader");

const execFileAsync = promisify(execFile);
const app = express();
const port = Number(process.env.PORT || 53781);
const host = process.env.HOST || "127.0.0.1";
const apiKey = process.env.API_KEY || "";
const maxMp3Duration = 45 * 60;

app.disable("x-powered-by");
app.use(express.json({ limit: "16kb" }));

const downloadLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 60,
  standardHeaders: "draft-7",
  legacyHeaders: false,
});

app.get("/health", (_request, response) => {
  response.json({ status: "ok" });
});

app.get("/youtube/info", downloadLimiter, async (request, response, next) => {
  const url = request.query.url;
  if (typeof url !== "string" || url.length > 2048 || !isYouTubeUrl(url)) {
    return response.status(400).json({ error: "A valid YouTube URL is required." });
  }

  try {
    return response.json(await getVideoInfo(url));
  } catch (error) {
    return next(error);
  }
});

function authorize(request, response) {
  if (!apiKey) {
    response.status(500).json({ error: "Set API_KEY in the environment before using download routes." });
    return false;
  }

  const suppliedKey = request.body && request.body.api_key;
  if (typeof suppliedKey !== "string") {
    response.status(401).json({ error: "Unauthorized" });
    return false;
  }

  const expected = Buffer.from(apiKey);
  const supplied = Buffer.from(suppliedKey);
  if (expected.length !== supplied.length || !crypto.timingSafeEqual(expected, supplied)) {
    response.status(401).json({ error: "Unauthorized" });
    return false;
  }
  return true;
}

function validateDownloadRequest(request, response) {
  const url = request.body && request.body.url;
  if (typeof url !== "string" || url.length > 2048 || !isYouTubeUrl(url)) {
    response.status(400).json({ error: "A valid YouTube URL is required." });
    return null;
  }
  return url;
}

function makeWorkDir(prefix) {
  return fs.promises.mkdtemp(path.join(os.tmpdir(), prefix));
}

function sendTemporaryFile(response, filePath, workDir, downloadName) {
  response.download(filePath, downloadName || path.basename(filePath), (error) => {
    fs.promises.rm(workDir, { recursive: true, force: true }).catch((cleanupError) => {
      console.error("[download-engine] temporary cleanup failed", cleanupError.message);
    });
    if (error && !response.headersSent) {
      response.status(500).json({ error: "Could not send the downloaded file." });
    }
  });
}

async function ensureFfmpeg() {
  try {
    await execFileAsync(process.env.FFMPEG_PATH || "ffmpeg", ["-version"], {
      windowsHide: true,
      maxBuffer: 1024 * 1024,
    });
  } catch {
    throw new Error("FFmpeg is unavailable. Install it and ensure it is in PATH or set FFMPEG_PATH.");
  }
}

app.post("/video/download", downloadLimiter, async (request, response, next) => {
  if (!authorize(request, response)) return;
  const url = validateDownloadRequest(request, response);
  if (!url) return;

  let workDir;
  try {
    await ensureFfmpeg();
    workDir = await makeWorkDir("psychic-video-");
    const videoPath = await downloadMedia(
      url,
      path.join(workDir, "%(title)s [%(id)s].%(ext)s"),
    );
    return sendTemporaryFile(response, videoPath, workDir);
  } catch (error) {
    if (workDir) await fs.promises.rm(workDir, { recursive: true, force: true });
    return next(error);
  }
});

app.post("/mp3", downloadLimiter, async (request, response, next) => {
  if (!authorize(request, response)) return;
  const url = validateDownloadRequest(request, response);
  if (!url) return;

  let workDir;
  try {
    await ensureFfmpeg();
    const metadata = await getVideoInfo(url);
    if (!Number.isFinite(metadata.duration) || metadata.duration <= 0) {
      return response.status(422).json({ error: "Could not determine video duration." });
    }
    if (metadata.duration >= maxMp3Duration) {
      return response.status(422).json({
        error: "Video exceeds the 45-minute MP3 download limit.",
        durationSeconds: metadata.duration,
        maximumDurationSeconds: maxMp3Duration,
      });
    }

    workDir = await makeWorkDir("psychic-mp3-");
    const audioPath = await downloadMedia(
      url,
      path.join(workDir, "%(title)s [%(id)s].%(ext)s"),
      "audio",
    );
    return sendTemporaryFile(response, audioPath, workDir);
  } catch (error) {
    if (workDir) await fs.promises.rm(workDir, { recursive: true, force: true });
    return next(error);
  }
});

app.post("/split", downloadLimiter, async (request, response, next) => {
  if (!authorize(request, response)) return;
  const url = validateDownloadRequest(request, response);
  if (!url) return;

  const interval = Number(request.body.interval);
  const baseName = request.body.base_name === undefined ? "clip" : request.body.base_name;
  if (!Number.isFinite(interval) || interval <= 0) {
    return response.status(400).json({ error: "interval must be a positive number of seconds." });
  }
  if (typeof baseName !== "string" || !/^[a-zA-Z0-9_-]{1,80}$/.test(baseName)) {
    return response.status(400).json({ error: "base_name may contain only letters, numbers, underscores, and hyphens." });
  }

  let workDir;
  try {
    await ensureFfmpeg();
    const metadata = await getVideoInfo(url);
    if (!Number.isFinite(metadata.duration) || metadata.duration <= 0) {
      return response.status(422).json({ error: "Cannot determine video duration." });
    }
    if (metadata.duration > 3 * 60 * 60) {
      return response.status(400).json({ error: "Video duration exceeds the 3-hour server limit." });
    }

    workDir = await makeWorkDir("psychic-split-");
    const videoPath = await downloadMedia(
      url,
      path.join(workDir, "%(title)s [%(id)s].%(ext)s"),
    );
    const clipPaths = [];
    const clipCount = Math.ceil(metadata.duration / interval);
    for (let index = 0; index < clipCount; index += 1) {
      const start = index * interval;
      const end = Math.min((index + 1) * interval, metadata.duration);
      const clipPath = path.join(workDir, `${baseName}${index}.mp4`);
      await execFileAsync(process.env.FFMPEG_PATH || "ffmpeg", [
        "-y", "-ss", String(start), "-to", String(end), "-i", videoPath,
        "-c", "copy", clipPath,
      ], { windowsHide: true, maxBuffer: 5 * 1024 * 1024 });
      clipPaths.push(clipPath);
    }

    const zipPath = path.join(workDir, `${baseName}.zip`);
    await new Promise((resolve, reject) => {
      const output = fs.createWriteStream(zipPath);
      const archive = archiver("zip", { zlib: { level: 6 } });
      output.on("close", resolve);
      output.on("error", reject);
      archive.on("error", reject);
      archive.pipe(output);
      for (const clipPath of clipPaths) {
        archive.file(clipPath, { name: path.basename(clipPath) });
      }
      archive.finalize().catch(reject);
    });
    return sendTemporaryFile(response, zipPath, workDir);
  } catch (error) {
    if (workDir) await fs.promises.rm(workDir, { recursive: true, force: true });
    return next(error);
  }
});

app.use((error, _request, response, _next) => {
  console.error("[download-engine] request failed", error.message);
  if (response.headersSent) return;
  response.status(502).json({ error: error.message || "Download failed." });
});

app.listen(port, host, () => {
  console.log(`[download-engine] listening on http://${host}:${port}`);
});
