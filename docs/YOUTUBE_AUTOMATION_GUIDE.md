# StitchStories × `@IndianTravelTots` — End-to-End YouTube Automation Guide

Complete step-by-step guide for creating, reviewing, uploading, scheduling, and tracking **9:16 Shorts** (and `16:9` videos) on **`@IndianTravelTots`** using **StitchStories** and a dedicated, isolated Google Cloud project (`stitchstories-yt-automation`).

---

## 1. Account & Architecture Map

Keep **UtilPOD**, **StitchStories dev**, and **YouTube uploads** strictly separated so nothing collides:

| Role | Account / Identifier | Purpose |
| --- | --- | --- |
| **UtilPOD (Do NOT touch for YT)** | `dailytoolbox-5d842` | Firebase project for UtilPOD — keep isolated from YouTube OAuth |
| **Antigravity IDE / Dev** | `vishalkrgupta@gmail.com` | Runs StitchStories, Remotion/FFmpeg assembly, and local scripts |
| **YouTube Cloud Project** | `stitchstories-yt-automation` | Dedicated, free GCP project hosting YouTube Data API v3 & Analytics API |
| **YouTube Channel & Uploads** | `indiantraveltots@gmail.com` (**`@IndianTravelTots`**) | Target channel for OAuth consent, uploads, scheduling, stats & comments |
| **Scheduling Timezone** | `Asia/Kolkata` (**IST, `+05:30`**) | Required ISO-8601 offset for every scheduled `publishAt` |

> **Optional 1-minute UtilPOD cleanup:** If `dailytoolbox-5d842` is still in **Testing**, fill `https://dailytoolbox-5d842.firebaseapp.com` (+ privacy link) under **Branding**, click **Save**, return to **Audience → Publish app → Confirm**, and remove `buzz.theglobal@gmail.com` from its Test users if not needed there.

---

## 2. Verified Workspace & Prerequisites (Already Done ✅)

Already installed & verified on this Windows machine:
- **Python:** `3.12.10`
- **FFmpeg & ffprobe:** `9.1` (gyan.dev) on `PATH`
- **Python YouTube Libraries:**
  - `google-api-python-client` `2.204.1`
  - `google-auth-oauthlib` `1.6.0`
  - `google-auth-httplib2` `0.4.4`
- **Security (`.gitignore` hardened):** ignores `credentials/`, `client_secret*.json`, `token.json`, `data/*.csv`, `content/`, `out/`, `raw_clips/`, `videos/`, `audio/`, `__pycache__/`, `*.pyc`, `config/.secrets.json`, `config/.master.key`.
- **Folders created:** `credentials/` (gitignored) and `data/`.

---

## 3. Google Cloud Project Setup (~5 Minutes — Manual)

