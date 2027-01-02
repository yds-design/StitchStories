#!/usr/bin/env python3
"""
StitchStories YouTube Automation Bridge (Approval-Gated)
--------------------------------------------------------
Safe, local CLI wrapper for YouTube Data API v3 & YouTube Analytics API.

Strict guardrails built in:
  1. Channel handle lock — aborts if authenticated channel != @IndianTravelTots
     (override explicitly with --expected-handle only if intended).
  2. IST (+05:30) scheduling validator — rejects naive or past publishAt values
     and enforces privacyStatus="private" for scheduled uploads.
  3. Explicit COPPA flag — --made-for-kids (true|false) is required on every upload.
  4. Human-in-the-loop — every write operation requires typing exact "YES".
     Use --dry-run to inspect the full payload and quota estimate with zero API writes.
  5. Zero secret leakage — never prints client_secret.json, token.json, or tokens.
  6. Local quota ledger — records daily uploads & shared units in data/yt_quota_log.json.

Usage examples:
  python scripts/yt_manager.py auth --verify
  python scripts/yt_manager.py quota
  python scripts/yt_manager.py stats --max-videos 50
  python scripts/yt_manager.py upload --file "out/Mumbai/final_video.mp4" ^
      --title "Mumbai Rainy Walk" --description "Short story..." ^
      --tags "IndianTravelTots,Mumbai,Shorts" --made-for-kids true ^
      --publish-at "2027-01-05T18:30:00+05:30" --dry-run
"""

from __future__ import annotations

import argparse
import csv
import json
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

# Force UTF-8 output safely on Windows consoles
if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
if hasattr(sys.stderr, "reconfigure"):
    sys.stderr.reconfigure(encoding="utf-8", errors="replace")

ROOT_DIR = Path(__file__).resolve().parent.parent
CREDENTIALS_DIR = ROOT_DIR / "credentials"
CLIENT_SECRET_PATH = CREDENTIALS_DIR / "client_secret.json"
TOKEN_PATH = CREDENTIALS_DIR / "token.json"
DATA_DIR = ROOT_DIR / "data"
STATS_CSV_PATH = DATA_DIR / "channel_stats.csv"
QUOTA_LOG_PATH = DATA_DIR / "yt_quota_log.json"

DEFAULT_EXPECTED_HANDLE = "@IndianTravelTots"
IST = timezone(timedelta(hours=5, minutes=30))

SCOPES = [
    "https://www.googleapis.com/auth/youtube.upload",
    "https://www.googleapis.com/auth/youtube.readonly",
    "https://www.googleapis.com/auth/youtube.force-ssl",
    "https://www.googleapis.com/auth/yt-analytics.readonly",
]

# Conservative daily quota ceilings for operational awareness
DAILY_UPLOAD_CAP = 100
DAILY_SHARED_UNIT_CAP = 10_000


def normalize_handle(raw: str | None) -> str:
    val = (raw or "").strip()
    if not val:
        return ""
    if not val.startswith("@"):
        val = f"@{val}"
    return val.lower()


def parse_bool_flag(value: str) -> bool:
    norm = value.strip().lower()
    if norm in ("true", "yes", "1"):
        return True
    if norm in ("false", "no", "0"):
        return False
    raise argparse.ArgumentTypeError("Must be 'true' or 'false'.")


def validate_publish_at(raw: str, allow_any_tz: bool = False) -> str:
    """Validate ISO-8601 publishAt timestamp and require IST (+05:30) by default."""
    text = raw.strip()
    try:
        dt = datetime.fromisoformat(text.replace("Z", "+00:00"))
    except ValueError as exc:
        raise SystemExit(
            f"[ERROR] Invalid --publish-at timestamp '{raw}'. "
            "Use ISO-8601 with IST offset, e.g. 2027-01-05T18:30:00+05:30"
        ) from exc

    if dt.tzinfo is None:
        raise SystemExit(
            f"[ERROR] --publish-at '{raw}' is missing a timezone offset. "
            "Append +05:30 for IST (e.g. 2027-01-05T18:30:00+05:30)."
        )

    offset = dt.utcoffset()
    if not allow_any_tz and offset != timedelta(hours=5, minutes=30):
        raise SystemExit(
            f"[ERROR] --publish-at '{raw}' is not in IST (+05:30). "
            "Use +05:30 or pass --allow-any-tz explicitly."
        )

    now_ist = datetime.now(IST)
    if dt <= now_ist + timedelta(minutes=2):
        raise SystemExit(
            f"[ERROR] --publish-at '{dt.isoformat()}' must be at least 2 minutes in the future "
            f"(current IST: {now_ist.strftime('%Y-%m-%d %H:%M:%S+05:30')})."
        )

    return dt.astimezone(IST).isoformat()


