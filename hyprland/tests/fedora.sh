#!/usr/bin/env bash
# hyprland/tests/fedora.sh: the CI check in a throwaway Fedora container, as root. It installs the
# packages setup-hyprland.sh names (so a wrong name fails here, not on the laptop), then checks the
# config with the real Hyprland, runs the sync twice, and uses every panel in the real Noctalia.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/../.."
[[ -n "${CI:-}" ]] || { echo "Only for CI: this installs packages." >&2; exit 2; }

echo "::group::Packages"
# the script's own lists, without running the script
eval "$(sed -n '/^COPR=/p; /^HYPR_PACKAGES=(/,/)/p; /^SESSION_PACKAGES=(/,/)/p' scripts/setup-hyprland.sh)"
dnf install -y --setopt=install_weak_deps=False dnf-plugins-core
dnf copr enable -y "$COPR"
dnf install -y --setopt=install_weak_deps=False "${HYPR_PACKAGES[@]}" "${SESSION_PACKAGES[@]}" \
    sway wtype lua ShellCheck gtk3 diffutils findutils glib2 procps-ng util-linux libcap \
    dbus-daemon systemd nautilus NetworkManager bluez wireplumber gnome-session-wayland-session mesa-dri-drivers
# a container may not run programs that carry a capability (both ask for cap_sys_nice)
for program in sway Hyprland; do
    setcap -r "$(readlink -f "$(command -v "$program")")" 2> /dev/null || true
done
echo "::endgroup::"

command -v noctalia
hyprland/tests/validate.sh
hyprland/tests/noctalia-load.sh

useradd -m mk
cp -r . /home/mk/repo
chown -R mk /home/mk/repo
# a config from another setup must be kept as .bak, and a second run must change nothing
runuser -u mk -- bash -euo pipefail -c '
    cd ~/repo
    mkdir -p ~/.config/hypr
    echo "-- mine" > ~/.config/hypr/hyprland.lua
    sum() { find ~/.config ~/.local/bin -type f -print0 | sort -z | xargs -0 md5sum; }
    ./scripts/sync-hyprland.sh > /tmp/sync.log 2>&1 || { cat /tmp/sync.log; exit 1; }
    grep -qx -- "-- mine" ~/.config/hypr/hyprland.lua.bak
    sum > /tmp/one
    ./scripts/sync-hyprland.sh > /dev/null 2>&1
    sum > /tmp/two
    diff /tmp/one /tmp/two
    echo "  ✓ sync-hyprland.sh: keeps your old file as .bak, and a second run changes nothing"
    mkdir -m 700 /tmp/mk-run
    export XDG_RUNTIME_DIR=/tmp/mk-run
    Hyprland --verify-config --config ~/.config/hypr/hyprland.lua
    ~/.local/bin/mk-hypr-doctor | tee /tmp/doctor
    ! grep -q "is missing\|Not synced\|No polkit\|too old" /tmp/doctor
'
echo "✔ Fedora $(rpm -E %fedora): packages, config, sync and shell"
