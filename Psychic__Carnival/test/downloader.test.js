const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const {
  buildArgs,
  createAttempts,
  findDownloadedFile,
  isYouTubeUrl,
} = require("../src/downloader");

test("alternate clients are tried without cookies", () => {
  const attempts = createAttempts();
  assert.deepEqual(
    attempts.map(({ client }) => client),
    ["default", "ios", "tv", "android_vr"],
  );
});

test("download args never pass cookies to yt-dlp", () => {
  const args = buildArgs({
    url: "https://youtu.be/dQw4w9WgXcQ",
    operation: "audio",
    outputTemplate: "temp\\%(title)s.%(ext)s",
    attempt: { client: "android_vr" },
  });

  assert.ok(!args.includes("--cookies"));
  assert.ok(args.includes("bestaudio/best"));
  assert.ok(args.includes("192K"));
  assert.ok(!args.includes("--user-agent"));
  assert.ok(args.includes("--js-runtimes"));
  assert.ok(args.includes("node"));
});

test("metadata args do not force a media format", () => {
  const args = buildArgs({
    url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
    operation: "metadata",
    attempt: { cookieFile: null, client: "default" },
  });

  assert.ok(args.includes("--dump-single-json"));
  assert.ok(!args.includes("--format"));
});

test("YouTube URL validation rejects non-YouTube hosts and embedded credentials", () => {
  assert.equal(isYouTubeUrl("https://www.youtube.com/watch?v=dQw4w9WgXcQ"), true);
  assert.equal(isYouTubeUrl("https://youtu.be/dQw4w9WgXcQ"), true);
  assert.equal(isYouTubeUrl("https://example.com/watch?v=dQw4w9WgXcQ"), false);
  assert.equal(isYouTubeUrl("https://user:pass@youtube.com/watch?v=dQw4w9WgXcQ"), false);
});

test("download output is found in its work directory when yt-dlp output is not a usable path", (context) => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "download-engine-test-"));
  context.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const sourcePath = path.join(directory, "source.webm");
  const audioPath = path.join(directory, "converted.mp3");
  fs.writeFileSync(sourcePath, "audio source");
  fs.writeFileSync(audioPath, "converted audio");

  assert.equal(findDownloadedFile(directory, "audio", "yt-dlp status output"), audioPath);
});

test("download output selection prefers the merged video file", (context) => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "download-engine-test-"));
  context.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const audioPath = path.join(directory, "audio.m4a");
  const videoPath = path.join(directory, "merged.mp4");
  fs.writeFileSync(audioPath, "audio");
  fs.writeFileSync(videoPath, "video");

  assert.equal(findDownloadedFile(directory, "video", ""), videoPath);
});
