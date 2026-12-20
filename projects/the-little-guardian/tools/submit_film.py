#!/usr/bin/env python3
"""Submit THE LITTLE GUARDIAN shot by shot to a running Agnes Video Generator.

Reads ``shots.generation.json`` (built by ``tools/build_generation_package.mjs``) and
creates one simple-video task per shot, using the movie's painted plates as first
frames so the generated 3-D shots match the edit. It then polls each task to
completion and prints a ready-to-run ffmpeg concat list.

Usage
-----
    # 1. start the generator (from the repository root)
    ./start.sh

    # 2. dry run — check what would be submitted
    python3 projects/the-little-guardian/tools/submit_film.py --dry-run

    # 3. submit scene 1 only
    python3 projects/the-little-guardian/tools/submit_film.py --scene 1

    # 4. submit everything, waiting for each shot
    python3 projects/the-little-guardian/tools/submit_film.py

Notes
-----
* Shots are clamped to the model's 4–12 s range (all shots already fit).
* ``--min-duration`` / ``--max-duration`` let you bias towards longer clips, since a
  long shot can always be trimmed in the edit but never invented.
* Every generated clip is listed in ``render_manifest.json`` together with the shot
  it belongs to, so the ffmpeg concat below reproduces the film's timing.
"""

from __future__ import annotations

import argparse
import json
import mimetypes
import os
import sys
import time
import urllib.error
import urllib.request
import uuid
from pathlib import Path

PROJECT = Path(__file__).resolve().parent.parent


# --------------------------------------------------------------------------- http


def multipart(fields: dict[str, str], files: dict[str, Path]) -> tuple[bytes, str]:
    boundary = f"----littleguardian{uuid.uuid4().hex}"
    out = bytearray()
    for name, value in fields.items():
        out += f"--{boundary}\r\n".encode()
        out += f'Content-Disposition: form-data; name="{name}"\r\n\r\n'.encode()
        out += str(value).encode() + b"\r\n"
    for name, path in files.items():
        ctype = mimetypes.guess_type(path.name)[0] or "application/octet-stream"
        out += f"--{boundary}\r\n".encode()
        out += (
            f'Content-Disposition: form-data; name="{name}"; filename="{path.name}"\r\n'
        ).encode()
        out += f"Content-Type: {ctype}\r\n\r\n".encode()
        out += path.read_bytes() + b"\r\n"
    out += f"--{boundary}--\r\n".encode()
    return bytes(out), f"multipart/form-data; boundary={boundary}"


def post_task(base: str, fields: dict[str, str], files: dict[str, Path]) -> dict:
    body, ctype = multipart(fields, files)
    req = urllib.request.Request(
        f"{base}/api/tasks/simple", data=body, headers={"Content-Type": ctype}, method="POST"
    )
    with urllib.request.urlopen(req, timeout=180) as resp:
        return json.loads(resp.read().decode())


def get_json(base: str, path: str) -> dict:
    req = urllib.request.Request(f"{base}{path}", headers={"Cache-Control": "no-store"})
    with urllib.request.urlopen(req, timeout=60) as resp:
        return json.loads(resp.read().decode())


# ------------------------------------------------------------------------- main


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--base-url", default=os.environ.get("AGNES_BASE_URL", "http://localhost:8765"))
    ap.add_argument("--package", default=str(PROJECT / "shots.generation.json"))
    ap.add_argument("--scene", type=int, action="append", help="only these scenes (repeatable)")
    ap.add_argument("--only", nargs="*", help="only these shot ids")
    ap.add_argument("--width", type=int, default=1280)
    ap.add_argument("--height", type=int, default=720)
    ap.add_argument("--min-duration", type=int, default=5)
    ap.add_argument("--max-duration", type=int, default=12)
    ap.add_argument("--poll", type=float, default=10.0, help="seconds between status polls")
    ap.add_argument("--timeout", type=float, default=3600.0, help="per-shot timeout in seconds")
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--no-wait", action="store_true", help="submit and exit without polling")
    args = ap.parse_args()

    package = json.loads(Path(args.package).read_text())
    shots = package["shots"]

    if args.scene:
        shots = [s for s in shots if s["scene"] in args.scene]
    if args.only:
        wanted = set(args.only)
        shots = [s for s in shots if s["id"] in wanted]
    if not shots:
        print("nothing selected", file=sys.stderr)
        return 2

    if not args.dry_run:
        try:
            cfg = get_json(args.base_url, "/api/config")
            if not cfg.get("ok", True) or not cfg.get("has_api_key", True):
                print("warning: the generator may not have an API key configured", file=sys.stderr)
        except urllib.error.URLError as exc:
            print(f"cannot reach {args.base_url}: {exc}", file=sys.stderr)
            return 1

    manifest = []
    for i, shot in enumerate(shots, 1):
        duration = max(args.min_duration, min(args.max_duration, int(round(shot["duration"]))))
        fields = {
            "prompt": shot["prompt"],
            "mode": shot["mode"],
            "duration": str(duration),
            "video_width": str(args.width),
            "video_height": str(args.height),
            "system_prompt": package["character_plates"]["note"],
        }
        files: dict[str, Path] = {}
        first = shot.get("first_frame")
        if first and shot["mode"] == "i2v":
            path = PROJECT / first
            if path.exists():
                files["first_frame_image"] = path
            else:
                fields["mode"] = "t2v"

        label = f"[{i}/{len(shots)}] {shot['id']} ({duration}s, {fields['mode']})"
        if args.dry_run:
            print(f"{label}\n    {shot['prompt'][:180]}…\n")
            manifest.append({"shot": shot["id"], "duration": duration, "task_id": None})
            continue

        try:
            resp = post_task(args.base_url, fields, files)
        except urllib.error.HTTPError as exc:
            detail = exc.read().decode(errors="replace")[:400]
            print(f"{label}  FAILED to submit: {exc.code} {detail}", file=sys.stderr)
            continue
        task_id = resp.get("task_id") or resp.get("id")
        print(f"{label}  → task {task_id}")
        manifest.append({"shot": shot["id"], "duration": duration, "task_id": task_id})

        if args.no_wait:
            continue

        started = time.time()
        last = None
        while time.time() - started < args.timeout:
            time.sleep(args.poll)
            try:
                state = get_json(args.base_url, f"/api/tasks/{task_id}")
            except urllib.error.URLError:
                continue
            status = state.get("status") or state.get("current_status")
            if status != last:
                print(f"    {shot['id']}: {status} {state.get('progress', '')}".rstrip())
                last = status
            if status == "completed":
                manifest[-1]["video"] = state.get("final_video_path") or state.get("video_path")
                break
            if status == "failed":
                print(f"    {shot['id']} FAILED: {state.get('error') or state.get('message')}", file=sys.stderr)
                break
        else:
            print(f"    {shot['id']}: timed out (task still running: {task_id})", file=sys.stderr)

    if args.dry_run:
        print("dry run — nothing submitted")
        return 0

    out = PROJECT / "render_manifest.json"
    out.write_text(json.dumps({"film": package["film"], "shots": manifest}, indent=2))
    print(f"\nwrote {out.relative_to(PROJECT)}")

    videos = [m["video"] for m in manifest if m.get("video")]
    if videos:
        concat = PROJECT / "concat.txt"
        concat.write_text("".join(f"file '{Path(v).resolve()}'\n" for v in videos))
        print("\nassemble the cut with:")
        print(f"  ffmpeg -f concat -safe 0 -i {concat.name} -c copy ../the-little-guardian-3d.mp4")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
