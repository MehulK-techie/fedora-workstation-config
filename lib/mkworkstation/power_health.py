"""Power & Wake Health: what decides whether this computer sleeps, hibernates and comes back. Read-only.

  python3 power_health.py            level<TAB>line<TAB>what to do, one a line (mk doctor prints them)

Levels: ok, note (good to know, nothing to do), warn. Everything comes from /proc, /sys, systemctl and the journal;
nothing here talks to the graphics card (that would wake it). ROOT and RUN let the tests stand in for a computer."""
import os
import re
import subprocess
import sys
from pathlib import Path

NVIDIA_UNITS = ("nvidia-suspend", "nvidia-resume", "nvidia-hibernate", "nvidia-suspend-then-hibernate")
SETUP = "scripts/setup-hibernate.sh"
# what the kernel, systemd and nvidia-sleep.sh say when sleep or waking went wrong
TROUBLE = re.compile(r"PM: .*(fail|error|abort|timed? ?out|returns -\d+)|Some devices failed to (suspend|power down)|Freezing .* failed|"
                     r"Failed to (suspend|hibernate|put system to sleep|start (NVIDIA system|System (Suspend|Hibernate)))|"
                     r"nvidia-(suspend|resume|hibernate|sleep)\S*: .*([Ff]ail|[Ee]rror)|"
                     r"NVRM: (Xid|GPU .* (fallen off|has fallen))|nvidia .*PM: .*(fail|returns)|Hibernat\w+ .*(fail|not possible)|"
                     r"amdgpu .*(resume of IP block .* failed|suspend of IP block .* failed)", re.I)


def run(*cmd):
    """The command's output, or "" when it isn't there or fails with nothing to say."""
    try:
        return subprocess.run(cmd, capture_output=True, text=True, timeout=20, env={**os.environ, "LC_ALL": "C"}).stdout
    except (OSError, subprocess.TimeoutExpired):
        return ""


def read(path):
    try:
        return Path(path).read_text(errors="replace")
    except OSError:
        return ""


def chosen(text):
    """The one in brackets: "s2idle [deep]" -> "deep"."""
    found = re.search(r"\[(\S+)\]", text)
    return found.group(1) if found else text.strip()


# ---------------------------------------------------------------- Secure Boot
def secure_boot(root, run):
    said = run("mokutil", "--sb-state")
    if "enabled" in said:
        on = True
    elif "disabled" in said or "isn't supported" in said or "not supported" in said:
        on = False
    else:                                                    # (no mokutil: the firmware's own variable, its last byte)
        try:
            data = next(Path(root, "sys/firmware/efi/efivars").glob("SecureBoot-*")).read_bytes()
            on = data[-1:] == b"\1"
        except (StopIteration, OSError):
            on = None
    lock = chosen(read(root / "sys/kernel/security/lockdown"))
    locked = lock in ("integrity", "confidentiality")
    state = {True: "Secure Boot is on", False: "Secure Boot is off", None: "Secure Boot: couldn't tell"}[on]
    if locked:
        return locked, [("note", f"{state}, and the kernel is locked down ({lock}): it refuses to hibernate. Sleep isn't affected",
                         "Hibernating needs Secure Boot off in the firmware (check BitLocker's recovery key for Windows first)")]
    return locked, [("ok", f"{state}; the kernel allows hibernation", "")]


# ---------------------------------------------------------------- sleep
def sleep_mode(root):
    text = read(root / "sys/power/mem_sleep").strip()
    if not text:
        return [("warn", "This kernel offers no sleep (no /sys/power/mem_sleep)", "")]
    now, names = chosen(text), {"s2idle": "s2idle (modern standby)", "deep": "deep (S3)", "shallow": "shallow"}
    others = [m for m in re.findall(r"\w+", text) if m != now]
    return [("ok", f"Sleep mode: {names.get(now, now)}" + (f"; also here: {', '.join(others)}" if others else ", the only one here"), "")]


