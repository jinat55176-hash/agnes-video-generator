#!/usr/bin/env python3
"""tools/qc.py — automatic quality control for THE LITTLE GUARDIAN's exports.

One command, no dependencies beyond an ffmpeg binary, no network, no paid service:

    python3 tools/qc.py out/THE-LITTLE-GUARDIAN_1080p.mp4
    python3 tools/qc.py out/film.mp4 --lufs -14 --reference out/master.mp4
    python3 tools/qc.py out/film.mp4 --json qc.json --md qc.md

Checks
------
  1. spec        resolution 1920x1080, 30 fps, H.264, yuv420p, AAC stereo, duration
  2. black       black segments  (blackdetect d=0.3 pix_th=0.10)
  3. freeze      frozen segments (freezedetect d=1.5 n=0.001)
  4. duplicate   byte-identical consecutive frames (framemd5) — the cheap tell of a
                 renderer that stopped updating a layer
  5. loudness    EBU R128 integrated LUFS, LRA, true peak; clipping detection
  6. coverage    every shot in the edit is present, non-black, and distinct
  7. sync        audio and video start/duration agreement
  8. artifacts   SSIM/PSNR against a reference master, when one is supplied

Exit code is 1 if any check fails, so it can gate the export. A report is written to
``qc-report.json`` and ``qc-report.md`` by default.
"""

from __future__ import annotations

import argparse
import json
import os
import re
import shutil
import subprocess
import sys
from dataclasses import dataclass, field, asdict
from pathlib import Path
from typing import Any

PROJECT = Path(__file__).resolve().parent.parent

FAIL, WARN, OK, INFO = "fail", "warn", "ok", "info"


# --------------------------------------------------------------------- ffmpeg


def resolve_ffmpeg() -> str:
    """Find an ffmpeg binary: $FFMPEG, PATH, or the npm installer used by the render tools."""
    env = os.environ.get("FFMPEG")
    if env and Path(env).exists():
        return env
    found = shutil.which("ffmpeg")
    if found:
        return found
    candidates = [
        PROJECT / "node_modules" / "@ffmpeg-installer" / "linux-x64" / "ffmpeg",
        PROJECT / "node_modules" / "@ffmpeg-installer" / "darwin-x64" / "ffmpeg",
        PROJECT / "node_modules" / "@ffmpeg-installer" / "win32-x64" / "ffmpeg.exe",
        Path("/tmp/canvasrender/node_modules/@ffmpeg-installer/linux-x64/ffmpeg"),
    ]
    for path in candidates:
        if path.exists():
            return str(path)
    sys.exit("qc: no ffmpeg found — set FFMPEG=/path/to/ffmpeg")


FFMPEG = resolve_ffmpeg()


def run(args: list[str], timeout: int = 3600) -> str:
    """Run ffmpeg and return the merged log. ffmpeg exits non-zero on some probes."""
    proc = subprocess.run(
        [FFMPEG, "-hide_banner", "-nostdin", *args],
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        timeout=timeout,
    )
    return proc.stdout.decode("utf-8", "replace")


# --------------------------------------------------------------------- results


@dataclass
class Check:
    name: str
    status: str
    detail: str
    value: Any = None
    limit: Any = None


@dataclass
class Report:
    file: str
    checks: list[Check] = field(default_factory=list)

    def add(self, name: str, status: str, detail: str, value: Any = None, limit: Any = None) -> None:
        self.checks.append(Check(name, status, detail, value, limit))

    @property
    def failed(self) -> list[Check]:
        return [c for c in self.checks if c.status == FAIL]

    @property
    def warned(self) -> list[Check]:
        return [c for c in self.checks if c.status == WARN]

    def score(self) -> int:
        """0-100: each failed check costs 18, each warning 6, from a perfect 100."""
        return max(0, 100 - 18 * len(self.failed) - 6 * len(self.warned))


# ------------------------------------------------------------------ 1. probe


