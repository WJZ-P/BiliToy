"""语音自检：逐条解码 public/voice 下的文件，检查时长、峰值、响度、静音比例、粗略基频。

需要 numpy（BiliMaku runtime 的 python 里有）：
  W:/data/BiliMaku-TTS/runtime/bert-vits2/Scripts/python.exe tools/voice/check.py
  ... check.py --spectrum pa_time,hr_intro      # 另存频谱图到 tools/voice/.cache/check/
  ... check.py --f0 path/a.wav path/b.wav       # 只估计任意音频的中位基频（挑音色时用）
"""
from __future__ import annotations

import argparse
import json
import subprocess
import sys
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
OUT = HERE.parent.parent / "public" / "voice"
SR = 16000


def decode(path: Path) -> np.ndarray:
    res = subprocess.run(
        ["ffmpeg", "-v", "error", "-i", str(path), "-ac", "1", "-ar", str(SR), "-f", "f32le", "-"],
        capture_output=True,
    )
    if res.returncode != 0:
        raise RuntimeError(res.stderr.decode("utf-8", "replace")[-500:])
    return np.frombuffer(res.stdout, dtype="<f4")


def median_f0(x: np.ndarray) -> float:
    """逐帧自相关取基频，只统计足够响的帧；够判断「男声/女声/童声」这一档。"""
    frame, hop = 1024, 256
    lo, hi = SR // 400, SR // 60  # 60–400 Hz
    rms_all = np.sqrt(np.mean(x**2)) + 1e-9
    f0s = []
    for i in range(0, len(x) - frame, hop):
        seg = x[i:i + frame] * np.hanning(frame)
        if np.sqrt(np.mean(seg**2)) < rms_all * 0.6:
            continue
        ac = np.correlate(seg, seg, "full")[frame - 1:]
        lag = lo + int(np.argmax(ac[lo:hi]))
        if ac[lag] > 0.45 * ac[0]:
            f0s.append(SR / lag)
    return float(np.median(f0s)) if f0s else 0.0


def stats(x: np.ndarray) -> dict:
    peak = float(np.max(np.abs(x))) if x.size else 0.0
    rms = float(np.sqrt(np.mean(x**2))) if x.size else 0.0
    win = SR // 50
    n = len(x) // win
    frames = x[: n * win].reshape(n, win) if n else np.zeros((1, 1))
    frame_db = 20 * np.log10(np.sqrt(np.mean(frames**2, axis=1)) + 1e-9)
    return {
        "dur": len(x) / SR,
        "peak_db": 20 * np.log10(peak + 1e-9),
        "rms_db": 20 * np.log10(rms + 1e-9),
        "silent_pct": float(np.mean(frame_db < -50) * 100),
        "clip_pct": float(np.mean(np.abs(x) > 0.999) * 100),
        "f0": median_f0(x),
    }


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--spectrum", default="")
    ap.add_argument("--f0", nargs="*")
    args = ap.parse_args()

    if args.f0:
        for p in args.f0:
            s = stats(decode(Path(p)))
            print(f"{Path(p).name:24s} f0={s['f0']:6.1f}Hz dur={s['dur']:.2f}s rms={s['rms_db']:.1f}dB")
        return 0

    manifest = json.loads((OUT / "manifest.json").read_text(encoding="utf-8"))
    problems = []
    total = 0
    print(f"{'id':28s} {'role':16s} {'dur':>5s} {'mf.dur':>6s} {'peak':>6s} {'rms':>6s} {'sil%':>5s} {'clip%':>5s} {'f0':>5s} {'KB':>4s}")
    for lid, e in manifest["lines"].items():
        f = OUT / e["file"]
        size = f.stat().st_size if f.exists() else 0
        total += size
        if size == 0:
            problems.append(f"{lid}: missing or empty file")
            continue
        try:
            s = stats(decode(f))
        except RuntimeError as err:
            problems.append(f"{lid}: decode failed {err}")
            continue
        print(f"{lid:28s} {e['role']:16s} {s['dur']:5.2f} {e['duration']:6.2f} {s['peak_db']:6.1f} "
              f"{s['rms_db']:6.1f} {s['silent_pct']:5.1f} {s['clip_pct']:5.2f} {s['f0']:5.0f} {size // 1024:4d}")
        # 汉字约 0.12–0.6 s/字（含停顿与混响尾巴）；超出说明推理或裁剪出了问题
        chars = sum(1 for c in e["text"] if "\u4e00" <= c <= "\u9fff")
        if not (0.12 * chars <= s["dur"] <= 0.6 * chars + 2.5):
            problems.append(f"{lid}: duration {s['dur']:.2f}s odd for {chars} chars")
        if abs(s["dur"] - e["duration"]) > 0.15:
            problems.append(f"{lid}: manifest duration {e['duration']} != decoded {s['dur']:.2f}")
        if s["rms_db"] < -35:
            problems.append(f"{lid}: too quiet ({s['rms_db']:.1f} dBFS rms)")
        if s["peak_db"] > -0.1 or s["clip_pct"] > 0.05:
            problems.append(f"{lid}: clipping (peak {s['peak_db']:.1f} dB, {s['clip_pct']:.2f}% samples)")
        if s["silent_pct"] > 60:
            problems.append(f"{lid}: mostly silent ({s['silent_pct']:.0f}%)")
    print(f"\n{len(manifest['lines'])} lines, {total / 1024:.0f} KB total")

    if args.spectrum:
        dst = HERE / ".cache" / "check"
        dst.mkdir(parents=True, exist_ok=True)
        for lid in args.spectrum.split(","):
            f = OUT / manifest["lines"][lid]["file"]
            png = dst / f"{lid}.png"
            subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(f), "-lavfi",
                            "showspectrumpic=s=800x300:legend=1:scale=log", str(png)], check=True)
            r = subprocess.run(["ffmpeg", "-hide_banner", "-nostats", "-i", str(f), "-af", "ebur128=peak=true",
                                "-f", "null", "-"], capture_output=True, text=True, encoding="utf-8", errors="replace")
            summary = r.stderr[r.stderr.rfind("Summary:"):].split("[out#")[0].split()
            print(f"{lid}: spectrum -> {png}\n  ebur128 " + " ".join(summary[1:]))

    if problems:
        print("\nPROBLEMS:\n  " + "\n  ".join(problems))
        return 1
    print("all ok")
    return 0


if __name__ == "__main__":
    sys.exit(main())