# ---------------------------------------------------------------- swap and hibernation
def swaps(root):
    """(name, kind, KiB) of each swap in use, from /proc/swaps (what swapon --show prints)."""
    return [(p[0], p[1], int(p[2])) for p in (line.split() for line in read(root / "proc/swaps").splitlines()[1:]) if len(p) >= 3]


def size(kib):
    return f"{kib / 1048576:.0f} GB" if kib >= 1048576 else f"{kib / 1024:.0f} MB"


def swapfile_offset(path, run):
    """Where the file starts on its disk, in pages (only root can ask; None: couldn't)."""
    out = run("btrfs", "inspect-internal", "map-swapfile", "-r", path).strip()
    if out.isdigit():
        return int(out)
    first = re.search(r"^\s*0:\s+\d+\.\.\s*\d+:\s+(\d+)\.\.", run("filefrag", "-v", path), re.M)
    return int(first.group(1)) if first else None


def hibernation(root, run, locked):
    used = swaps(root)
    lines = [("ok", "Swap: " + ", ".join(f"{n.removeprefix('/dev/')} ({size(k)}{', in memory' if 'zram' in n else ''})" for n, _t, k in used), "")] \
        if used else [("note", "No swap is in use", "")]
    disk = [s for s in used if "zram" not in s[0]]
    cmdline = read(root / "proc/cmdline")
    resume = re.search(r"\bresume=(\S+)", cmdline)
    offset = re.search(r"\bresume_offset=(\d+)", cmdline)
    if not disk:
        if resume:
            lines.append(("warn", "The kernel is told to resume from disk, but no disk swap is in use", f"See: {SETUP} --check"))
        else:
            lines.append(("note", "Hibernation isn't set up (no swap on disk), so the Hibernate buttons sleep instead",
                          "" if locked else f"To see what it would take, changing nothing: {SETUP} --dry-run"))
        return lines
    ram = int((re.search(r"MemTotal:\s+(\d+)", read(root / "proc/meminfo")) or [0, 0])[1])
    if sum(k for _n, _t, k in disk) < ram * 0.5:
        lines.append(("warn", f"The swap on disk is under half your memory ({size(ram)}): hibernating can fail when much is open", f"A larger one: sudo {SETUP} --apply --size {round(ram / 1048576)}"))
    for name, kind, _k in disk:
        if kind != "file":
            continue
        label = (run("stat", "-c", "%C", name).strip() or "?").split(":")
        if read(root / "sys/fs/selinux/enforce").strip() and len(label) > 2:
            if label[2] == "swapfile_t":
                lines.append(("ok", f"{name} has SELinux's swapfile_t label", ""))
            else:
                lines.append(("warn", f"{name} is labelled {label[2]}, not swapfile_t: SELinux stops hibernation", f"Run: sudo {SETUP} --apply"))
        if not resume or not offset:
            missing = " and ".join(n for n, found in (("resume=", resume), ("resume_offset=", offset)) if not found)
            lines.append(("warn", f"The kernel isn't told where {name} is (no {missing} on its command line)",
                          f"Restart if you've just set it up; else see: {SETUP} --check"))
            continue
        real = swapfile_offset(name, run)
        if real is None:
            lines.append(("note", f"resume= and resume_offset={offset[1]} are set; only root can check them against {name}", f"Run: sudo {SETUP} --check"))
        elif real == int(offset[1]):
            lines.append(("ok", f"resume_offset={real} matches {name}", ""))
        else:
            lines.append(("warn", f"resume_offset={offset[1]}, but {name} starts at {real}: hibernated work would be lost", f"Run: sudo {SETUP} --apply"))
    if not any(kind == "file" for _n, kind, _k in disk):
        lines.append(("ok", "The kernel resumes from " + resume[1], "") if resume else
                     ("note", "A swap partition and no resume=: systemd tells the next start where to look, through the firmware", ""))
    return lines