def load_quota_ledger() -> dict[str, Any]:
    today = datetime.now(IST).strftime("%Y-%m-%d")
    if QUOTA_LOG_PATH.exists():
        try:
            data = json.loads(QUOTA_LOG_PATH.read_text(encoding="utf-8"))
            if isinstance(data, dict):
                data.setdefault(today, {"uploads": 0, "shared_units": 0, "events": []})
                return data
        except Exception:
            pass
    return {today: {"uploads": 0, "shared_units": 0, "events": []}}


def record_quota(action: str, uploads: int = 0, shared_units: int = 0, note: str = "") -> None:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    today = datetime.now(IST).strftime("%Y-%m-%d")
    ledger = load_quota_ledger()
    bucket = ledger.setdefault(today, {"uploads": 0, "shared_units": 0, "events": []})
    bucket["uploads"] = int(bucket.get("uploads", 0)) + uploads
    bucket["shared_units"] = int(bucket.get("shared_units", 0)) + shared_units
    bucket.setdefault("events", []).append(
        {
            "ts_ist": datetime.now(IST).isoformat(timespec="seconds"),
            "action": action,
            "uploads": uploads,
            "shared_units": shared_units,
            "note": note,
        }
    )
    # Keep only last 30 days to keep file tiny
    if len(ledger) > 30:
        for old_key in sorted(ledger.keys())[:-30]:
            ledger.pop(old_key, None)
    QUOTA_LOG_PATH.write_text(json.dumps(ledger, indent=2), encoding="utf-8")


def confirm_write(prompt_label: str) -> None:
    """Strict human-in-the-loop gate: requires exact uppercase YES."""
    print(f"\n[APPROVAL REQUIRED] {prompt_label}")
    answer = input("Type YES (exact) to proceed, anything else to abort: ").strip()
    if answer != "YES":
        print("[ABORTED] Confirmation not received — zero YouTube write calls executed.")
        raise SystemExit(0)


def build_youtube_client(interactive_if_missing: bool = False):
    """Load/refresh OAuth token cleanly without ever printing secret contents."""
    from google.auth.transport.requests import Request
    from google.oauth2.credentials import Credentials
    from google_auth_oauthlib.flow import InstalledAppFlow
    from googleapiclient.discovery import build

    creds = None
    if TOKEN_PATH.exists():
        creds = Credentials.from_authorized_user_file(str(TOKEN_PATH), SCOPES)

    if creds and creds.expired and creds.refresh_token:
        creds.refresh(Request())
        CREDENTIALS_DIR.mkdir(parents=True, exist_ok=True)
        TOKEN_PATH.write_text(creds.to_json(), encoding="utf-8")
    elif not creds or not creds.valid:
        if not interactive_if_missing:
            raise SystemExit(
                "[ERROR] Valid OAuth token not found at credentials/token.json. "
                "Run first-time sign-in: python scripts/yt_manager.py auth --verify"
            )
        if not CLIENT_SECRET_PATH.exists():
            raise SystemExit(
                "[ERROR] Missing credentials/client_secret.json. "
                "Download your Desktop OAuth client JSON from stitchstories-yt-automation "
                "and save it locally at credentials/client_secret.json."
            )
        print("[AUTH] Opening browser for OAuth sign-in...")
        print("[AUTH] IMPORTANT: Select indiantraveltots@gmail.com -> @IndianTravelTots")
        flow = InstalledAppFlow.from_client_secrets_file(str(CLIENT_SECRET_PATH), SCOPES)
        creds = flow.run_local_server(port=0, prompt="select_account")
        CREDENTIALS_DIR.mkdir(parents=True, exist_ok=True)
        TOKEN_PATH.write_text(creds.to_json(), encoding="utf-8")
        print("[AUTH] Saved local token at credentials/token.json (gitignored).")

    return build("youtube", "v3", credentials=creds)