1. Open [Google Cloud Console](https://console.cloud.google.com/).
2. Click the **project switcher** pill in the top-left bar (next to *Google Cloud*) → click **New Project**.
3. Set **Project name:** `stitchstories-yt-automation` → click **Create**.
4. Switch into **`stitchstories-yt-automation`** using the top-left project switcher *(confirm the pill reads `stitchstories-yt-automation`, **not** `DailyToolbox`)*.
5. Enable both required APIs:
   - Go to **☰ → APIs & Services → Library**.
   - Search **`YouTube Data API v3`** → click **Enable**.
   - Search **`YouTube Analytics API`** → click **Enable**.

---

## 4. Google Auth Platform / OAuth Consent Screen (~2 Minutes — Manual)

1. Go to **☰ → APIs & Services → OAuth consent screen** (opens **Google Auth Platform**).
2. Click **Get started**:
   - **App Information (Branding):**
     - **App name:** `StitchStories YouTube Studio`
     - **User support email:** pick your Google email
     - Click **Next**.
   - **Audience:**
     - Select **External** *(required for regular `@gmail.com` accounts)* → click **Next**.
   - **Contact Information:**
     - Enter `vishalkrgupta@gmail.com` (and optionally `indiantraveltots@gmail.com`) → click **Next**.
   - **Finish:**
     - Check **"I agree to the Google API Services: User Data Policy"** → click **Continue** → **Create**.
   - *Leave App logo, Home page, Privacy policy, and Terms **completely blank** — not needed in Testing mode!*
3. Add **`indiantraveltots@gmail.com`** as a **Test user** *(mandatory — prevents `403: access_denied`)*:
   - Left menu → **Audience** → confirm **Publishing status** is **Testing**.
   - Under **Test users**, click **+ Add users**.
   - Add **`indiantraveltots@gmail.com`** → **Save**.
4. Pre-select the 4 YouTube scopes:
   - Left menu → **Data Access** → **Add or remove scopes**.
   - Search `youtube` and check:
     - `https://www.googleapis.com/auth/youtube.upload` *(upload videos)*
     - `https://www.googleapis.com/auth/youtube.readonly` *(verify `@IndianTravelTots` & read channel info/stats)*
     - `https://www.googleapis.com/auth/youtube.force-ssl` *(thumbnails, metadata updates, approved comment replies)*
     - `https://www.googleapis.com/auth/yt-analytics.readonly` *(retention, views, watch time)*
   - Click **Update** → **Save**.

> **Note on Testing mode tokens:** Google Testing mode refresh tokens expire every **7 days** (you'll simply re-run sign-in once a week — takes 10 seconds). Only switch to **In production** later if you add a live home page & privacy policy URL.

---

## 5. Create Desktop OAuth Client & Save `client_secret.json` (~1 Minute — Manual)

1. In **Google Auth Platform**, click **Clients** *(or **APIs & Services → Credentials → + Create Credentials → OAuth client ID**)*.
2. **Application type:** **Desktop app**.
3. **Name:** `stitchstories-yt-desktop` → click **Create**.
4. Click **Download JSON**.
5. Rename the downloaded file to **`client_secret.json`** and move it to:
   ```text
   c:\Users\Vishal\Projects\FacelessYouTube\credentials\client_secret.json
   ```

### Non-Negotiable Security Rules
- **Never** paste `client_secret.json`, `token.json`, Client ID, or Client Secret into any chat prompt.
- **Never** commit `credentials/` (already excluded in `.gitignore`).
- Revoke access anytime via **`indiantraveltots@gmail.com` → Google Account → Security → Third-party connections**.

---

## 6. First-Time OAuth Sign-In (`@IndianTravelTots`) *(After P1 `yt_manager.py` Is Built)*

1. Run the verification command in PowerShell:
   ```powershell
   python scripts/yt_manager.py auth --verify
   ```
2. Your browser opens Google Sign-In:
   - **Select `indiantraveltots@gmail.com`** *(do **NOT** pick `vishalkrgupta@gmail.com` or `buzz.theglobal@gmail.com`)*.
   - Select the channel **`@IndianTravelTots`**.
   - If shown *"Google hasn't verified this app"*, click **Advanced → Go to StitchStories YouTube Studio (unsafe)** (expected for your own Testing-mode app).
   - Click **Continue / Allow**.
3. `credentials/token.json` is saved locally, and the script prints the authenticated channel title & handle and verifies it equals **`@IndianTravelTots`**.

---

## 7. Daily End-to-End Video Pipeline (StitchStories → `@IndianTravelTots`)

### Phase A — Create & Assemble Video (StitchStories — Already Live)
1. **PHASE 1 · Setup & Keys** (`/settings`):
   - Verify BYOK LLM keys (for story/prompt planning) & size caps (5 MB clip, max output MB).
   - Optional: upload `design.md` or pick active Canva-inspired style pack.
2. **PHASE 2 · Script, Ref & Plan** (`/create`):
   - Start a **New Project** (e.g., `Mumbai`, `Jaipur`, `PuneRain`).
   - Upload your **Primary Character Reference** (`character_ref.*`) + optional scene overrides.
   - Choose **Paste Script (₹0)** or **AI Prompt** → click **Analyze Ref & Generate Master Plan**.
   - Review the **Master Plan & Conflicts** (`Copy All Scene Prompts` for Veo/Kling/Runway/Gemini web — remember Veo API outputs expire in 2 days, so always save locally right away).
   - Drag-and-drop or click **Upload Video** per scene → click any thumbnail to preview.
   - Click **Generate Free Audio (₹0)** (`edge-tts` Hindi/English) or **Upload Audio** per scene.
   - Save via **Save CSV & Scenes**.
3. **PHASE 3 · Studio & Render** (`/`):
   - Fine-tune sequence order, Auto Mix Canva captions/titles/motions, font sizes (60–250%), clip audio (`Mute` / `Duck` / `Keep`), and BG music volume.
   - Click **Reload Preview** → scrub full `9:16` preview → click **Render**.
   - Final MP4 outputs to: `out/<project>/final_video.mp4`.

### Phase B — Review, Metadata & Upload Gate (`P1` + `P2`)
Before ANY upload call executes:
1. Review `out/<project>/final_video.mp4` visually & confirm audio levels.
2. Prepare & verify metadata:
   - **Title:** `< 60 chars`, strong hook, Hindi/English match for `@IndianTravelTots`
   - **Description:** 3-second hook summary + credits + AI disclosure note if applicable
   - **Tags:** 5 targeted tags (e.g. `IndianTravelTots`, `KidsTravelIndia`, `MumbaiShorts`, etc.)
   - **Made for Kids (`selfDeclaredMadeForKids`):** **Explicitly choose `true` or `false` on every upload** *(COPPA compliance — note `true` disables comments & personalized ads; `false` is for parent/general-family travel content)*
   - **Privacy & Schedule:** `private` + ISO-8601 `publishAt` with **`+05:30` (IST)** (e.g., `2027-01-05T18:30:00+05:30`)
   - **Optional:** Thumbnail path & Playlist ID
3. Run a **dry run** first:
   ```powershell
   python scripts/yt_manager.py upload `
     --file "out/<project>/final_video.mp4" `
     --title "Your Hook Title" `
     --description "Your description..." `
     --tags "IndianTravelTots,KidsTravel,Shorts" `
     --made-for-kids true `
     --publish-at "2027-01-05T18:30:00+05:30" `
     --dry-run
   ```
4. Only after reviewing the dry-run summary, run without `--dry-run` and type **`YES`** at the interactive confirmation prompt.

### Phase C — Growth & Analytics Loop (`P3`)
- Export video/channel stats into `data/channel_stats.csv` using `videos.batchGetStats` (low quota cost).
- Review retention / views / CTR trends per story format & style pack.
- Draft comment replies (only if `selfDeclaredMadeForKids=false`) and approve each reply/title update individually.

---

## 8. API Quota & Safety Guardrails

| Operation / Rule | Limit / Detail | Guardrail |
| --- | --- | --- |
| **`videos.insert` (Uploads)** | **100 uploads/day** (dedicated bucket) | Verify `@IndianTravelTots` handle before upload |
| **`videos.batchGetStats`** | **10,000 calls/day** (up to 50 IDs/call) | Safe for regular CSV audits |
| **Shared Quota Pool** | **10,000 units/day** | Used for thumbnails, playlists, comments, metadata edits |
| **Scheduled Publish** | `privacyStatus="private"` + `publishAt` | Always require explicit `+05:30` (IST) offset |
| **Channel Lock** | Hardcoded / asserted `@IndianTravelTots` | Script aborts if OAuth returns any other handle |
| **Human-in-the-Loop** | Mandatory confirmation | Explicit `"YES"` required for every write action |
| **COPPA Setting** | `selfDeclaredMadeForKids` | Never defaulted silently — required flag on every upload |

---

## 9. Copy-Paste IDE Master Prompt (`@IndianTravelTots`)

```text
You are my End-to-End YouTube Video Production & Automation Agent for StitchStories inside Google Antigravity IDE.

# Context & Accounts
- UtilPOD Firebase (DO NOT TOUCH): dailytoolbox-5d842
- Dedicated YouTube GCP Project: stitchstories-yt-automation
- IDE / Dev Account: vishalkrgupta@gmail.com
- Target YouTube Channel & Account: indiantraveltots@gmail.com (@IndianTravelTots)
- Credentials (local disk ONLY — NEVER print or ask me to paste): credentials/client_secret.json and credentials/token.json
- Timezone for scheduling: IST (Asia/Kolkata, +05:30)

# Strict Human-in-the-Loop Rules
1. ASK whenever any detail is missing or ambiguous (project folder, title, description, tags, thumbnail, IST publishAt date/time, playlist, or selfDeclaredMadeForKids). Never guess.
2. REQUIRE explicit confirmation ("YES" / "GO") before ANY YouTube write action: upload, schedule, thumbnail, playlist add, comment reply, or title/description edit.
3. Verify the authenticated OAuth channel handle is strictly @IndianTravelTots before any write call — abort otherwise.
4. Keep credentials/, token.json, client_secret*.json, data/*.csv, content/, and out/ gitignored.

# Phase 1: Create & Stitch (StitchStories Web App)
- Inputs live in content/<project>/ (character_ref.*, clip01..mp4, voice01..mp3, captions.csv, scenes.json).
- Final rendered 9:16 MP4 lives in out/<project>/final_video.mp4.

# Phase 2: Review, Upload & Growth (scripts/yt_manager.py)
1. Draft SEO title (<60 chars), 3-second hook summary, description, and 5 targeted tags for @IndianTravelTots.
2. Confirm selfDeclaredMadeForKids (true/false), privacyStatus, and exact IST (+05:30) publishAt time.
3. Run --dry-run first, wait for explicit "YES", then upload via scripts/yt_manager.py.
4. On request, export stats to data/channel_stats.csv and propose CTR title refreshes or draft comment replies.
```