# ---------------------------------------------------------------- NVIDIA
def nvidia(root, run):
    params = dict(re.findall(r"^(\w+): (.*)$", read(root / "proc/driver/nvidia/params"), re.M))
    if not params:
        return []
    version = (re.search(r"(\d{3}\.\d+(\.\d+)?)", read(root / "proc/driver/nvidia/version")) or [""])[0]
    states = {u: (run("systemctl", "is-enabled", f"{u}.service").strip() or "not-found") for u in NVIDIA_UNITS}
    lines = []
    if params.get("UseKernelSuspendNotifiers") == "1":
        lines.append(("ok", f"NVIDIA {version} saves its own memory for sleep (NVreg_UseKernelSuspendNotifiers=1): it needs no services", ""))
        return lines
    keep = params.get("PreserveVideoMemoryAllocations") == "1"
    enabled = [u for u in NVIDIA_UNITS if states[u] in ("enabled", "static", "alias")]
    off = [u for u in NVIDIA_UNITS if states[u] in ("disabled", "masked")]
    lines.append(("ok" if keep else "note", f"NVIDIA {version}: NVreg_PreserveVideoMemoryAllocations={'1 (video memory is kept through sleep)' if keep else '0 (the default: windows can come back garbled)'}", ""))
    said = "; ".join(f"{word}: {', '.join(units)}" for word, units in (("on", enabled), ("off", off)) if units) or "none installed"
    if keep and (off or not enabled):
        need = [u for u in off if u != "nvidia-suspend-then-hibernate"] or ["nvidia-suspend", "nvidia-resume", "nvidia-hibernate"]
        lines.append(("warn", f"NVIDIA's sleep services ({said}): with that setting the card can't sleep without them",
                      "Run: sudo systemctl enable " + " ".join(f"{u}.service" for u in need)))
    else:
        lines.append(("ok" if keep else "note", f"NVIDIA's sleep services: {said}", ""))
    return lines


# ---------------------------------------------------------------- the journal
def journal(run, boot):
    """(lines about sleep that went wrong, did it fall asleep and never come back?) for one boot; None: can't read it."""
    text = run("journalctl", "-b", str(boot), "--no-pager", "-o", "short", "--no-hostname", "-q", "-g",
               "PM: |nvidia-|NVRM: |suspend|hibernat|amdgpu .*IP block")
    if not text.strip():
        head = run("journalctl", "-b", str(boot), "--no-pager", "-n", "1", "-q")
        return ([], False) if head.strip() else None
    trouble, asleep = [], False
    for line in text.splitlines():
        if "PM: suspend entry" in line or "PM: hibernation: hibernation entry" in line:
            asleep = True
        elif "PM: suspend exit" in line or "PM: hibernation: hibernation exit" in line:
            asleep = False
        if TROUBLE.search(line):
            trouble.append(line.strip())
    return trouble, asleep


def wakes(run):
    lines = []
    for boot, name in ((-1, "last time the computer was on"), (0, "since this start")):
        found = journal(run, boot)
        if found is None:
            if boot == -1:
                lines.append(("note", "No journal from the last time it was on", ""))
            continue
        trouble, asleep = found
        if boot == -1 and asleep:
            lines.append(("warn", "It went to sleep and never came back, so it had to be switched off", "The end of that journal: journalctl -b -1 -k -n 60"))
        if trouble:
            lines.append(("warn", f"{len(trouble)} sleep or wake error{'s' if len(trouble) > 1 else ''} {name}: {trouble[-1][:220]}",
                          f"All of them: journalctl -b {boot} -g 'PM: |nvidia-|NVRM: '"))
        elif not (boot == -1 and asleep):
            lines.append(("ok", f"No sleep or wake errors {name}", ""))
    return lines


def report(root=Path("/"), run=run):
    root = Path(root)
    locked, lines = secure_boot(root, run)
    return [*lines, *sleep_mode(root), *hibernation(root, run, locked), *nvidia(root, run), *wakes(run)]


if __name__ == "__main__":
    for level, text, fix in report():
        print(level, text, fix, sep="\t")
    sys.exit(0)
