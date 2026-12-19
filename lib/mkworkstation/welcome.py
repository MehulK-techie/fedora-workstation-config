"""Welcome greeting and its voice (shared by mk welcome, the Companion and
mk-voice; the shell extension reads the same welcome.conf).

Each greeting is rendered once to ~/.cache/mk-workstation/voice/<hash>.wav and
reused, so login plays it at once; `mk-voice prepare` renders every line the
welcome can pick (greetings.conf) in the background.
Voices, best first:
  - Piper neural TTS with a British male voice ("Alan"), if installed with
    `mk welcome voice install` (~260 MB in ~/.local/share/mk-workstation/voice)
  - espeak-ng's British Received Pronunciation voice (always available)
A little sox processing (lower pitch, warmth, short reverb) gives it the calm
"AI assistant" feel.
"""
import hashlib
import json
import os
import shutil
import sys
import subprocess
import tempfile
import urllib.request
from pathlib import Path

from gi.repository import GLib

from . import CONFIG_DIR, DATA_DIR, DEFAULTS_DIR

USER_CONF = CONFIG_DIR / "welcome.conf"
DEFAULT_CONF = DEFAULTS_DIR / "welcome.conf"
CACHE_DIR = Path(GLib.get_user_cache_dir()) / "mk-workstation"
VOICE_CACHE = CACHE_DIR / "voice"
GREETING_FILES = (DEFAULTS_DIR / "greetings.conf", CONFIG_DIR / "greetings.conf")
VOICE_DIR = DATA_DIR / "voice"
PIPER = VOICE_DIR / "venv/bin/piper"
# Piper as a standalone program (no Python): used when pip can't install it
# for the Python this system runs (Fedora 45's 3.15 had no onnxruntime yet)
PIPER_BIN = VOICE_DIR / "piper-bin/piper/piper"
PIPER_BIN_URL = "https://github.com/rhasspy/piper/releases/download/2023.11.14-2/piper_linux_x86_64.tar.gz"
MODEL = VOICE_DIR / "en_GB-alan-medium.onnx"
MODEL_URL = "https://huggingface.co/rhasspy/piper-voices/resolve/main/en/en_GB/alan/medium/en_GB-alan-medium.onnx"
TITLES = {"sir": "sir", "maam": "ma'am", "ma'am": "ma'am", "name": None, "none": ""}
DEFAULTS = {"WELCOME": "on", "GREETING": "Welcome back home, {title}.", "TITLE": "sir",
            "SUBTITLE": "on", "VOICE": "off", "EDGE_NOTIFY": "off",
            "COLOR_A": "#00c8ff", "COLOR_B": "#7c4dff"}


def _read(path):
    values = {}
    try:
        for line in Path(path).read_text().splitlines():
            line = line.strip()
            if "=" in line and not line.startswith("#"):
                key, value = line.split("=", 1)
                values[key.strip()] = value.strip()
    except OSError:
        pass
    return values


def conf():
    return {**DEFAULTS, **_read(DEFAULT_CONF), **_read(USER_CONF)}


def set_value(key, value):
    """Change one setting in your welcome.conf, keeping the others."""
    values = _read(USER_CONF)
    values[key] = value.replace("\n", " ").strip()
    CONFIG_DIR.mkdir(parents=True, exist_ok=True)
    USER_CONF.write_text("# Your welcome light settings (mk welcome, Quick Settings, Companion)\n"
                         + "".join(f"{k}={v}\n" for k, v in values.items()))


def first_name():
    name = GLib.get_real_name()
    return (name.split()[0] if name and name != "Unknown" else GLib.get_user_name()).strip()


def greeting(c=None, text=None):
    """The greeting (or text) with {title} and {name} filled in."""
    c = c or conf()
    title = TITLES.get(c.get("TITLE", "sir").lower(), c.get("TITLE", ""))
    if title is None:
        title = first_name()
    text = text or c["GREETING"]
    if not title:
        text = text.replace(", {title}", "").replace(" {title}", "").replace("{title}", "")
    return text.replace("{title}", title).replace("{name}", first_name()).strip()


