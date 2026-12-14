"""Where MK's shared files are, from a clone or once installed by sync.sh."""
import os
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
# apps/common/mkcommon -> repo root (when run from a clone)
REPO = HERE.parent.parent.parent if (HERE.parent.parent.parent / "sync.sh").is_file() else None
DATA_HOME = Path(os.environ.get("XDG_DATA_HOME") or Path.home() / ".local/share")
CONFIG_HOME = Path(os.environ.get("XDG_CONFIG_HOME") or Path.home() / ".config")
MK_SHARE = DATA_HOME / "mk-workstation"
MK_CONFIG = CONFIG_HOME / "mk-workstation"


def shared(relative):
    """A repo file (config/..., theme/..., presets/...) from the clone first, then the install."""
    for base in (REPO, MK_SHARE):
        if base is not None and (base / relative).exists():
            return base / relative
    return (REPO or MK_SHARE) / relative


def add_lib_paths(app_file):
    """Put mkworkstation and mkcommon on sys.path for an app in bin/ (clone) or ~/.local/bin."""
    root = Path(app_file).resolve().parent.parent
    for candidate in (root / "lib", root / "apps/common", MK_SHARE / "lib"):
        if candidate.is_dir() and str(candidate) not in sys.path:
            sys.path.insert(0, str(candidate))
