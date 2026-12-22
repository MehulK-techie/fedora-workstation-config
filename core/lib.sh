#!/usr/bin/env bash
# core/lib.sh: the shell library setup.sh, sync.sh and profiles/hardware/*.sh share.
# Source it; it defines functions only and changes nothing by itself.
#
#   MK_REPO           the repository root (set here)
#   DRY_RUN=1         run() prints commands instead of running them
#   mk_log / mk_warn  messages ("    [+] ..." / collected warnings)
#   run CMD...        a command that changes the system (honours DRY_RUN)
#   put FILE CONTENT  write our own file only when it differs (honours DRY_RUN)
#   backup_once FILE  FILE.bak, made once and never overwritten (CLAUDE.md rule)
#   dnf_conf_set FILE KEY=VALUE...   each key once in dnf.conf's [main]
#   ensure_pkgs P...  dnf install the missing ones (honours DRY_RUN)
#   mk_config_get KEY [DEFAULT]   a value from the user's config.json (or the defaults)
#   mk_detect_profile             legion | generic (profiles/hardware/detect.sh)
# shellcheck disable=SC2034  # (variables here are used by the scripts that source it)

MK_REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DRY_RUN=${DRY_RUN:-0}
MK_WARNINGS=()
# Whose config.json to read: the desktop user (setup.sh runs as root under sudo).
MK_USER_HOME=${MK_USER_HOME:-${USER_HOME:-$HOME}}

mk_log() { if (( DRY_RUN )); then printf '    [dry-run] then: %s\n' "$*"; else printf '    [+] %s\n' "$*"; fi; }
mk_info() { printf '    [=] %s\n' "$*"; }
mk_warn() { MK_WARNINGS+=("$*"); printf '    [!] %s\n' "$*" >&2; }

run() {
    if (( DRY_RUN )); then
        printf '    [dry-run] %s\n' "$*"
        return 0
    fi
    "$@"
}

# put FILE CONTENT: returns 0 when it wrote (or would write), 1 when FILE already had CONTENT
put() {
    local file=$1 content=$2
    if [[ -f "$file" ]] && [[ "$(cat "$file")" == "$content" ]]; then
        return 1
    fi
    if (( DRY_RUN )); then
        printf '    [dry-run] write %s\n' "$file"
        return 0
    fi
    install -d "$(dirname "$file")"
    printf '%s\n' "$content" > "$file"
}

backup_once() {
    local file=$1
    [[ -f "$file" && ! -e "$file.bak" ]] || return 0
    run cp -a "$file" "$file.bak"
}

# dnf_conf_set FILE KEY=VALUE...: each KEY once in FILE's [main], whatever was there before
dnf_conf_set() {
    local file=$1 pair block="" real tmp
    shift
    real=$(readlink -f "$file")
    tmp=$(mktemp "$real.mk-tmp.XXXXXX") || return 1
    cp "$real" "$tmp"
    for pair in "$@"; do
        sed -i -E "/^[[:space:]]*${pair%%=*}[[:space:]]*=/d" "$tmp"
        block+="${block:+\\n}$pair"
    done
    grep -q '^\[main\]' "$tmp" || sed -i '1i [main]' "$tmp"
    [[ -s "$tmp" ]] || echo '[main]' > "$tmp"
    sed -i "0,/^\[main\]/s//[main]\n$block/" "$tmp"
    # (whole or not at all: an unfinished dnf.conf would stop every update)
    chmod --reference="$real" "$tmp" && chown --reference="$real" "$tmp" && mv -f "$tmp" "$real"
    if command -v restorecon &> /dev/null; then restorecon "$real" 2> /dev/null || true; fi
}

ensure_pkgs() {
    local missing=() pkg
    for pkg in "$@"; do
        rpm -q "$pkg" &> /dev/null || missing+=("$pkg")
    done
    (( ${#missing[@]} )) || return 0
    run dnf install -y --skip-unavailable "${missing[@]}" || { mk_warn "Could not install: ${missing[*]}"; return 1; }
}

# dnf swap OLD NEW, only when OLD is installed and NEW isn't
swap_pkg() {
    local old=$1 new=$2
    rpm -q "$new" &> /dev/null && return 0
    if rpm -q "$old" &> /dev/null; then
        run dnf swap -y "$old" "$new" --allowerasing || mk_warn "Could not swap $old for $new"
    else
        ensure_pkgs "$new"
    fi
}

mk_config_get() {
    local key=$1 default=${2:-}
    XDG_CONFIG_HOME="$MK_USER_HOME/.config" PYTHONPATH="$MK_REPO/apps/common" \
        python3 -m mkcommon.config get "$key" "$default" 2> /dev/null || printf '%s\n' "$default"
}

mk_detect_profile() {
    "$MK_REPO/profiles/hardware/detect.sh"
}

# The profile to use: --profile wins, then config.json's "profile", then detection.
mk_resolve_profile() {
    local wanted=${1:-auto}
    [[ "$wanted" == auto ]] && wanted=$(mk_config_get profile auto)
    [[ "$wanted" == auto ]] && wanted=$(mk_detect_profile)
    case "$wanted" in
        legion|generic) printf '%s\n' "$wanted" ;;
        *) echo "Unknown profile: $wanted (auto, legion or generic)" >&2; return 2 ;;
    esac
}

mk_profile_script() {
    case "$1" in
        legion) printf '%s\n' "$MK_REPO/profiles/hardware/lenovo-legion-amd-nvidia.sh" ;;
        *) printf '%s\n' "$MK_REPO/profiles/hardware/generic.sh" ;;
    esac
}
