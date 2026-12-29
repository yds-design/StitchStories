# StitchStories (Next.js + Remotion)

Local TypeScript / React / Next.js replica of `city_video_maker.ipynb` — joins sequential 9:16 video clips, overlays animated title badges, pipe-split (`|`) screen captions, optional per-scene voiceovers, and looped background music into `final_video.mp4`.

> **Bug fixed from the original Colab notebook:** the notebook accidentally used `row["title"]` instead of `row["captions"]` for the bottom screen captions. This app defaults to `captions` (Hinglish) and also lets you switch to `voice_text_hindi` (Devanagari) or `title` from the UI/CLI.

## Folder Convention (same as Google Drive)

Put your assets inside `content/<FOLDER_NAME>/` (e.g. `content/Mumbai/` — your `captions.csv` is already placed there):

- `captions.csv` (`scene,title,captions,voice_text_hindi`)
- `clip01.mp4`, `clip02.mp4`, ... (`clip{NN}.*`)
- `voice01.m4a`, `voice02.m4a`, ... *(optional; missing voice scenes stay silent)*
- `music.mp3` *(optional; looped at 10% volume across the full video)*

## Run the Web Studio

```powershell
npm run dev
```

Open `http://localhost:3000`, drop your clips/voices into the upload area (or copy them straight into `content/Mumbai/`), preview live in 9:16, and click **Render final_video.mp4**.

## Render from CLI (matches Colab "Runtime → Run all")

```powershell
npm run render -- --folder Mumbai
```

Optional flags:

- `--slow-mo 1.25` (default `1.25`, matches `setpts=1.25*PTS` / `atempo=0.8`; use `--slow-mo 1.0` for normal speed)
- `--caption-column captions` (`captions` | `voice_text_hindi` | `title`)
- `--music-volume 0.1` (`0`–`1`, default `0.10`)
- `--concurrency 2` (default `2`, comfortable for 16 GB RAM)
- `--out out/Mumbai/final_video.mp4`

## Output

Rendered MP4 is saved to `out/<FOLDER_NAME>/final_video.mp4` (1080×1920, 30 fps, H.264 `yuv420p`, AAC audio).