def verify_channel_handle(youtube, expected_handle: str) -> dict[str, Any]:
    """Assert authenticated YouTube channel matches expected handle exactly."""
    resp = youtube.channels().list(part="snippet,statistics,contentDetails", mine=True).execute()
    record_quota("channels.list", shared_units=1, note="verify channel handle")

    items = resp.get("items") or []
    if not items:
        raise SystemExit(
            "[ERROR] No YouTube channel found on the authenticated Google account. "
            "Sign in with indiantraveltots@gmail.com and select @IndianTravelTots."
        )

    channel = items[0]
    snippet = channel.get("snippet") or {}
    stats = channel.get("statistics") or {}
    actual_handle = snippet.get("customUrl") or ""
    title = snippet.get("title") or "(untitled)"
    ch_id = channel.get("id") or ""

    expected_norm = normalize_handle(expected_handle)
    actual_norm = normalize_handle(actual_handle)

    if expected_norm and actual_norm != expected_norm:
        raise SystemExit(
            f"[CHANNEL LOCK BLOCKED] Authenticated channel is '{title}' "
            f"({actual_handle or 'no handle'}, id={ch_id}), "
            f"but expected '{expected_handle}'.\n"
            "Delete credentials/token.json and re-run auth --verify with indiantraveltots@gmail.com."
        )

    return {
        "id": ch_id,
        "title": title,
        "handle": actual_handle or expected_handle,
        "subscribers": stats.get("subscriberCount", "hidden"),
        "videos": stats.get("videoCount", "0"),
        "views": stats.get("viewCount", "0"),
        "uploads_playlist_id": (
            (channel.get("contentDetails") or {})
            .get("relatedPlaylists", {})
            .get("uploads", "")
        ),
    }


def cmd_auth(args: argparse.Namespace) -> None:
    if not CLIENT_SECRET_PATH.exists():
        raise SystemExit(
            "[ERROR] Missing credentials/client_secret.json. Save it locally first."
        )
    if args.reauth and TOKEN_PATH.exists():
        TOKEN_PATH.unlink()
        print("[AUTH] Cleared old credentials/token.json for fresh sign-in.")

    youtube = build_youtube_client(interactive_if_missing=True)
    if args.verify:
        info = verify_channel_handle(youtube, args.expected_handle)
        print("\n[OK] Channel lock verified!")
        print(f"  Channel : {info['title']} ({info['handle']})")
        print(f"  ID      : {info['id']}")
        print(f"  Videos  : {info['videos']}  |  Views: {info['views']}  |  Subscribers: {info['subscribers']}")
        print("  Token   : credentials/token.json (present, contents hidden)")
    else:
        print("[OK] OAuth token ready at credentials/token.json.")


def cmd_quota(_args: argparse.Namespace) -> None:
    today = datetime.now(IST).strftime("%Y-%m-%d")
    ledger = load_quota_ledger()
    bucket = ledger.get(today, {"uploads": 0, "shared_units": 0, "events": []})
    print(f"=== Local YouTube Quota Ledger ({today} IST) ===")
    print(f"  Uploads      : {bucket.get('uploads', 0)} / {DAILY_UPLOAD_CAP}")
    print(f"  Shared units : {bucket.get('shared_units', 0)} / {DAILY_SHARED_UNIT_CAP}")
    events = bucket.get("events") or []
    if events:
        print("\n  Recent events:")
        for ev in events[-8:]:
            print(
                f"    - {ev.get('ts_ist')} | {ev.get('action')} "
                f"(+{ev.get('uploads', 0)} up, +{ev.get('shared_units', 0)} units) {ev.get('note', '')}"
            )
    else:
        print("\n  No API calls logged today yet.")


