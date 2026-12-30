# Psychic Carnival Download API

Standalone Node.js API for YouTube metadata, MP3, full-video, and split-clip
downloads. The media engine uses the `yt-dlp` and `ffmpeg` command-line tools.

## Requirements

- Node.js 20 or newer
- Python 3 available for the isolated yt-dlp installation
- `ffmpeg` installed and available on `PATH` (or set `FFMPEG_PATH`)
- Node.js is also passed to yt-dlp as its JavaScript challenge runtime.

## Windows startup (PowerShell)

```powershell
Set-Location "D:\MainPojects\Download_Engine_for_Termax\Psychic__Carnival"
npm install
npm run update:ytdlp
notepad .env
npm start
```

Generate a random API key with:

```powershell
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

Put the generated 64-character value in `.env` as `API_KEY=...`. Keep `.env`
private; it is ignored by Git. The server refuses to start with a missing,
short, or placeholder API key. This service never loads or passes cookies to
yt-dlp.

## Termux security

- Keep `HOST=127.0.0.1` so only apps on the phone can connect.
- Set `PORT=53781` (or another available port) and use
  `http://127.0.0.1:53781` in Postman on the same phone.
- Generate the key in Termux with the same `node -e` command above, then set
  `API_KEY` in `.env`.
- Restrict the env file with `chmod 600 .env`.
- Do not set `ALLOW_REMOTE_ACCESS`. A non-loopback bind is refused unless that
  flag is explicitly set.
- Use Postman's save/download response action to choose the phone's destination;
  the server removes its temporary copy after sending it.

## Termux installation

In Termux, install Node, Python, and FFmpeg:

```sh
pkg update
pkg install nodejs python ffmpeg
cd ~/Psychic__Carnival
npm install
npm run update:ytdlp
```

`npm run update:ytdlp` creates a project-local `.venv` and installs the latest
yt-dlp there. The app detects and runs that copy directly, so you do **not**
need to activate the venv before starting Node:

```sh
npm start
```

When YouTube changes and yt-dlp needs an update, stop the server with Ctrl+C
and run `npm run update:ytdlp` again, then `npm start`. The update is a single
command and does not require manual venv activation.
The project venv takes priority over `YT_DLP_PATH`; that setting is only used
if the managed venv executable is unavailable.

On Windows, the same update command creates `.venv` using Python on PATH. If
Python is installed as a different command, set `PYTHON` to its executable
before running `npm run update:ytdlp`.

Install FFmpeg separately and ensure it is on `PATH`, or set its absolute path
as `FFMPEG_PATH`.

## API

- `GET /health`
- `GET /youtube/info?url=<youtube-url>`
- `POST /mp3`
- `POST /video/download`
- `POST /split`

Download endpoints require JSON including `api_key` and `url`:

```json
{
  "url": "https://www.youtube.com/watch?v=VIDEO_ID",
  "api_key": "the-value-configured-as-API_KEY"
}
```

`/split` additionally takes `interval` in seconds and optional `base_name`:

```json
{
  "url": "https://www.youtube.com/watch?v=VIDEO_ID",
  "api_key": "the-value-configured-as-API_KEY",
  "interval": 30,
  "base_name": "clip"
}
```

The API listens on `127.0.0.1:53781` by default. Requests are rate-limited to
10 per minute per client. Split requests are capped at 500 clips.

Remote access is disabled by default. Do not set `HOST=0.0.0.0` or
`ALLOW_REMOTE_ACCESS=true` unless you understand the network exposure and have
additional protections in place.

Run the focused tests with:

```powershell
npm test
```