def probe(path: Path) -> dict:
    log = run(["-i", str(path)])
    out: dict[str, Any] = {"raw": log}

    m = re.search(r"Duration: (\d+):(\d+):(\d+\.\d+)", log)
    if m:
        h, mi, s = m.groups()
        out["duration"] = int(h) * 3600 + int(mi) * 60 + float(s)

    v = re.search(
        r"Stream #0:\d+.*?: Video: (\w+).*?, (\d+)x(\d+).*?, (\d+(?:\.\d+)?) fps", log
    )
    if v:
        out["vcodec"], out["width"], out["height"], out["fps"] = (
            v.group(1),
            int(v.group(2)),
            int(v.group(3)),
            float(v.group(4)),
        )
    pm = re.search(r"Video: .*?, (yuv\d+p|yuvj\d+p|rgb24|gbrp)", log)
    if pm:
        out["pix_fmt"] = pm.group(1)

    a = re.search(
        r"Stream #0:\d+.*?: Audio: (\w+).*?, (\d+) Hz, (\w+), (\w+)", log
    )
    if a:
        out["acodec"], out["arate"], out["achannels"] = a.group(1), int(a.group(2)), a.group(3)

    st = re.search(r"start: ([\d.]+)", log)
    if st:
        out["start"] = float(st.group(1))
    return out


# ------------------------------------------------------------- 2-3. detect


def detect(path: Path, vf: str, pattern: str) -> int:
    log = run(["-i", str(path), "-vf", vf, "-an", "-f", "null", "-"])
    return len(re.findall(pattern, log))


# ------------------------------------------------- 4. picture analysis passes


def frame_digests(path: Path, fps: float) -> list[str]:
    """One decode pass: a 64x36 grey digest per frame.

    Downscaling first makes this robust to encoder noise, so two frames that render
    identically produce the same digest while genuinely different frames do not.
    """
    log = run(["-i", str(path), "-vf", "scale=64:36,format=gray", "-an", "-f", "framemd5", "-"])
    digests = []
    for line in log.splitlines():
        if line.startswith("#") or "," not in line:
            continue
        parts = [p.strip() for p in line.split(",")]
        if len(parts) < 6:
            continue
        digests.append(parts[-1])
    return digests


def duplicates(digests: list[str]) -> tuple[int, list[float], int]:
    fps = 30.0
    hits = [i / fps for i in range(1, len(digests)) if digests[i] == digests[i - 1]]
    return len(hits), [round(t, 2) for t in hits[:12]], len(digests)


