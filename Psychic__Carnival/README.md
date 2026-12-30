# Psychic Carnival Download API

Standalone Node.js API for YouTube metadata, MP3, full-video, and split-clip
downloads. The media engine uses the `yt-dlp` and `ffmpeg` command-line tools.

## Requirements

- Node.js 20 or newer
- `yt-dlp` installed and available on `PATH` (or set `YT_DLP_PATH`)
- `ffmpeg` installed and available on `PATH` (or set `FFMPEG_PATH`)

## Windows startup (PowerShell)

```powershell
Set-Location "D:\MainPojects\Download_Engine_for_Termax\Psychic__Carnival"
npm install
notepad .env
npm start
```

Set `API_KEY` in `.env` to a long, private value before using download routes.
This service does not load or pass cookies to yt-dlp; its fallback attempts use
YouTube clients without cookies.

If `yt-dlp` is not installed:

```powershell
py -m pip install -U yt-dlp
```

Install FFmpeg separately and ensure `ffmpeg.exe` is on `PATH`, or set its
absolute path as `FFMPEG_PATH`.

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

The API listens on `127.0.0.1:8000` by default. Set `HOST=0.0.0.0` only when
you intentionally need remote access and have configured appropriate network
and API-key protections.

Run the focused tests with:

```powershell
npm test
```
