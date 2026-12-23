#!/usr/bin/env bash
# ==============================================================================
# MK Workstation: System Provisioning Engine (Root Scope)
# ==============================================================================
set -euo pipefail

usage() {
    cat << 'EOF'
Usage: ./setup.sh [PARTS...] [--no-face]   (asks for your password; sudo ./setup.sh works too)

Installs packages, repositories, codecs and Flatpaks, then applies the MK
desktop settings (sync.sh) for the user who ran sudo. Safe to run more than
once, and again after a Fedora upgrade. A log of every run is kept in
/var/log/mk-workstation-setup.log.

With no PARTS it does everything (--all). Name parts to do only those:
  --core      DNF settings, RPM Fusion, the package list, codecs, hardware, memory tuning
  --apps      Flatpaks, MK's system helpers, face unlock (Howdy)
  --shell     the desktop: extensions, settings, shortcuts, MK's apps (runs sync.sh as you)
  --hardware  the hardware profile (profiles/hardware/): codecs and video decoding for the
              GPUs found, Vulkan, GameMode, zram, SysRq, power modes; on a Legion also
              brightness, conservation, Fn Lock and the NVIDIA driver
  --legion    the same as --hardware --profile legion (any Lenovo with ideapad_acpi)
  --dev       developer tools (apps/dev-packages.txt); not part of --all
  --all       --core --apps --hardware --shell

  --profile auto|legion|generic   which hardware profile (default: config.json's "profile",
                                  else detected: profiles/hardware/detect.sh)
  --skip-apps  no Flatpaks and no MK app launchers (system tools and the desktop still sync)
  --dry-run    print what would change and change nothing (no sudo needed); --check is the same
  --snapshot   first take a Snapper snapshot of / to go back to (Btrfs, as Fedora installs it;
               installs snapper if needed)
  --no-face    Skip Howdy face unlock (it is also skipped when no camera exists)
  -h, --help   Show this help
EOF
}

INSTALL_FACE=1
PROFILE=auto
SKIP_APPS=0
DRY_RUN=0
SNAPSHOT=0
PARTS=()
ARGS=("$@")
while (( $# )); do
    case "$1" in
        --no-face) INSTALL_FACE=0 ;;
        --all) PARTS+=(core apps hardware shell) ;;
        --core|--apps|--shell|--dev|--hardware) PARTS+=("${1#--}") ;;
        --legion) PARTS+=(hardware); PROFILE=legion ;;
        --profile) PROFILE=${2:-}; shift ;;
        --profile=*) PROFILE=${1#--profile=} ;;
        --skip-apps) SKIP_APPS=1 ;;
        --dry-run|--check) DRY_RUN=1 ;;
        --snapshot) SNAPSHOT=1 ;;
        -h|--help) usage; exit 0 ;;
        *) echo "[-] Unknown option: $1" >&2; usage >&2; exit 2 ;;
    esac
    shift
done
case "$PROFILE" in
    auto|legion|generic) ;;
    *) echo "[-] --profile takes auto, legion or generic (got: ${PROFILE:-nothing})" >&2; exit 2 ;;
