"""闭店守则语音流水线：lines.json → TTS 原声缓存 → ffmpeg 角色处理 → public/voice/*.ogg + manifest.json

TTS 来自本机 BiliMaku 的 Bert-VITS2 适配器（hoyoTTS 模型）。只读调用，不改动 BiliMaku 任何文件：
- 推理入口：BiliMaku/src-tauri/resources/tts-adapters/bert-vits2/infer.py --worker（JSON Lines 常驻进程）
- 权重：W:/data/BiliMaku-TTS/hoyoTTS（G_78000.pth，251 个音色）
- Python：W:/data/BiliMaku-TTS/runtime/bert-vits2/Scripts/python.exe（torch cu128）
- 中文 BERT：W:/data/chinese-roberta-wwm-ext-large
路径都可用环境变量覆盖，见下方 CONFIG。

用法（任意 Python 3.10+ 运行本脚本均可，推理在子进程里用 BiliMaku 的 runtime）：
  python tools/voice/build.py                 # 只合成缓存里没有的，再全部重新做后期
  python tools/voice/build.py --only pa_time,hr_intro
  python tools/voice/build.py --resynth       # 忽略原声缓存，重新推理（VITS 有随机性，每次略有不同）
  python tools/voice/build.py --fx-only       # 不启动 TTS，只用缓存重做后期（调 fx 参数时用）
  python tools/voice/build.py --probe 老孟,天叔 --text "现在是晚上九点十七分。"   # 试音色，输出到 .cache/probe/
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import subprocess
import sys
import threading
from pathlib import Path

HERE = Path(__file__).resolve().parent
GAME = HERE.parent.parent
CACHE = HERE / ".cache"
RAW = CACHE / "raw"
OUT = GAME / "public" / "voice"

CONFIG = {
    "adapter": os.environ.get(
        "VOICE_TTS_ADAPTER",
        r"W:\data\GithubProjects\BiliMaku\src-tauri\resources\tts-adapters\bert-vits2\infer.py",
    ),
    "model": os.environ.get("VOICE_TTS_MODEL", r"W:\data\BiliMaku-TTS\hoyoTTS"),
    "python": os.environ.get(
        "VOICE_TTS_PYTHON", r"W:\data\BiliMaku-TTS\runtime\bert-vits2\Scripts\python.exe"
    ),
    "bert": os.environ.get("VOICE_TTS_BERT", r"W:\data\chinese-roberta-wwm-ext-large"),
    "ffmpeg": os.environ.get("FFMPEG", "ffmpeg"),
    "ffprobe": os.environ.get("FFPROBE", "ffprobe"),
}
IPC = "BILIMAKU_TTS_IPC:"


class TtsWorker:
    """BiliMaku 适配器的 --worker 模式：一次加载模型，逐行 JSON 请求。"""

    def __init__(self):
        env = dict(os.environ)
        # 不在 BiliMaku 源码目录里留下 __pycache__，也不让 transformers 联网
        env.update(
            PYTHONDONTWRITEBYTECODE="1",
            PYTHONIOENCODING="utf-8",
            HF_HUB_OFFLINE="1",
            TRANSFORMERS_OFFLINE="1",
            BILIMAKU_TTS_BERT_DIR=CONFIG["bert"],
        )
        CACHE.mkdir(parents=True, exist_ok=True)
        self.log = open(CACHE / "worker.log", "a", encoding="utf-8")
        self.proc = subprocess.Popen(
            [CONFIG["python"], CONFIG["adapter"], "--model-dir", CONFIG["model"], "--worker"],
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            stderr=self.log,
            cwd=str(CACHE),
            env=env,
            text=True,
            encoding="utf-8",
        )
        ready = self._read()
        if not ready.get("ok"):
            raise RuntimeError(f"TTS worker failed to start: {ready.get('error')}")
        print(f"[tts] ready on {ready.get('device')} {ready.get('gpu')} "
              f"load={ready.get('timings', {}).get('totalLoadMs')}ms", flush=True)
        self.seq = 0

    def _read(self) -> dict:
        for line in self.proc.stdout:
            line = line.strip()
            if line.startswith(IPC):
                return json.loads(line[len(IPC):])
            if line:
                self.log.write(line + "\n")
        raise RuntimeError(f"TTS worker exited (code {self.proc.poll()}); see {CACHE / 'worker.log'}")

    def synth(self, text: str, voice: str, speed: float, output: Path) -> None:
        self.seq += 1
        req = {"id": self.seq, "text": text, "voice": voice, "speed": speed, "output": str(output)}
        self.proc.stdin.write(json.dumps(req, ensure_ascii=False) + "\n")
        self.proc.stdin.flush()
        res = self._read()
        if not res.get("ok"):
            raise RuntimeError(f"TTS failed for {output.name}: {res.get('error')}")

    def close(self) -> None:
        try:
            self.proc.stdin.write(json.dumps({"type": "shutdown"}) + "\n")
            self.proc.stdin.flush()
            self.proc.wait(timeout=20)
        except Exception:
            self.proc.kill()
        self.log.close()


def merged_role(table: dict, line: dict) -> dict:
    role = dict(table["roles"][line["role"]])
    role.update(line.get("override", {}))
    return role


def spoken_text(line: dict) -> str:
    """送进 TTS 的文本：优先 say 字段（数字读法等）；去掉引号，省略号换成逗号停顿
    （适配器只按 。，！？ 等切句，「……」会被当成音素喂进去）。"""
    s = line.get("say", line["text"])
    for a, b in (("「", ""), ("」", ""), ("“", ""), ("”", ""), ("……", "，"), ("…", "，"), ("——", "，")):
        s = s.replace(a, b)
    return s


def raw_key(line: dict, role: dict) -> str:
    """原声缓存键：只由影响推理的字段决定，改 fx 不会触发重新推理。"""
    spoken = spoken_text(line)
    blob = json.dumps([spoken, role["speaker"], role.get("speed", 1.0)], ensure_ascii=False)
    return hashlib.sha1(blob.encode("utf-8")).hexdigest()[:12]


def fx_chain(role: dict) -> str:
    """把角色参数展开成 ffmpeg -af 滤镜串。参数含义见 lines.json 的 _fx_doc。"""
    parts = ["aresample=48000", "highpass=f=60"]
    pitch = 2 ** (role.get("semitones", 0) / 12)
    tempo = role.get("tempo", 1.0)
    if abs(pitch - 1) > 1e-3 or abs(tempo - 1) > 1e-3:
        formant = "preserved" if role.get("keep_formant") else "shifted"
        parts.append(f"rubberband=pitch={pitch:.4f}:tempo={tempo:.4f}:formant={formant}:transients=smooth")
    # 句首句尾留白：给混响尾巴和后续的淡出留空间
    parts.append("adelay=120:all=1")
    parts.append(f"apad=pad_dur={role.get('tail', 0.4)}")
    band = role.get("band")
    if band:
        lo, hi = band
        parts.append(f"highpass=f={lo}:poles=2,highpass=f={lo}:poles=2")
        parts.append(f"lowpass=f={hi}:poles=2,lowpass=f={hi}:poles=2")
    for f, g, w in role.get("eq", []):
        parts.append(f"equalizer=f={f}:t=q:w={w}:g={g}")
    if role.get("narrowband"):
        # 真·电话：降到 8 kHz 再升回来，高频直接没了
        parts.append("aresample=8000,aresample=48000")
    if role.get("drive"):
        parts.append(f"volume={role['drive']}dB,asoftclip=type=atan:threshold=0.6")
    if role.get("crush"):
        bits, mix = role["crush"]
        parts.append(f"acrusher=bits={bits}:mix={mix}:mode=log:aa=1")
    if role.get("compress"):
        parts.append("acompressor=threshold=0.08:ratio=4:attack=5:release=120:makeup=2")
    echo = role.get("echo")
    if echo:
        delays, decays = echo
        parts.append("aecho=0.85:0.8:" + "|".join(map(str, delays)) + ":" + "|".join(map(str, decays)))
    if role.get("post_band"):
        lo, hi = role["post_band"]
        # 失真与降位深会重新长出高次谐波，混响后再收一次频带才像喇叭/听筒
        parts.append(f"highpass=f={lo}:poles=2,lowpass=f={hi}:poles=2,lowpass=f={hi}:poles=2")
    parts.append(f"loudnorm=I={role.get('lufs', -18)}:TP=-2:LRA=9")
    # loudnorm 会把采样率改成 192k，需要回到 48k 给 opus
    parts.append("aresample=48000")
    # 只裁句尾多余静音（保留 0.3 s）；翻转后裁「开头」，避免 stop_periods 把句中停顿也剪掉。
    # 顺带在翻转状态下做尾部淡出，不需要先知道时长
    # asetpts 必不可少：areverse/loudnorm 之后时间戳可能为负或乱序，afade 按时间戳计算，
    # 不重排会把整句判成「淡入开始之前」而输出全零（intro_hr 踩过）
    parts.append("asetpts=N/SR/TB,areverse,asetpts=N/SR/TB,"
                 "silenceremove=start_periods=1:start_threshold=-55dB:start_silence=0.3,"
                 "asetpts=N/SR/TB,afade=t=in:d=0.12,areverse,asetpts=N/SR/TB,afade=t=in:d=0.02")
    return ",".join(parts)


def run(cmd: list[str]) -> str:
    res = subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8", errors="replace")
    if res.returncode != 0:
        raise RuntimeError(f"command failed: {' '.join(cmd)}\n{res.stderr[-2000:]}")
    return res.stdout + res.stderr


def probe_duration(path: Path) -> float:
    out = run([CONFIG["ffprobe"], "-v", "error", "-show_entries", "format=duration",
               "-of", "default=nw=1:nk=1", str(path)])
    return float(out.strip())


def render(line: dict, role: dict, raw: Path, table: dict) -> Path:
    enc = table["encode"]
    dst = OUT / f"{line['id']}.{enc['ext']}"
    run([CONFIG["ffmpeg"], "-hide_banner", "-y", "-i", str(raw), "-af", fx_chain(role),
         "-ac", "1", "-c:a", enc["codec"], "-b:a", enc["bitrate"], *enc.get("extra", []),
         "-map_metadata", "-1", str(dst)])
    return dst


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--only", default="")
    ap.add_argument("--resynth", action="store_true")
    ap.add_argument("--fx-only", action="store_true")
    ap.add_argument("--probe", default="")
    ap.add_argument("--text", default="现在是晚上九点十七分。白鲸百货祝您晚安。")
    args = ap.parse_args()

    if args.probe:
        worker = TtsWorker()
        try:
            for spk in args.probe.split(","):
                dst = CACHE / "probe" / f"{spk}.wav"
                worker.synth(args.text, spk, 1.0, dst)
                print("probe", dst)
        finally:
            worker.close()
        return 0

    table = json.loads((HERE / "lines.json").read_text(encoding="utf-8"))
    only = {s for s in args.only.split(",") if s}
    lines = [l for l in table["lines"] if not only or l["id"] in only]
    ids = [l["id"] for l in table["lines"]]
    if len(ids) != len(set(ids)):
        raise SystemExit("lines.json has duplicate ids")

    RAW.mkdir(parents=True, exist_ok=True)
    OUT.mkdir(parents=True, exist_ok=True)

    todo = []
    for line in lines:
        role = merged_role(table, line)
        raw = RAW / f"{line['id']}-{raw_key(line, role)}.wav"
        if args.resynth or not raw.exists():
            todo.append((line, role, raw))
    if todo and args.fx_only:
        raise SystemExit("missing raw cache for: " + ", ".join(l["id"] for l, _, _ in todo))
    if todo:
        worker = TtsWorker()
        try:
            for i, (line, role, raw) in enumerate(todo, 1):
                spoken = spoken_text(line)
                print(f"[tts {i}/{len(todo)}] {line['id']} ({role['speaker']}) {spoken}", flush=True)
                worker.synth(spoken, role["speaker"], float(role.get("speed", 1.0)), raw)
        finally:
            worker.close()

    manifest_path = OUT / "manifest.json"
    manifest = json.loads(manifest_path.read_text(encoding="utf-8")) if manifest_path.exists() and only else {"lines": {}}
    for line in lines:
        role = merged_role(table, line)
        raw = RAW / f"{line['id']}-{raw_key(line, role)}.wav"
        dst = render(line, role, raw, table)
        dur = probe_duration(dst)
        manifest["lines"][line["id"]] = {
            "file": dst.name,
            "duration": round(dur, 3),
            "text": line["text"],
            "role": line["role"],
            "channel": role.get("channel", line["role"]),
        }
        print(f"[fx] {dst.name} {dur:.2f}s {dst.stat().st_size // 1024}KB")

    # 删掉 lines.json 里已不存在的条目及其文件
    keep = set(ids)
    for stale in [k for k in manifest["lines"] if k not in keep]:
        f = OUT / manifest["lines"].pop(stale)["file"]
        if f.exists():
            f.unlink()
    manifest["version"] = 1
    manifest["format"] = table["encode"]["ext"]
    manifest["lines"] = dict(sorted(manifest["lines"].items()))
    manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    total = sum(p.stat().st_size for p in OUT.iterdir() if p.is_file())
    print(f"[done] {len(manifest['lines'])} lines, {total / 1024:.0f} KB in {OUT}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