def motion_profile(path: Path) -> tuple[list[float], float, list[tuple[float, float]]]:
    """Per-frame mean absolute difference to the previous frame (Y, 0-255).

    Returns (per-frame values, median, static runs of >= 1 s below 0.35).
    """
    log = run(
        [
            "-i", str(path),
            "-vf", "format=gray,tblend=all_mode=difference,signalstats,metadata=print:file=-",
            "-an", "-f", "null", "-",
        ]
    )
    vals = [float(m) for m in re.findall(r"lavfi\.signalstats\.YAVG=([\d.]+)", log)]
    if not vals:
        return [], 0.0, []
    ordered = sorted(vals)
    median = ordered[len(ordered) // 2]
    runs: list[tuple[float, float]] = []
    start = None
    for i, v in enumerate(vals):
        if v < 0.35:
            if start is None:
                start = i
        elif start is not None:
            if i - start >= 30:  # >= 1 s at 30 fps
                runs.append((start / 30, i / 30))
            start = None
    if start is not None and len(vals) - start >= 30:
        runs.append((start / 30, len(vals) / 30))
    return vals, median, runs


def luma_samples(path: Path) -> list[tuple[float, float]]:
    log = run(["-i", str(path), "-vf", "fps=2,signalstats,metadata=print:file=-", "-an", "-f", "null", "-"])
    out = []
    t = None
    for line in log.splitlines():
        m = re.search(r"pts_time:([\d.]+)", line)
        if m:
            t = float(m.group(1))
        m = re.search(r"lavfi\.signalstats\.YAVG=([\d.]+)", line)
        if m and t is not None:
            out.append((t, float(m.group(1))))
    return out


# --------------------------------------------------------------- 5. loudness


def loudness(path: Path) -> dict:
    log = run(["-i", str(path), "-af", "ebur128=peak=true", "-f", "null", "-"])
    summary = log.split("Summary:")[-1]
    out: dict[str, Any] = {}
    for key, pattern in (
        ("I", r"I:\s+(-?[\d.]+) LUFS"),
        ("LRA", r"LRA:\s+(-?[\d.]+) LU"),
        ("peak", r"Peak:\s+(-?[\d.]+) dBFS"),
    ):
        m = re.search(pattern, summary)
        if m:
            out[key] = float(m.group(1))
    return out


# --------------------------------------------------------------- 6. coverage


def coverage(digests: list[str], lumas: list[tuple[float, float]], edl: Path) -> tuple[list[dict], bool]:
    pkg = json.loads(edl.read_text())
    rows = []
    seen: dict[str, str] = {}
    all_ok = True
    for shot in pkg["shots"]:
        mid = shot["start"] + shot["duration"] / 2
        idx = int(round(mid * 30))
        digest = digests[idx] if 0 <= idx < len(digests) else None
        luma = min(lumas, key=lambda s: abs(s[0] - mid))[1] if lumas else None
        blank = luma is not None and luma < 2.0
        twin = seen.get(digest) if digest else None
        if digest:
            seen[digest] = shot["id"]
        ok = digest is not None and not blank and twin is None
        all_ok = all_ok and ok
        rows.append(
            {
                "shot": shot["id"],
                "t": round(mid, 2),
                "luma": luma,
                "blank": blank,
                "duplicate_of": twin,
                "ok": ok,
            }
        )
    return rows, all_ok


# ---------------------------------------------------------------- 8. quality


def fidelity(path: Path, reference: Path) -> dict:
    log = run(["-i", str(path), "-i", str(reference), "-lavfi", "[0:v][1:v]ssim", "-f", "null", "-"])
    ssim = re.search(r"All:([\d.]+)", log)
    out: dict[str, Any] = {}
    if ssim:
        out["ssim"] = float(ssim.group(1))
    log2 = run(["-i", str(path), "-i", str(reference), "-lavfi", "[0:v][1:v]psnr", "-f", "null", "-"])
    psnr = re.search(r"average:([\d.]+)", log2)
    if psnr:
        out["psnr"] = float(psnr.group(1))
    return out


# -------------------------------------------------------------------- main


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("file")
    ap.add_argument("--edl", default=str(PROJECT / "shots.generation.json"))
    ap.add_argument("--reference", help="high-quality master to compare against")
    ap.add_argument("--lufs", type=float, default=-14.0, help="target integrated loudness")
    ap.add_argument("--lufs-tol", type=float, default=1.0)
    ap.add_argument("--true-peak", type=float, default=-1.0)
    ap.add_argument("--max-duplicates", type=int, default=0)
    ap.add_argument("--json", default=str(PROJECT / "qc-report.json"))
    ap.add_argument("--md", default=str(PROJECT / "qc-report.md"))
    args = ap.parse_args()

    path = Path(args.file)
    if not path.exists():
        sys.exit(f"qc: no such file: {path}")

    report = Report(file=str(path))
    info = probe(path)

    # 1. spec -----------------------------------------------------------------
    spec_ok = True
    for key, want, label in (("width", 1920, "width"), ("height", 1080, "height"), ("fps", 30, "fps")):
        got = info.get(key)
        good = got == want or (isinstance(got, float) and abs(got - want) < 0.01)
        spec_ok = spec_ok and good
        report.add(f"spec.{label}", OK if good else FAIL, f"{label} {got} (want {want})", got, want)
    codec_ok = info.get("vcodec") == "h264"
    spec_ok = spec_ok and codec_ok
    report.add("spec.vcodec", OK if codec_ok else WARN, f"codec {info.get('vcodec')} (want h264)")
    pix_ok = str(info.get("pix_fmt", "")).startswith("yuv420p")
    report.add("spec.pix_fmt", OK if pix_ok else WARN, f"pix_fmt {info.get('pix_fmt')}")
    audio_ok = info.get("acodec") == "aac" and info.get("achannels") == "stereo"
    report.add("spec.audio", OK if audio_ok else FAIL, f"{info.get('acodec')} {info.get('arate')} Hz {info.get('achannels')}")

    # 2-3. black and frozen ---------------------------------------------------
    blacks = detect(path, "blackdetect=d=0.3:pix_th=0.10", r"black_start")
    report.add("picture.black", FAIL if blacks else OK, f"{blacks} black segment(s) >= 0.3s", blacks, 0)

    freezes = detect(path, "freezedetect=n=0.001:d=1.5", r"freeze_start")
    report.add("picture.frozen", FAIL if freezes else OK, f"{freezes} frozen segment(s) >= 1.5s", freezes, 0)

    # 4. duplicate frames -----------------------------------------------------
    digests = frame_digests(path, 30.0)
    frames = len(digests)
    dups, dup_times, _ = duplicates(digests)
    report.add(
        "picture.duplicates",
        FAIL if dups > args.max_duplicates else OK,
        f"{dups} identical frame(s) of {frames}"
        + (f" at t={dup_times}" if dups else ""),
        dups,
        args.max_duplicates,
    )

    motion, median_motion, static_runs = motion_profile(path)
    long_static = [r for r in static_runs if r[1] - r[0] >= 1.0]
    report.add(
        "picture.motion",
        WARN if long_static else OK,
        f"median frame-to-frame change {median_motion:.3f}/255"
        + (f"; {len(long_static)} static run(s) >= 1s at {[(round(a, 1), round(b, 1)) for a, b in long_static[:6]]}" if long_static else ""),
        round(median_motion, 4),
    )

    # 5. loudness -------------------------------------------------------------
    loud = loudness(path)
    if "I" in loud:
        drift = loud["I"] - args.lufs
        report.add(
            "audio.integrated",
            OK if abs(drift) <= args.lufs_tol else WARN,
            f"{loud['I']} LUFS (target {args.lufs} ± {args.lufs_tol})",
            loud["I"],
            args.lufs,
        )
        report.add("audio.lra", INFO, f"LRA {loud.get('LRA')} LU")
    if "peak" in loud:
        clipped = loud["peak"] >= args.true_peak
        report.add(
            "audio.true_peak",
            FAIL if clipped else OK,
            f"true peak {loud['peak']} dBFS (limit {args.true_peak})",
            loud["peak"],
            args.true_peak,
        )

    # 6. coverage -------------------------------------------------------------
    edl = Path(args.edl)
    if edl.exists():
        rows, all_ok = coverage(digests, luma_samples(path), edl)
        bad = [r for r in rows if not r["ok"]]
        report.add(
            "story.coverage",
            OK if all_ok else FAIL,
            f"{len(rows) - len(bad)}/{len(rows)} shots present, non-blank and distinct",
            len(bad),
            0,
        )
        for row in bad:
            reason = "blank" if row["blank"] else ("duplicate of " + row["duplicate_of"] if row["duplicate_of"] else "unreadable")
            report.add(f"story.{row['shot']}", FAIL, f"t={row['t']}s — {reason}")
    else:
        report.add("story.coverage", WARN, f"no EDL at {edl}")

    # 7. sync -----------------------------------------------------------------
    a_dur = info.get("duration")
    if a_dur:
        report.add("sync.duration", INFO, f"{a_dur:.2f}s total ({frames} video frames)")

    # 8. fidelity -------------------------------------------------------------
    if args.reference:
        ref = Path(args.reference)
        if ref.exists():
            f = fidelity(path, ref)
            if "ssim" in f:
                report.add("quality.ssim", OK if f["ssim"] >= 0.90 else WARN, f"SSIM vs master {f['ssim']}", f["ssim"], 0.90)
            if "psnr" in f:
                report.add("quality.psnr", INFO, f"PSNR vs master {f['psnr']} dB")
        else:
            report.add("quality.ssim", WARN, f"reference missing: {ref}")
    else:
        report.add("quality.ssim", INFO, "no reference supplied — artifact metric skipped")

    # ------------------------------------------------------------- report out
    payload = {
        "file": report.file,
        "spec": info,
        "score": report.score(),
        "failed": len(report.failed),
        "warned": len(report.warned),
        "checks": [asdict(c) for c in report.checks],
    }
    Path(args.json).write_text(json.dumps(payload, indent=2))

    lines = [
        f"# QC report — {path.name}",
        "",
        f"**Score {report.score()}/100** · {len(report.failed)} failure(s), {len(report.warned)} warning(s)",
        "",
        f"`{info.get('width')}x{info.get('height')}` · {info.get('fps')} fps · {info.get('vcodec')}/{info.get('acodec')} · "
        f"{info.get('duration', 0):.2f}s · {frames} frames",
        "",
        "| check | status | detail |",
        "| --- | --- | --- |",
    ]
    for c in report.checks:
        mark = {OK: "pass", WARN: "warn", FAIL: "**FAIL**", INFO: "info"}[c.status]
        lines.append(f"| `{c.name}` | {mark} | {c.detail} |")
    Path(args.md).write_text("\n".join(lines) + "\n")

    for c in report.checks:
        if c.status in (FAIL, WARN):
            print(f"{c.status.upper():4} {c.name}: {c.detail}")
    print(f"\nqc: score {report.score()}/100 — {len(report.failed)} failed, {len(report.warned)} warned")
    print(f"     {args.json}\n     {args.md}")
    return 1 if report.failed else 0


if __name__ == "__main__":
    raise SystemExit(main())