esac
(( ${#PARTS[@]} )) || PARTS=(core apps hardware shell)
# want PART: true when this run includes it
want() {
    local p
    for p in "${PARTS[@]}"; do [[ "$p" == "$1" ]] && return 0; done
    return 1
}

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

# --dry-run: the plan, with nothing changed (and no sudo needed)
if (( DRY_RUN )); then
    REAL_USER="${SUDO_USER:-$USER}"
    USER_HOME=$(getent passwd "$REAL_USER" | cut -d: -f6)
    export MK_USER_HOME="$USER_HOME" DRY_RUN
    # shellcheck source=core/lib.sh
    . "$SCRIPT_DIR/core/lib.sh"
    RESOLVED=$(mk_resolve_profile "$PROFILE")
    echo "[dry-run] MK Workstation setup: nothing will be changed"
    echo "    Parts:   ${PARTS[*]}"
    (( SNAPSHOT )) && echo "    [dry-run] take a Snapper snapshot of / first"
    echo "    Profile: $RESOLVED ($(mk_profile_script "$RESOLVED"))"
    if want core; then
        echo "==> core"
        mapfile -t PKGS < <(grep -vE '^\s*(#|$)' "$SCRIPT_DIR/apps/dnf-packages.txt" 2> /dev/null || true)
        MISSING=()
        for p in "${PKGS[@]}"; do rpm -q "$p" &> /dev/null || MISSING+=("$p"); done
        echo "    [dry-run] dnf.conf: max_parallel_downloads=$(mk_config_get hardware.dnfParallelDownloads 10), fastestmirror, defaultyes"
        rpm -q rpmfusion-free-release &> /dev/null || echo "    [dry-run] add RPM Fusion free and nonfree"
        echo "    [dry-run] install ${#MISSING[@]} of ${#PKGS[@]} packages: ${MISSING[*]:-none}"
        echo "    [dry-run] write /etc/sysctl.d/99-mk-desktop.conf, systemd shutdown drop-ins, faillock (5 tries)"
    fi
    if want apps && (( !SKIP_APPS )); then
        echo "==> apps"
        while read -r app; do
            flatpak info --system "$app" &> /dev/null || echo "    [dry-run] flatpak install $app"
        done < <(grep -vE '^\s*(#|$)' "$SCRIPT_DIR/apps/flatpaks.txt" 2> /dev/null || true)
        echo "    [dry-run] install MK's polkit helpers to /usr/local/libexec"
        echo "    [dry-run] Zen Browser: system uBlock Origin policy (browser/zen/sync-zen.sh apply, as root)"
    fi
    if want hardware; then
        bash "$(mk_profile_script "$RESOLVED")" --dry-run
    fi
    if want shell; then
        SYNC_ARGS=(--dry-run)
        (( SKIP_APPS )) && SYNC_ARGS+=(--skip-apps)
        echo "==> shell (sync.sh as $REAL_USER)"
        "$SCRIPT_DIR/sync.sh" "${SYNC_ARGS[@]}" || true
    fi
    exit 0
fi

# ./setup.sh works too: it asks for your password and runs itself with sudo,
# keeping you as the desktop user whose settings get applied.
if [[ $EUID -ne 0 ]]; then
    echo "[*] setup.sh needs administrator rights; asking sudo..."
    exec sudo --preserve-env=DISPLAY,WAYLAND_DISPLAY "$0" "${ARGS[@]}"
fi

# shellcheck source=/dev/null
. /etc/os-release
if [[ "${ID:-}" != "fedora" ]]; then
    echo "[-] Error: This suite supports Fedora only (found: ${PRETTY_NAME:-unknown})." >&2
    exit 1
fi
if [[ -e /run/ostree-booted ]]; then
    echo "[-] Error: Fedora Atomic (Silverblue, Kinoite, ...) installs packages with rpm-ostree," >&2
    echo "    which this script doesn't support. Use Fedora Workstation." >&2
    exit 1
fi

LOG_FILE="/var/log/mk-workstation-setup.log"
exec > >(tee -a "$LOG_FILE") 2>&1
echo "[+] $(date -Is) MK Workstation setup started (log: $LOG_FILE)"

REAL_USER="${SUDO_USER:-$USER}"
REAL_UID=$(id -u "$REAL_USER")
USER_HOME=$(getent passwd "$REAL_USER" | cut -d: -f6)
USER_RUNTIME="/run/user/$REAL_UID"
WARNINGS=()
# The shared library (run, put, mk_config_get, the hardware profiles), reading the desktop
# user's ~/.config/mk-workstation/config.json. setup.sh's own ensure_pkgs below replaces its one.
export MK_USER_HOME="$USER_HOME"
# shellcheck source=core/lib.sh
. "$SCRIPT_DIR/core/lib.sh"
DNF_PARALLEL=$(mk_config_get hardware.dnfParallelDownloads 10)
[[ "$DNF_PARALLEL" =~ ^[0-9]+$ ]] && (( DNF_PARALLEL >= 1 && DNF_PARALLEL <= 20 )) || DNF_PARALLEL=10

# Run a command as the desktop user inside their live session. Under sudo the
# session bus address is lost, so gsettings would otherwise write nowhere.
as_user() {
    sudo -u "$REAL_USER" env \
        HOME="$USER_HOME" \
        XDG_RUNTIME_DIR="$USER_RUNTIME" \
        DBUS_SESSION_BUS_ADDRESS="unix:path=$USER_RUNTIME/bus" \
        "$@"
}

# Install packages only if missing, recording failures instead of aborting.
ensure_pkgs() {
    local missing=() pkg
    for pkg in "$@"; do
        rpm -q "$pkg" &>/dev/null || missing+=("$pkg")
    done
    (( ${#missing[@]} )) || return 0
    dnf install -y "${missing[@]}" || WARNINGS+=("Could not install: ${missing[*]}")
}

echo "[+] Initializing System Provisioning..."

# A way back, when asked for: never by default (snapshots take space, and /home isn't in it).
if (( SNAPSHOT )); then
    if [[ "$(findmnt -no FSTYPE /)" != btrfs ]]; then
        WARNINGS+=("No snapshot taken: / isn't on Btrfs")
    else
        ensure_pkgs snapper
        snapper -c root get-config &> /dev/null || snapper -c root create-config / || true
        if number=$(snapper -c root create --type single --cleanup-algorithm number --print-number \
            --description "before MK setup"); then
            echo "==> Snapshot $number of / taken (what changed since: sudo snapper -c root status $number..0;"
            echo "    put files back: sudo snapper -c root undochange $number..0)"
        else
            echo "[-] The snapshot didn't work, so nothing was changed. Run again without --snapshot to go on." >&2
            exit 1
        fi
    fi
fi

if want core; then
# 1. Deduplicate & optimize DNF
DNF_CONF="/etc/dnf/dnf.conf"
if [[ -f "$DNF_CONF" ]]; then
    echo "==> Configuring DNF performance flags..."
    [[ -f "${DNF_CONF}.bak" ]] || cp -a "$DNF_CONF" "${DNF_CONF}.bak"
    dnf_conf_set "$DNF_CONF" "max_parallel_downloads=$DNF_PARALLEL" fastestmirror=True defaultyes=True
fi

# 2. Repositories: RPM Fusion and Microsoft's VS Code repo
echo "==> Verifying repositories..."
FEDORA_VER=$(rpm -E %fedora)
if ! rpm -q rpmfusion-free-release rpmfusion-nonfree-release >/dev/null 2>&1; then
    dnf install -y \
        "https://mirrors.rpmfusion.org/free/fedora/rpmfusion-free-release-${FEDORA_VER}.noarch.rpm" \
        "https://mirrors.rpmfusion.org/nonfree/fedora/rpmfusion-nonfree-release-${FEDORA_VER}.noarch.rpm"
fi
if [[ ! -f /etc/yum.repos.d/vscode.repo ]]; then
    rpm --import https://packages.microsoft.com/keys/microsoft.asc
    cat > /etc/yum.repos.d/vscode.repo << 'EOF'
[code]
name=Visual Studio Code
baseurl=https://packages.microsoft.com/yumrepos/vscode
enabled=1
autorefresh=1
type=rpm-md
gpgcheck=1
gpgkey=https://packages.microsoft.com/keys/microsoft.asc
EOF
fi

fi  # (core)

if want apps; then
# 3. Howdy face unlock (optional; needs a camera)
if (( !INSTALL_FACE )); then
    echo "==> Skipping Howdy face unlock (--no-face)."
elif ! compgen -G "/dev/video*" >/dev/null; then
    WARNINGS+=("No camera found; skipped Howdy face unlock")
else
    echo "==> Installing Howdy face authentication..."
    # The COPR may lag behind new Fedora releases; report it instead of aborting setup.
    if ! { dnf copr enable -y principis/howdy && dnf install -y howdy; }; then
        WARNINGS+=("Howdy could not be installed (COPR principis/howdy may not support Fedora ${FEDORA_VER} yet); sudo ./register-face.sh sets up MK's own face engine instead")
        # A COPR with no build for this release would make every later dnf run fail to
        # fetch its metadata: switch it off again unless Howdy did get installed.
        rpm -q howdy &> /dev/null || dnf copr disable -y principis/howdy &> /dev/null || true
    fi
fi

fi  # (apps)

if want core; then
# 4. Batch Package Installation from Declarative Manifest
if [[ -f "$SCRIPT_DIR/apps/dnf-packages.txt" ]]; then
    echo "==> Installing packages from apps/dnf-packages.txt..."
    mapfile -t PACKAGES < <(grep -vE '^\s*(#|$)' "$SCRIPT_DIR/apps/dnf-packages.txt" || true)
    # One conflicting package mustn't stop the rest of setup: it's reported below instead.
    if (( ${#PACKAGES[@]} )); then
        dnf install -y --skip-unavailable "${PACKAGES[@]}" || WARNINGS+=("dnf couldn't install the package list in one go; see the log")
    fi
    for pkg in "${PACKAGES[@]}"; do
        rpm -q --whatprovides "$pkg" >/dev/null 2>&1 || WARNINGS+=("DNF package not installed: $pkg")
    done
fi

fi  # (core)

if want apps; then
# mk lock: the polkit action that asks "is it you?" (fingerprint or your
# password) before a locked app starts or a locked folder opens.
install -m 644 "$SCRIPT_DIR/assets/polkit/io.github.mehulk.mk-lock.policy" /usr/share/polkit-1/actions/
# mk optimize ram / top bar "Free cached memory": no password for the person
# at the computer (a no-argument helper; see its policy file).
install -m 644 "$SCRIPT_DIR/assets/polkit/io.github.mehulk.mk-drop-caches.policy" /usr/share/polkit-1/actions/
install -D -m 755 "$SCRIPT_DIR/assets/libexec/mk-drop-caches" /usr/local/libexec/mk-drop-caches
# Its root-only key store for locked folders (keys released after that check).
install -D -m 755 "$SCRIPT_DIR/assets/libexec/mk-lock-key" /usr/local/libexec/mk-lock-key
# mk security: its root half (read-only scan; fixes only when asked by name).
install -D -m 755 "$SCRIPT_DIR/assets/libexec/mk-security-scan" /usr/local/libexec/mk-security-scan
# Its twin for fixes (same script; it does only what its name says). The scan
# needs no password at the computer (it only reads); fixes ask an admin.
install -D -m 755 "$SCRIPT_DIR/assets/libexec/mk-security-scan" /usr/local/libexec/mk-security-fix
install -m 644 "$SCRIPT_DIR/assets/polkit/io.github.mehulk.mk-security.policy" /usr/share/polkit-1/actions/
# WACK Sonoma Live Lockscreen's "Sync Refresh Rate to GDM" button: your display
# settings for the login screen, through pkexec (asks an admin). Root-owned here,
# so nothing in your home is ever run as root.
install -D -o root -g root -m 755 "$SCRIPT_DIR/scripts/setup-system-optimizations.sh" /usr/local/libexec/mk-gdm-monitors
# In-app Face ID (MK Notes' lock, the MK unlock dialog): a socket-activated
# root helper that checks the calling user's own face through the face-only
# PAM service mk-auth (MK's OpenCV engine). Only once face unlock is set up
# (sudo ./scripts/setup-face-auth.sh installs the engine, its models and this).
if [[ -x /usr/local/libexec/mk-face ]]; then
    install -D -m 755 "$SCRIPT_DIR/assets/libexec/mk-face-auth" /usr/local/libexec/mk-face-auth
    install -m 644 "$SCRIPT_DIR/assets/pam/mk-auth" /etc/pam.d/mk-auth
    install -m 644 "$SCRIPT_DIR/assets/systemd/mk-face-auth.socket" "$SCRIPT_DIR/assets/systemd/mk-face-auth@.service" /etc/systemd/system/
    systemctl daemon-reload
    systemctl enable --now mk-face-auth.socket &> /dev/null || WARNINGS+=("In-app Face ID socket didn't start")
    # the engine itself, refreshed, and its warm on-demand service (loaded for 2 minutes around a check)
    install -D -m 755 "$SCRIPT_DIR/assets/libexec/mk-face" /usr/local/libexec/mk-face
    install -m 644 "$SCRIPT_DIR/assets/systemd/mk-face.socket" "$SCRIPT_DIR/assets/systemd/mk-face.service" /etc/systemd/system/
    systemctl daemon-reload
    systemctl enable --now mk-face.socket &> /dev/null || WARNINGS+=("The warm face engine's socket didn't start")
    systemctl try-restart mk-face.service &> /dev/null || true
fi

fi  # (apps)

if want core; then
# Apps MK replaced: gThumb (Loupe, GNOME's image viewer, opens images now). And every camera app
# but GNOME's own Camera (snapshot): Kamoso (with the KDE/Qt libraries it pulls in, removed along
# with it), Cheese, Guvcview, DroidCam and Camera Controls duplicated it in the app grid.
# (MK's Photo Booth only needs v4l-utils.)
REMOVE_PKGS=(gthumb kamoso cheese guvcview droidcam cameractrls)
# IBus Typing Booster runs in the background (about 100 MB) even when it isn't
# one of your input sources; the MK emoji board (Super+.) covers emoji. Kept
# when you use it as an input source.
if [[ "$REAL_USER" != root ]] && ! as_user gsettings get org.gnome.desktop.input-sources sources 2> /dev/null | grep -q typing-booster; then
    REMOVE_PKGS+=(ibus-typing-booster)
fi
for pkg in "${REMOVE_PKGS[@]}"; do
    if rpm -q "$pkg" &>/dev/null; then
        echo "==> Removing $pkg (replaced)..."
        dnf remove -y "$pkg" || WARNINGS+=("Could not remove $pkg")
    fi
done

# 5. Multimedia codecs and hardware video decoding: the hardware profile does these now
#    (profiles/hardware/generic.sh, for the GPUs this computer really has), part "hardware".

fi  # (core)

if want apps; then
# 6. Flathub Core Runtime
echo "==> Configuring Flathub..."
flatpak remote-add --system --if-not-exists flathub https://dl.flathub.org/repo/flathub.flatpakrepo
if (( SKIP_APPS )); then
    echo "    [*] --skip-apps: no Flatpaks"
elif [[ -f "$SCRIPT_DIR/apps/flatpaks.txt" ]]; then
    while IFS= read -r app || [[ -n "$app" ]]; do
        [[ -z "$app" || "$app" =~ ^# ]] && continue
        flatpak install --system -y --noninteractive flathub "$app" || WARNINGS+=("Flatpak failed to install: $app")
    done < "$SCRIPT_DIR/apps/flatpaks.txt"
fi
# Camera Controls came as a Flatpak (an earlier apps/flatpaks.txt): gone too, as a duplicate camera app
app=hu.irl.cameractrls
if flatpak info --system "$app" &> /dev/null; then
    echo "==> Removing $app (duplicate camera app)..."
    flatpak uninstall --system -y --noninteractive "$app" || WARNINGS+=("Could not remove Flatpak $app")
fi
flatpak update --system -y --noninteractive || WARNINGS+=("Flatpak update failed")
# Zen Browser (browser/zen/): as root, the system-wide uBlock Origin policy for the Flatpak;
# your profile, Flatpak overrides and default browser are set as you, by sync.sh in the shell
# part (or right here when this run has no shell part)
"$SCRIPT_DIR/browser/zen/sync-zen.sh" apply || WARNINGS+=("Zen Browser policy not installed (browser/zen/sync-zen.sh apply)")
if ! want shell && [[ "$REAL_USER" != root ]]; then
    as_user "$SCRIPT_DIR/browser/zen/sync-zen.sh" apply || WARNINGS+=("Zen Browser settings not applied (browser/zen/sync-zen.sh apply)")
fi

fi  # (apps)

if want core; then
# 7. Hardware / SELinux Permissions
# Howdy, where it's installed, checks faces inside GDM's worker: its camera rule (register-face.sh).
if [[ -e /usr/lib64/security/pam_howdy.so || -e /usr/lib/security/pam_howdy.so ]] &&
    command -v getenforce &> /dev/null && [[ "$(getenforce)" != Disabled ]]; then
    "$SCRIPT_DIR/register-face.sh" --selinux || WARNINGS+=("Howdy's SELinux camera rule wasn't installed")
fi
# The lock screen's face check (GDM, confined as xdm_t) reaches MK's warm face engine through one
# SELinux rule (Fedora 45 has no authlogin_camera boolean any more); only once face unlock is set up.
if [[ -x /usr/local/libexec/mk-face ]] && command -v getenforce &>/dev/null && [[ "$(getenforce)" != Disabled ]]; then
    echo "==> SELinux: the lock screen's face check..."
    "$SCRIPT_DIR/scripts/setup-face-auth.sh" --selinux || WARNINGS+=("The lock screen's SELinux rule for face unlock wasn't installed")
fi

# 7b. Hardware this computer actually has (detected, so any laptop gets what it needs)
echo "==> Detecting hardware..."
# Fingerprint reader: login, lock screen and sudo. scripts/fingerprint-pam.sh
# turns on authselect's with-fingerprint and keeps gdm-password off the reader
# (backing it up first), so the lock screen's finger prompt isn't refused.
if gdbus call --system --dest net.reactivated.Fprint \
        --object-path /net/reactivated/Fprint/Manager \
        --method net.reactivated.Fprint.Manager.GetDevices 2>/dev/null | grep -q 'Device/'; then
    echo "    Fingerprint reader found"
    "$SCRIPT_DIR/scripts/fingerprint-pam.sh" \
        || WARNINGS+=("Fingerprint setup incomplete; see the messages above (sudo scripts/fingerprint-pam.sh)")
    if ! sudo -u "$REAL_USER" fprintd-list "$REAL_USER" 2>/dev/null | grep -q '^ - '; then
        WARNINGS+=("Fingerprint reader ready, but no finger is enrolled: run 'mk fingerprint'")
    fi
fi
# Bluetooth and Airplane mode: systemd-rfkill keeps each radio's on/off
# state across reboots. Masked, Bluetooth can come up blocked at every boot.
if systemctl is-enabled systemd-rfkill.service 2>/dev/null | grep -q masked; then
    echo "    Radios: unmasking systemd-rfkill (Bluetooth/Airplane state survives reboots)"
    systemctl unmask systemd-rfkill.service systemd-rfkill.socket \
        || WARNINGS+=("Could not unmask systemd-rfkill")
    systemctl enable --now systemd-rfkill.socket 2>/dev/null || true
fi
# 2-in-1 laptops: the sensor service GNOME uses for auto-rotation and tablet mode.
case "$(hostnamectl chassis 2>/dev/null)" in
    convertible|tablet)
        echo "    2-in-1 detected: screen rotation and tablet mode"
        ensure_pkgs iio-sensor-proxy
        ;;
esac
# Login screen in your resolution and scaling, so logging in doesn't flash
# through a display mode change between the login screen and the desktop.
USER_MONITORS="$USER_HOME/.config/monitors.xml"
GDM_MONITORS="/var/lib/gdm/.config/monitors.xml"
if [[ -f "$USER_MONITORS" ]] && id gdm &>/dev/null && ! cmp -s "$USER_MONITORS" "$GDM_MONITORS"; then
    echo "    Login screen: using your display layout"
    [[ -f "$GDM_MONITORS" && ! -f "$GDM_MONITORS.bak" ]] && cp -a "$GDM_MONITORS" "$GDM_MONITORS.bak"
    install -d -o gdm -g gdm -m 700 "$(dirname "$GDM_MONITORS")"
    install -o gdm -g gdm -m 644 "$USER_MONITORS" "$GDM_MONITORS"
    restorecon "$GDM_MONITORS" 2>/dev/null || true
fi

# 7b-2. Wrong-password lockout: 5 failed attempts within 15 minutes lock the
# account for 5 minutes (pam_faillock, through authselect). Fingerprint and
# face unlock still work while it's locked; the lock ends by itself, or
# early with: faillock --user NAME --reset (as root).
if authselect current &>/dev/null; then
    echo "==> Login lockout after 5 failed passwords..."
    if ! authselect current | grep -q with-faillock; then
        authselect enable-feature -b with-faillock || WARNINGS+=("Could not enable with-faillock")
    fi
    FAILLOCK_CONF=/etc/security/faillock.conf
    if [[ -f "$FAILLOCK_CONF" ]]; then
        [[ -f "$FAILLOCK_CONF.bak" ]] || cp -a "$FAILLOCK_CONF" "$FAILLOCK_CONF.bak"
        # Drop our keys wherever they are, then add them once: no duplicates on re-runs.
        sed -i -E '/^[[:space:]]*(deny|unlock_time|fail_interval)[[:space:]]*=/d; /^# MK Workstation lockout$/d' "$FAILLOCK_CONF"
        printf '# MK Workstation lockout\ndeny = 5\nfail_interval = 900\nunlock_time = 300\n' >> "$FAILLOCK_CONF"
    fi
fi

# 7b-3. Shutting down: systemd asks every service and app to close (SIGTERM),
# waits, then stops what's left (SIGKILL). Fedora waits up to 45 s per
# service, which looks like a frozen power-off; 15 s is plenty for apps to
# save and close cleanly. Our own drop-in files: delete them to undo.
echo "==> Quicker, clean power-off (15 s for apps to close)..."
for scope in system user; do
    install -d "/etc/systemd/$scope.conf.d"
    printf '# MK Workstation (setup.sh): apps get 15 s to close at power-off\n[Manager]\nDefaultTimeoutStopSec=15s\n' \
        > "/etc/systemd/$scope.conf.d/90-mk-shutdown.conf"
done
systemctl daemon-reload

# 7c. Smooth under heavy load: memory and disk-write tuning for a desktop.
# Fedora swaps to zram (compressed RAM, very fast), so swapping early is cheap
# and beats dropping cached files that then have to be read back from disk;
# small dirty-write limits stop big copies from stalling everything at once.
# Our own file (sorts last, so it wins); remove it to go back to the defaults.
echo "==> Tuning memory and disk writes for a responsive desktop..."
SYSCTL_FILE="/etc/sysctl.d/99-mk-desktop.conf"
cat > "$SYSCTL_FILE" << 'SYSCTL'
# MK Workstation: responsive desktop under heavy load (setup.sh writes this file)
# zram swap is fast: swap anonymous memory before evicting the file cache
vm.swappiness = 180
# read one page at a time from zram, not 8 (it has no seek cost)
vm.page-cluster = 0
# keep directory and inode caches a bit longer
vm.vfs_cache_pressure = 50
# reclaim in the background, early and steadily (kswapd), instead of stalling whichever
# program asks for memory next (the desktop, mid-animation): no sudden boosts, a wider margin
vm.watermark_boost_factor = 0
vm.watermark_scale_factor = 125
# write back in small batches: no multi-second stalls after a big copy
vm.dirty_bytes = 268435456
vm.dirty_background_bytes = 67108864
# editors (VS Code) watch every file of a project: room for big repos.
# Each watch costs ~1 KB of kernel memory only while it's in use.
fs.inotify.max_user_watches = 524288
fs.inotify.max_user_instances = 1024
SYSCTL
# A sysctl file that sorts after ours and sets swappiness back (99-swappiness.conf: 10 made the
# kernel throw out programs' code pages under pressure instead of compressing idle memory
# into zram: hitches whenever RAM filled up). Moved aside, never deleted; an older .bak is kept.
stray=/etc/sysctl.d/99-swappiness.conf
if [[ -f "$stray" ]]; then
    if [[ -e "$stray.bak" ]]; then
        mv "$stray" "$stray.bak.$(date +%Y%m%d%H%M%S)"
    else
        mv "$stray" "$stray.bak"
    fi
    echo "    [+] Moved aside $stray (it overrode the zram swappiness)"
fi
if swapon --show=NAME --noheadings 2> /dev/null | grep -q zram; then
    sysctl --system > /dev/null && echo "    [+] Applied (zram swap found)"
else
    # Without zram, swapping goes to disk: keep the kernel's usual eagerness.
    sed -i 's/^vm.swappiness = 180/vm.swappiness = 60/; s/^vm.page-cluster = 0/vm.page-cluster = 3/' "$SYSCTL_FILE"
    sysctl --system > /dev/null && echo "    [+] Applied (disk swap: swappiness 60)"
fi

# The desktop's own memory, kept: GNOME Shell, the compositor's threads and PipeWire live in
# the session slice, which uresourced (Fedora's own) shields from reclaim for the person at
# the computer, by default only 250 MB of it. Raised to what that slice really uses (~600 MB):
# 512 MB never reclaimed, up to 1 GB reclaimed last. A build or a browser filling the RAM
# then pages out its own memory, not the desktop's.
URES=/etc/uresourced.conf
if [[ -f "$URES" ]]; then
    [[ -e "$URES.bak" ]] || cp -a "$URES" "$URES.bak"
    set_ures() {    # set_ures SECTION KEY VALUE: the key in that section, uncommented, once
        local section=$1 key=$2 value=$3
        if sed -n "/^\[$section\]/,/^\[/p" "$URES" | grep -qE "^#?$key="; then
            sed -i "/^\[$section\]/,/^\[/ s|^#\?$key=.*|$key=$value|" "$URES"
        else
            sed -i "/^\[$section\]/a $key=$value" "$URES"
        fi
    }
    set_ures Global MaxMemoryMin "10%"
    set_ures Global MaxMemoryLow "15%"
    set_ures ActiveUser MemoryMin 512M
    set_ures ActiveUser MemoryLow 1G
    systemctl try-restart uresourced.service &> /dev/null || true
    echo "    [+] Desktop session memory protected (512 MB kept, 1 GB reclaimed last)"
fi
# The kernel's page ageing (MGLRU): pages used in the last second are never reclaimed, which
# stops the thrash-and-freeze when memory runs out (the out-of-memory killer acts instead).
if [[ -e /sys/kernel/mm/lru_gen/min_ttl_ms ]]; then
    echo 'w /sys/kernel/mm/lru_gen/min_ttl_ms - - - - 1000' > /etc/tmpfiles.d/mk-lru-gen.conf
    systemd-tmpfiles --create /etc/tmpfiles.d/mk-lru-gen.conf &> /dev/null || true
    echo "    [+] Recently used memory is never reclaimed (MGLRU min_ttl 1 s)"
fi

# 8. Firmware: report available updates, never flash automatically
if command -v fwupdmgr &>/dev/null; then
    echo "==> Checking for firmware updates..."
    fwupdmgr refresh --force &>/dev/null || true
    if fwupdmgr get-updates --no-unreported-check --no-metadata-check < /dev/null &>/dev/null; then
        WARNINGS+=("Firmware updates are available: review and apply them with 'fwupdmgr update'")
    fi
fi

fi  # (core)

# 8c. Developer tools (--dev only): apps/dev-packages.txt
if want dev && [[ -f "$SCRIPT_DIR/apps/dev-packages.txt" ]]; then
    echo "==> Installing developer tools from apps/dev-packages.txt..."
    mapfile -t DEV_PACKAGES < <(grep -vE '^\s*(#|$)' "$SCRIPT_DIR/apps/dev-packages.txt" || true)
    if (( ${#DEV_PACKAGES[@]} )); then
        dnf install -y --skip-unavailable "${DEV_PACKAGES[@]}" || WARNINGS+=("Some developer tools didn't install; see the log")
    fi
fi

# 8b. The hardware profile (profiles/hardware/): generic, or the Lenovo Legion one
if want hardware; then
    RESOLVED=$(mk_resolve_profile "$PROFILE") || RESOLVED=generic
    echo "==> Hardware profile: $RESOLVED"
    bash "$(mk_profile_script "$RESOLVED")" || WARNINGS+=("Hardware profile $RESOLVED incomplete (sudo ./setup.sh --hardware)")
fi

if want shell; then
# 9. Desktop settings, applied as the desktop user (sync.sh is the single source)
if [[ "$REAL_USER" == "root" ]]; then
    WARNINGS+=("Run via sudo from your desktop user to apply GNOME settings")
elif [[ ! -S "$USER_RUNTIME/bus" ]]; then
    WARNINGS+=("No GNOME session for $REAL_USER; log into GNOME and run ./sync.sh to apply desktop settings")
else
    echo "==> Applying desktop settings for $REAL_USER..."
    SYNC_ARGS=()
    (( SKIP_APPS )) && SYNC_ARGS+=(--skip-apps)
    as_user "$SCRIPT_DIR/sync.sh" "${SYNC_ARGS[@]}" || WARNINGS+=("Desktop settings failed; run ./sync.sh from your GNOME terminal")
fi

fi  # (shell)

if (( ${#WARNINGS[@]} )); then
    echo "⚠ Completed with warnings:"
    printf '    - %s\n' "${WARNINGS[@]}"
fi
echo "✔ Setup complete. Log out and back in to load extensions."
if (( INSTALL_FACE )) && [[ ! -x /usr/local/libexec/mk-face ]]; then
    echo "  Optional: sudo ./register-face.sh to set up face unlock (sudo, the lock screen, login)."
fi