def piper_cmd():
    """The Piper program to run: the Python one if it's installed for the Python
    this system runs now, else the standalone one, else None. (A Fedora upgrade
    that moves Python on, 3.14 to 3.15 in Fedora 45, leaves the old environment
    unable to find its own packages: that counts as not installed.)"""
    lib = VOICE_DIR / f"venv/lib/python{sys.version_info.major}.{sys.version_info.minor}"
    # (Python 3.13 and later: no onnxruntime wheels for the Python package, so only the standalone
    # program counts, whatever an earlier install left in the venv)
    if PIPER.exists() and lib.is_dir() and sys.version_info < (3, 13):
        return PIPER
    return PIPER_BIN if PIPER_BIN.exists() else None


def piper_ready():
    return piper_cmd() is not None and MODEL.exists()


def piper_env():
    """The standalone Piper finds its libraries and espeak data next to itself: say so explicitly,
    so a missing RUNPATH or a different working directory can't break it."""
    env = dict(os.environ)
    if piper_cmd() == PIPER_BIN:
        home = str(PIPER_BIN.parent)
        env["LD_LIBRARY_PATH"] = home + (":" + env["LD_LIBRARY_PATH"] if env.get("LD_LIBRARY_PATH") else "")
        env.setdefault("ESPEAK_DATA_PATH", str(PIPER_BIN.parent / "espeak-ng-data"))
    return env


def model_problem():
    """Why the voice model can't be used (None if it can): a real British ONNX file with its JSON."""
    meta = Path(str(MODEL) + ".json")
    if not MODEL.exists() or not meta.exists():
        return "the voice model (.onnx and .onnx.json) is missing"
    if MODEL.stat().st_size < 20_000_000:
        return f"{MODEL.name} is only {MODEL.stat().st_size} bytes: an incomplete download"
    try:
        language = json.loads(meta.read_text()).get("language", {}).get("code", "")
    except (OSError, ValueError) as error:
        return f"{meta.name} isn't readable JSON ({error})"
    if not language.startswith("en_GB"):
        return f"{meta.name} says language {language or '?'}, not en_GB (British)"
    return None


def fix_model_json():
    """The standalone Piper (libpiper_phonemize 1.2.0) aborts with "Phonemes must be one codepoint"
    on a voice JSON whose phoneme_id_map has multi-codepoint keys (en_GB-alan-medium has five
    diphthongs, "aɪ" "aʊ" "ɔɪ" "eɪ" "oʊ", ids 161-165). That Piper never emits them as one phoneme
    (it splits a diphthong into its codepoints, each with its own entry), so dropping those keys changes
    no output. The original is kept once as .orig. Returns the number of keys dropped."""
    meta = Path(str(MODEL) + ".json")
    try:
        data = json.loads(meta.read_text())
        ids = data.get("phoneme_id_map", {})
    except (OSError, ValueError):
        return 0
    bad = [key for key in ids if len(key) != 1]
    if not bad:
        return 0
    backup = Path(str(meta) + ".orig")
    if not backup.exists():
        shutil.copy(meta, backup)
    for key in bad:
        del ids[key]
    tmp = meta.with_suffix(".part")
    tmp.write_text(json.dumps(data, ensure_ascii=False))
    os.replace(tmp, meta)
    return len(bad)


def synth_piper(text, out, length_scale="1.08"):
    """Run Piper once. Raises RuntimeError carrying Piper's real stderr when it fails."""
    command = piper_cmd()
    if command is None:
        raise RuntimeError("Piper isn't installed (mk welcome voice install)")
    problem = model_problem()
    if problem:
        raise RuntimeError(problem)
    if command == PIPER_BIN:
        fix_model_json()                      # (idempotent: a no-op once the keys are gone)
    try:
        done = subprocess.run([str(command), "-m", str(MODEL), "-f", str(out), "--length_scale", length_scale,
                               "--sentence_silence", "0.25"], input=text, text=True, capture_output=True,
                              timeout=90, env=piper_env())
    except (OSError, subprocess.SubprocessError) as error:
        raise RuntimeError(f"couldn't run {command}: {error}") from error
    if done.returncode != 0 or not Path(out).exists() or Path(out).stat().st_size < 1000:
        tail = "\n".join((done.stderr or "").strip().splitlines()[-8:]) or "(no error output)"
        raise RuntimeError(f"Piper exited {done.returncode}:\n{tail}")


def verify_piper():
    """(True, detail) only if Piper really synthesises a short sentence with the British model."""
    try:
        with tempfile.TemporaryDirectory() as tmp:
            out = Path(tmp) / "check.wav"
            synth_piper("Good morning.", out)
            return True, f"Piper · {MODEL.name} · {out.stat().st_size // 1024} KB test clip"
    except RuntimeError as error:
        return False, str(error)