def cmd_stats(args: argparse.Namespace) -> None:
    youtube = build_youtube_client(interactive_if_missing=False)
    info = verify_channel_handle(youtube, args.expected_handle)
    uploads_pid = info["uploads_playlist_id"]
    if not uploads_pid:
        raise SystemExit("[ERROR] Could not resolve uploads playlist for channel.")

    max_videos = max(1, min(500, args.max_videos))
    video_ids: list[str] = []
    page_token: str | None = None

    while len(video_ids) < max_videos:
        batch_size = min(50, max_videos - len(video_ids))
        pl_resp = (
            youtube.playlistItems()
            .list(
                part="contentDetails",
                playlistId=uploads_pid,
                maxResults=batch_size,
                pageToken=page_token,
            )
            .execute()
        )
        record_quota("playlistItems.list", shared_units=1, note=f"batch={batch_size}")
        for item in pl_resp.get("items") or []:
            vid = (item.get("contentDetails") or {}).get("videoId")
            if vid:
                video_ids.append(vid)
        page_token = pl_resp.get("nextPageToken")
        if not page_token:
            break

    rows: list[dict[str, Any]] = []
    for i in range(0, len(video_ids), 50):
        chunk = video_ids[i : i + 50]
        v_resp = (
            youtube.videos()
            .list(part="snippet,statistics,status,contentDetails", id=",".join(chunk))
            .execute()
        )
        record_quota("videos.list", shared_units=1, note=f"ids={len(chunk)}")
        for v in v_resp.get("items") or []:
            sn = v.get("snippet") or {}
            st = v.get("statistics") or {}
            stt = v.get("status") or {}
            cd = v.get("contentDetails") or {}
            rows.append(
                {
                    "video_id": v.get("id", ""),
                    "title": sn.get("title", ""),
                    "published_at": sn.get("publishedAt", ""),
                    "privacy_status": stt.get("privacyStatus", ""),
                    "made_for_kids": stt.get("selfDeclaredMadeForKids", ""),
                    "duration": cd.get("duration", ""),
                    "views": st.get("viewCount", 0),
                    "likes": st.get("likeCount", 0),
                    "comments": st.get("commentCount", 0),
                }
            )

    DATA_DIR.mkdir(parents=True, exist_ok=True)
    fieldnames = [
        "video_id",
        "title",
        "published_at",
        "privacy_status",
        "made_for_kids",
        "duration",
        "views",
        "likes",
        "comments",
    ]
    with STATS_CSV_PATH.open("w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=fieldnames)
        writer.writeheader()
        writer.writerows(rows)

    print(f"[OK] Exported {len(rows)} video(s) from {info['handle']} -> {STATS_CSV_PATH}")


def cmd_upload(args: argparse.Namespace) -> None:
    video_path = Path(args.file).expanduser()
    if not video_path.exists() or not video_path.is_file():
        raise SystemExit(f"[ERROR] Video file not found: {video_path}")
    size_bytes = video_path.stat().st_size
    if size_bytes == 0:
        raise SystemExit(f"[ERROR] Video file is empty (0 bytes): {video_path}")
    size_mb = size_bytes / (1024 * 1024)

    title = args.title.strip()
    if not title:
        raise SystemExit("[ERROR] --title cannot be empty.")
    if len(title) > 100:
        raise SystemExit(f"[ERROR] --title exceeds YouTube's 100-char limit ({len(title)} chars).")

    description = args.description.strip()
    if len(description) > 5000:
        raise SystemExit(f"[ERROR] --description exceeds 5000 chars ({len(description)} chars).")

    tags = [t.strip() for t in (args.tags or "").split(",") if t.strip()]
    if len(tags) > 15:
        raise SystemExit(f"[ERROR] Too many tags ({len(tags)}). Keep <= 15 (5 targeted recommended).")

    publish_at_ist: str | None = None
    privacy = args.privacy
    if args.publish_at:
        publish_at_ist = validate_publish_at(args.publish_at, allow_any_tz=args.allow_any_tz)
        if privacy != "private":
            print("[INFO] Scheduled uploads require privacyStatus='private' — overriding automatically.")
        privacy = "private"

    thumb_path: Path | None = None
    if args.thumbnail:
        thumb_path = Path(args.thumbnail).expanduser()
        if not thumb_path.exists() or not thumb_path.is_file():
            raise SystemExit(f"[ERROR] Thumbnail file not found: {thumb_path}")

    est_shared = (50 if thumb_path else 0) + (50 if args.playlist_id else 0) + 1

    print("\n=== YouTube Upload Summary ===")
    print(f"  Target Handle : {args.expected_handle}")
    print(f"  File          : {video_path.resolve()} ({size_mb:.2f} MB)")
    print(f"  Title         : {title} ({len(title)}/100 chars)")
    if len(title) > 60:
        print("  [WARN] Title is over 60 chars — consider shortening for mobile/Shorts readability.")
    print(f"  Description   : {len(description)} chars")
    print(f"  Tags ({len(tags)})      : {', '.join(tags) if tags else '(none)'}")
    print(f"  Category ID   : {args.category_id}")
    print(f"  Made for Kids : {args.made_for_kids} (selfDeclaredMadeForKids)")
    print(f"  Privacy       : {privacy}")
    if publish_at_ist:
        print(f"  Schedule (IST): {publish_at_ist}")
    if thumb_path:
        print(f"  Thumbnail     : {thumb_path.resolve()}")
    if args.playlist_id:
        print(f"  Playlist ID   : {args.playlist_id}")
    print(f"  Est. Quota    : 1 upload slot + ~{est_shared} shared units")
    print(f"  Mode          : {'DRY-RUN (no API call)' if args.dry_run else 'LIVE UPLOAD (approval required)'}")

    if args.dry_run:
        print("\n[DRY-RUN COMPLETE] Payload validated cleanly. Remove --dry-run when ready to upload.")
        return

    youtube = build_youtube_client(interactive_if_missing=False)
    info = verify_channel_handle(youtube, args.expected_handle)
    print(f"\n[VERIFIED] Signed in as: {info['title']} ({info['handle']}, id={info['id']})")

    confirm_write(
        f"Upload '{title}' ({size_mb:.2f} MB) as '{privacy}'"
        + (f" scheduled for {publish_at_ist}" if publish_at_ist else "")
        + f" to {info['handle']}?"
    )

    from googleapiclient.http import MediaFileUpload

    body: dict[str, Any] = {
        "snippet": {
            "title": title,
            "description": description,
            "tags": tags,
            "categoryId": args.category_id,
            "defaultLanguage": args.language,
        },
        "status": {
            "privacyStatus": privacy,
            "selfDeclaredMadeForKids": args.made_for_kids,
        },
    }
    if publish_at_ist:
        body["status"]["publishAt"] = publish_at_ist

    media = MediaFileUpload(
        str(video_path),
        mimetype="video/mp4",
        chunksize=8 * 1024 * 1024,
        resumable=True,
    )
    request = youtube.videos().insert(
        part="snippet,status",
        body=body,
        media_body=media,
    )

    response = None
    while response is None:
        status, response = request.next_chunk()
        if status:
            print(f"  Uploading... {int(status.progress() * 100)}%")

    video_id = response["id"]
    record_quota("videos.insert", uploads=1, note=f"video_id={video_id}")
    print(f"\n[UPLOADED] https://youtu.be/{video_id}")

    if thumb_path:
        thumb_media = MediaFileUpload(str(thumb_path))
        youtube.thumbnails().set(videoId=video_id, media_body=thumb_media).execute()
        record_quota("thumbnails.set", shared_units=50, note=f"video_id={video_id}")
        print(f"[OK] Thumbnail attached: {thumb_path.name}")

    if args.playlist_id:
        youtube.playlistItems().insert(
            part="snippet",
            body={
                "snippet": {
                    "playlistId": args.playlist_id,
                    "resourceId": {"kind": "youtube#video", "videoId": video_id},
                }
            },
        ).execute()
        record_quota("playlistItems.insert", shared_units=50, note=f"playlist={args.playlist_id}")
        print(f"[OK] Added to playlist: {args.playlist_id}")


def cmd_comments(args: argparse.Namespace) -> None:
    """List recent comment threads on the channel (read-only)."""
    youtube = build_youtube_client(interactive_if_missing=False)
    info = verify_channel_handle(youtube, args.expected_handle)
    max_threads = max(1, min(100, args.max_threads))

    try:
        resp = (
            youtube.commentThreads()
            .list(
                part="snippet,replies",
                allThreadsRelatedToChannelId=info["id"],
                maxResults=max_threads,
                order="time",
                textFormat="plainText",
            )
            .execute()
        )
        record_quota("commentThreads.list", shared_units=1, note=f"max={max_threads}")
    except Exception as exc:
        msg = str(exc)
        if "commentsDisabled" in msg or "disabled comments" in msg.lower():
            if args.json:
                print(json.dumps({"channel": info["handle"], "commentsDisabled": True, "threads": []}))
            else:
                print(f"[INFO] Comments are disabled for {info['handle']} (common on Made-for-Kids videos).")
            return
        raise

    threads: list[dict[str, Any]] = []
    for item in resp.get("items") or []:
        sn = item.get("snippet") or {}
        top = (sn.get("topLevelComment") or {}).get("snippet") or {}
        top_id = (sn.get("topLevelComment") or {}).get("id") or item.get("id", "")
        reply_count = int(sn.get("totalReplyCount", 0) or 0)
        replies_list = [
            {
                "id": r.get("id", ""),
                "author": (r.get("snippet") or {}).get("authorDisplayName", ""),
                "text": (r.get("snippet") or {}).get("textDisplay", ""),
                "published_at": (r.get("snippet") or {}).get("publishedAt", ""),
            }
            for r in ((item.get("replies") or {}).get("comments") or [])
        ]
        threads.append(
            {
                "thread_id": item.get("id", ""),
                "parent_id": top_id,
                "video_id": sn.get("videoId", ""),
                "author": top.get("authorDisplayName", "Viewer"),
                "text": top.get("textDisplay", ""),
                "like_count": int(top.get("likeCount", 0) or 0),
                "published_at": top.get("publishedAt", ""),
                "reply_count": reply_count,
                "replies": replies_list,
            }
        )

    if args.json:
        print(json.dumps({"channel": info["handle"], "commentsDisabled": False, "threads": threads}, ensure_ascii=False))
        return

    print(f"=== Recent Comments on {info['handle']} ({len(threads)} thread(s)) ===")
    if not threads:
        print("  No comments found yet.")
        return
    for t in threads:
        status = f"{t['reply_count']} repl." if t["reply_count"] else "unanswered"
        print(f"  - [{status}] {t['author']} on {t['video_id']}: {t['text'][:120]} (parent={t['parent_id']})")


def cmd_reply_comment(args: argparse.Namespace) -> None:
    """Reply to a top-level YouTube comment (approval-gated)."""
    parent_id = args.parent_id.strip()
    text = args.text.strip()
    if not parent_id:
        raise SystemExit("[ERROR] --parent-id is required.")
    if not text:
        raise SystemExit("[ERROR] --text cannot be empty.")
    if len(text) > 1000:
        raise SystemExit(f"[ERROR] Reply too long ({len(text)} chars, keep <= 1000).")

    print("\n=== YouTube Comment Reply Summary ===")
    print(f"  Target Handle : {args.expected_handle}")
    print(f"  Parent ID     : {parent_id}")
    print(f"  Reply Text    : {text}")
    print("  Est. Quota    : 50 shared units")
    print(f"  Mode          : {'DRY-RUN (no API call)' if args.dry_run else 'LIVE REPLY (approval required)'}")

    if args.dry_run:
        print("\n[DRY-RUN COMPLETE] Reply payload validated cleanly.")
        return

    youtube = build_youtube_client(interactive_if_missing=False)
    info = verify_channel_handle(youtube, args.expected_handle)
    confirm_write(f"Post reply to comment {parent_id} as {info['handle']}?")

    resp = (
        youtube.comments()
        .insert(
            part="snippet",
            body={"snippet": {"parentId": parent_id, "textOriginal": text}},
        )
        .execute()
    )
    record_quota("comments.insert", shared_units=50, note=f"parent={parent_id}")
    print(f"[OK] Reply posted! comment_id={resp.get('id', '')}")


def cmd_update_title(args: argparse.Namespace) -> None:
    """Update a video's title (and optional description) while preserving all other snippet fields."""
    video_id = args.video_id.strip()
    new_title = args.title.strip()
    if not video_id:
        raise SystemExit("[ERROR] --video-id is required.")
    if not new_title:
        raise SystemExit("[ERROR] --title cannot be empty.")
    if len(new_title) > 100:
        raise SystemExit(f"[ERROR] Title exceeds 100 chars ({len(new_title)}).")

    if args.dry_run:
        print("\n=== YouTube CTR Title Update Summary ===")
        print(f"  Target Handle : {args.expected_handle}")
        print(f"  Video ID      : {video_id}")
        print(f"  New Title     : {new_title} ({len(new_title)}/100 chars)")
        if len(new_title) > 60:
            print("  [WARN] Title is over 60 chars — consider shortening for mobile CTR.")
        if args.description is not None:
            print(f"  New Desc Len  : {len(args.description)} chars")
        print("  Est. Quota    : 51 shared units (1 read + 50 update)")
        print("  Mode          : DRY-RUN (no API call)")
        print("\n[DRY-RUN COMPLETE] Title update validated cleanly.")
        return

    youtube = build_youtube_client(interactive_if_missing=False)
    info = verify_channel_handle(youtube, args.expected_handle)

    existing_resp = youtube.videos().list(part="snippet", id=video_id).execute()
    record_quota("videos.list", shared_units=1, note=f"pre-update id={video_id}")
    items = existing_resp.get("items") or []
    if not items:
        raise SystemExit(f"[ERROR] Video ID '{video_id}' not found on {info['handle']}.")

    snippet = dict(items[0].get("snippet") or {})
    if snippet.get("channelId") and snippet.get("channelId") != info["id"]:
        raise SystemExit(
            f"[CHANNEL LOCK BLOCKED] Video '{video_id}' does not belong to {info['handle']}."
        )

    old_title = snippet.get("title", "")
    print("\n=== YouTube CTR Title Update Summary ===")
    print(f"  Channel   : {info['title']} ({info['handle']})")
    print(f"  Video ID  : {video_id} (https://youtu.be/{video_id})")
    print(f"  Old Title : {old_title}")
    print(f"  New Title : {new_title} ({len(new_title)}/100 chars)")
    if len(new_title) > 60:
        print("  [WARN] Title is over 60 chars — consider shortening for mobile CTR.")

    confirm_write(f"Update title for {video_id} on {info['handle']}?")

    snippet["title"] = new_title
    if args.description is not None:
        snippet["description"] = args.description
    if "categoryId" not in snippet or not snippet["categoryId"]:
        snippet["categoryId"] = "22"

    youtube.videos().update(part="snippet", body={"id": video_id, "snippet": snippet}).execute()
    record_quota("videos.update", shared_units=50, note=f"title update id={video_id}")
    print(f"[OK] Updated title on https://youtu.be/{video_id}")


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description="StitchStories YouTube Automation Bridge (locked to @IndianTravelTots)"
    )
    sub = parser.add_subparsers(dest="command", required=True)

    p_auth = sub.add_parser("auth", help="Run first-time OAuth sign-in & verify channel lock")
    p_auth.add_argument("--verify", action="store_true", help="Assert handle matches expected channel")
    p_auth.add_argument("--reauth", action="store_true", help="Delete saved token and sign in again")
    p_auth.add_argument(
        "--expected-handle",
        default=DEFAULT_EXPECTED_HANDLE,
        help=f"Expected channel handle (default: {DEFAULT_EXPECTED_HANDLE})",
    )
    p_auth.set_defaults(func=cmd_auth)

    p_quota = sub.add_parser("quota", help="Show today's local tracked YouTube quota usage")
    p_quota.set_defaults(func=cmd_quota)

    p_stats = sub.add_parser("stats", help="Export channel video stats to data/channel_stats.csv")
    p_stats.add_argument("--max-videos", type=int, default=50, help="Max recent videos to export")
    p_stats.add_argument(
        "--expected-handle",
        default=DEFAULT_EXPECTED_HANDLE,
        help=f"Expected channel handle (default: {DEFAULT_EXPECTED_HANDLE})",
    )
    p_stats.set_defaults(func=cmd_stats)

    p_comments = sub.add_parser("comments", help="List recent comment threads (read-only)")
    p_comments.add_argument("--max-threads", type=int, default=30, help="Max threads to fetch")
    p_comments.add_argument("--json", action="store_true", help="Output structured JSON")
    p_comments.add_argument(
        "--expected-handle",
        default=DEFAULT_EXPECTED_HANDLE,
        help=f"Expected channel handle (default: {DEFAULT_EXPECTED_HANDLE})",
    )
    p_comments.set_defaults(func=cmd_comments)

    p_reply = sub.add_parser("reply-comment", help="Reply to a comment (approval-gated)")
    p_reply.add_argument("--parent-id", required=True, help="Top-level comment ID")
    p_reply.add_argument("--text", required=True, help="Reply text (<= 1000 chars)")
    p_reply.add_argument("--dry-run", action="store_true", help="Validate without posting")
    p_reply.add_argument(
        "--expected-handle",
        default=DEFAULT_EXPECTED_HANDLE,
        help=f"Expected channel handle (default: {DEFAULT_EXPECTED_HANDLE})",
    )
    p_reply.set_defaults(func=cmd_reply_comment)

    p_title = sub.add_parser("update-title", help="Update a video title (approval-gated)")
    p_title.add_argument("--video-id", required=True, help="YouTube video ID")
    p_title.add_argument("--title", required=True, help="New video title (<= 100 chars)")
    p_title.add_argument("--description", default=None, help="Optional new description")
    p_title.add_argument("--dry-run", action="store_true", help="Validate without updating")
    p_title.add_argument(
        "--expected-handle",
        default=DEFAULT_EXPECTED_HANDLE,
        help=f"Expected channel handle (default: {DEFAULT_EXPECTED_HANDLE})",
    )
    p_title.set_defaults(func=cmd_update_title)

    p_up = sub.add_parser("upload", help="Upload or schedule a video (approval-gated)")
    p_up.add_argument("--file", required=True, help="Path to MP4 file (e.g. out/Mumbai/final_video.mp4)")
    p_up.add_argument("--title", required=True, help="Video title (<= 100 chars; <60 recommended)")
    p_up.add_argument("--description", default="", help="Video description (<= 5000 chars)")
    p_up.add_argument("--tags", default="", help="Comma-separated tags (5 targeted recommended)")
    p_up.add_argument(
        "--made-for-kids",
        required=True,
        type=parse_bool_flag,
        help="Required COPPA flag: true or false",
    )
    p_up.add_argument(
        "--privacy",
        choices=["private", "unlisted", "public"],
        default="private",
        help="Privacy status (forced to 'private' when --publish-at is used)",
    )
    p_up.add_argument(
        "--publish-at",
        default=None,
        help="Optional ISO-8601 IST schedule time, e.g. 2027-01-05T18:30:00+05:30",
    )
    p_up.add_argument(
        "--allow-any-tz",
        action="store_true",
        help="Allow non-IST timezone offset in --publish-at",
    )
    p_up.add_argument("--thumbnail", default=None, help="Optional thumbnail image path")
    p_up.add_argument("--playlist-id", default=None, help="Optional YouTube playlist ID")
    p_up.add_argument("--category-id", default="22", help="YouTube categoryId (22=People & Blogs, 19=Travel)")
    p_up.add_argument("--language", default="hi", help="defaultLanguage code (e.g. hi, en)")
    p_up.add_argument(
        "--expected-handle",
        default=DEFAULT_EXPECTED_HANDLE,
        help=f"Expected channel handle (default: {DEFAULT_EXPECTED_HANDLE})",
    )
    p_up.add_argument("--dry-run", action="store_true", help="Validate & preview without calling API")
    p_up.set_defaults(func=cmd_upload)

    return parser


def main() -> None:
    parser = build_parser()
    args = parser.parse_args()
    args.func(args)


if __name__ == "__main__":
    main()