def engine():
    if piper_ready():
        return "piper"
    return "espeak" if shutil.which("espeak-ng") else None


def pool_lines(c=None):
    """Every greeting the welcome can pick, filled in (greetings.conf + yours)."""
    c = c or conf()
    lines = [c["GREETING"]]
    for path in GREETING_FILES:
        try:
            for line in Path(path).read_text().splitlines():
                line = line.strip()
                if line and not line.startswith(("#", "[")):
                    lines.append(line)
        except OSError:
            pass
    return list(dict.fromkeys(greeting(c, line) for line in lines))


CACHE_VERSION = "v3-jsonfix1"       # bump to invalidate every cached greeting


def cache_path(eng, text):
    """A greeting's WAV: keyed by the renderer, the voice model and this code's version, so a clip made
    by espeak-ng, by another model or before the voice-JSON cleanup is never mistaken for Piper's."""
    model = MODEL.name if eng == "piper" else "-"
    key = hashlib.sha1(f"{CACHE_VERSION}|{eng}|{model}|{text}".encode()).hexdigest()
    return VOICE_CACHE / f"{key}.wav"


def note_render(eng, wav, text):
    """Which renderer, model and file made the greeting (state file + stderr, so the journal has it)."""
    line = f"mk-voice: renderer={eng} model={MODEL.name if eng == 'piper' else '-'} wav={wav}"
    print(line, file=sys.stderr)
    try:
        (VOICE_CACHE / "last-render.json").write_text(json.dumps(
            {"engine": eng, "model": MODEL.name if eng == "piper" else None, "wav": str(wav), "text": text}))
    except OSError:
        pass


def clear_cache():
    """Delete every cached greeting (they re-render on the next greeting or `mk-voice prepare`)."""
    n = 0
    for f in VOICE_CACHE.glob("*.wav"):
        f.unlink(missing_ok=True)
        n += 1
    return n


def render(text=None, force=False, strict=False):
    """Render a greeting to WAV once; later calls reuse it."""
    text = text or greeting()
    eng = engine()
    if not eng:
        return None
    wav = cache_path(eng, text)
    if not force and wav.exists():
        return wav
    VOICE_CACHE.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp:
        raw = Path(tmp) / "raw.wav"
        if eng == "piper":
            # A touch slower than Piper's default, with a short pause between
            # sentences: calm, not hurried. If it fails anyway, the greeting is
            # spoken by espeak-ng this time rather than not at all.
            try:
                synth_piper(text, raw)
            except RuntimeError as error:
                if strict or not shutil.which("espeak-ng"):
                    raise
                print(f"[-] The natural voice failed, so espeak-ng spoke instead. Piper said:\n    "
                      f"{str(error).replace(chr(10), chr(10) + '    ')}\n    Repair it: mk welcome voice install",
                      file=sys.stderr)
                eng = "espeak"
                # (the fallback is cached under espeak's own key: it must never sit under Piper's,
                # or every later greeting would replay the robotic clip without trying Piper again)
                wav = cache_path(eng, text)
        if eng != "piper":
            subprocess.run(["espeak-ng", "-v", "en-gb-x-rp", "-s", "148", "-p", "38", "-g", "3",
                            "-w", str(raw), text], capture_output=True, timeout=30, check=True)
        if shutil.which("sox"):
            # Piper already sounds natural: only even out the volume. Pitch
            # shifting and reverb made it sound processed and distorted. The
            # robotic espeak voice gets a gentle warm-up instead.
            effects = (["gain", "-3", "norm", "-1"] if eng == "piper" else
                       ["gain", "-4", "pitch", "-20", "bass", "+2", "treble", "+1", "norm", "-2"])
            subprocess.run(["sox", str(raw), str(wav), *effects, "pad", "0", "0.3"],
                           capture_output=True, timeout=30, check=True)
        else:
            shutil.copy(raw, wav)
    note_render(eng, wav, text)
    return wav


def prepare():
    """Render every line in advance (skips ones already done)."""
    done = 0
    for line in pool_lines():
        if render(line):
            done += 1
    return done


def wait_for_audio(seconds=12):
    """Right after login PipeWire may not be up yet: wait for it (a little)."""
    import time
    for _ in range(int(seconds * 4)):
        try:
            if subprocess.run(["pactl", "info"], capture_output=True, timeout=2).returncode == 0:
                # the server is up; the speakers (a sink) can appear a moment later
                sinks = subprocess.run(["pactl", "list", "short", "sinks"], capture_output=True, text=True, timeout=2)
                if sinks.stdout.strip():
                    return True
        except (OSError, subprocess.SubprocessError):
            return True  # no pactl: just try to play
        time.sleep(0.25)
    return False


def play(path):
    wait_for_audio()
    for player in ("pw-play", "paplay", "aplay"):
        if shutil.which(player):
            # Waited for, not started and forgotten: under systemd-run the unit
            # lives until the greeting has been spoken.
            for attempt in range(2):                 # once more if PipeWire wasn't quite ready
                if subprocess.run([player, str(path)], stdout=subprocess.DEVNULL,
                                  stderr=subprocess.DEVNULL).returncode == 0:
                    return True
                import time
                time.sleep(1.5)
            return False
    return False


def say(text=None, force=False):
    path = render(text, force=force)
    return bool(path) and play(path)


def install_natural_voice(progress=print):
    """Install Piper and the British "Alan" voice into ~/.local/share (no sudo)."""
    VOICE_DIR.mkdir(parents=True, exist_ok=True)
    venv = VOICE_DIR / "venv"
    if piper_cmd() is None:
        # (also after a Python upgrade: the old environment is rebuilt in place)
        if sys.version_info >= (3, 13):
            # Fedora 45's Python 3.15: pip's Piper can't run (no onnxruntime), so straight to the
            # standalone program (about 26 MB); a broken old environment goes
            shutil.rmtree(venv, ignore_errors=True)
            install_piper_binary(progress)
        else:
            progress("Creating the voice engine environment...")
            subprocess.run(["python3", "-m", "venv", "--clear", str(venv)], check=True)
            progress("Downloading Piper (about 200 MB)...")
            try:
                subprocess.run([str(venv / "bin/pip"), "install", "-q", "piper-tts"], check=True)
            except subprocess.CalledProcessError:
                # no Piper for this Python yet: the standalone program instead (about 26 MB)
                shutil.rmtree(venv, ignore_errors=True)
                install_piper_binary(progress)
    for url, dest in ((MODEL_URL, MODEL), (MODEL_URL + ".json", Path(str(MODEL) + ".json"))):
        if not dest.exists():
            progress(f"Downloading {dest.name}...")
            tmp = dest.with_suffix(dest.suffix + ".part")
            try:
                urllib.request.urlretrieve(url, tmp)
            except OSError as error:
                raise RuntimeError(f"couldn't download {url}: {error}") from error
            os.replace(tmp, dest)
    problem = model_problem()
    if problem:
        raise RuntimeError(f"The British voice isn't usable: {problem}")
    dropped = fix_model_json() if piper_cmd() == PIPER_BIN else 0
    if dropped:
        progress(f"Voice JSON: dropped {dropped} multi-codepoint diphthong keys the standalone Piper rejects (original kept as .orig)")
    progress("Testing Piper with a real sentence...")
    ok, detail = verify_piper()
    if not ok:
        raise RuntimeError(f"Piper was installed but cannot speak:\n{detail}")
    progress(f"Piper works: {detail}")
    clear_cache()                       # (clips from before Piper worked)
    progress("Rendering the greeting...")
    render(force=True, strict=True)
    return True


def install_piper_binary(progress=print):
    """Piper's standalone Linux release (the program and its own libraries) into
    the voice folder; unpacked into a fresh folder of its own, files only."""
    import tarfile
    dest = VOICE_DIR / "piper-bin"
    shutil.rmtree(dest, ignore_errors=True)
    dest.mkdir(parents=True)
    progress("Downloading Piper, the standalone program (about 26 MB)...")
    archive = VOICE_DIR / "piper-bin.tar.gz.part"
    try:
        urllib.request.urlretrieve(PIPER_BIN_URL, archive)
    except OSError as error:
        raise RuntimeError(f"couldn't download {PIPER_BIN_URL}: {error}") from error
    with tarfile.open(archive) as tar:
        tar.extractall(dest, filter="data")
    archive.unlink()
    if not PIPER_BIN.exists():
        raise RuntimeError("Piper's release didn't contain piper/piper")
    for name in ("piper", "espeak-ng"):
        if (PIPER_BIN.parent / name).exists():
            (PIPER_BIN.parent / name).chmod(0o755)


def remove_natural_voice():
    shutil.rmtree(VOICE_DIR, ignore_errors=True)
    render(force=True)
