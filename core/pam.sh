#!/usr/bin/env bash
# core/pam.sh: the few edits MK makes to PAM files (/etc/pam.d), in one place: scripts/setup-face-auth.sh
# and scripts/repair-biometrics.sh source it; tests/test_system_files.py runs it on copies. Defines
# functions only.
#
# Every edit: the original is backed up first (never over an earlier backup), the new file is built
# beside it, checked, and swapped in whole. A full disk or a failed edit leaves the file as it was,
# and no edit ever adds, changes or removes a line that isn't MK's or a leftover of Howdy's.

# a backup next to FILE, never over an existing one (.bak, then .bak-YYYYmmdd-HHMMSS)
pam_backup() {
    local f=$1 b="$1.bak"
    [[ -e "$f" ]] || return 0
    [[ -e "$b" ]] && b="$f.bak-$(date +%Y%m%d-%H%M%S)"
    cp -a --dereference "$f" "$b" || return 1      # (the file's content, even where it is a link)
    echo "    backup: $b"
}

# pam_swap FILE NEW: NEW (in the same folder) takes FILE's place, with its owner, mode and label
pam_swap() {
    local real=$1 tmp=$2
    chmod --reference="$real" "$tmp" && chown --reference="$real" "$tmp" || return 1
    chcon --reference="$real" "$tmp" 2> /dev/null || true
    pam_backup "$real" && mv -f "$tmp" "$real"
}

# pam_add_first FILE LINE MARK: LINE before the first auth line, once (MARK: what identifies it).
# Returns 0 when it was added, 2 when it was there already, 1 when the file was left alone.
pam_add_first() {
    local f=$1 line=$2 mark=$3 real tmp
    if grep -qF -- "$mark" "$f"; then
        echo "  [=] $f already has it"
        return 2
    fi
    real=$(readlink -f "$f")
    tmp=$(mktemp "$real.mk-tmp.XXXXXX") || return 1
    # the old file plus exactly our line, nothing else
    if MK_LINE="$line" awk '!done && /^[[:space:]]*-?auth[[:space:]]/ { print ENVIRON["MK_LINE"]; done = 1 } { print }' \
        "$real" > "$tmp" &&
        [[ $(grep -cF -- "$mark" "$tmp") -eq 1 ]] &&
        cmp -s <(grep -vF -- "$mark" "$tmp") <(awk 1 "$real") && pam_swap "$real" "$tmp"; then
        return 0
    fi
    rm -f "$tmp"
    echo "  [!] $f left unchanged (no auth line found, or the edit didn't check out)" >&2
    return 1
}

# pam_drop FILE REGEX: take out the auth lines matching REGEX (extended). Returns 1 when there are
# none, or when that would leave no other auth line (then the file is left as it is).
pam_drop() {
    local f=$1 re="^[[:space:]]*-?auth[[:space:]].*($2)" real tmp
    [[ -f "$f" ]] && grep -qE -- "$re" "$f" || return 1
    real=$(readlink -f "$f")
    tmp=$(mktemp "$real.mk-tmp.XXXXXX") || return 1
    if grep -vE -- "$re" "$real" > "$tmp" && grep -qE '^[[:space:]]*-?auth[[:space:]]' "$tmp" &&
        pam_swap "$real" "$tmp"; then
        return 0
    fi
    rm -f "$tmp"
    echo "  [!] $f left unchanged (nothing else in it would ask who you are)" >&2
    return 1
}

# pam_howdy_leftovers FILE...: lines that load a Howdy module that's gone. Howdy 2 used pam_python.so
# with howdy/pam.py; Howdy 3 uses pam_howdy.so. A missing module fails every login attempt it's in.
# MK_PAM_MODULES: the module folders (tests set it).
pam_howdy_leftovers() {
    local f dir module dirs
    read -ra dirs <<< "${MK_PAM_MODULES:-/usr/lib64/security /usr/lib/security}"
    for module in 'pam_howdy\.so' 'pam_python\.so.*howdy'; do
        if [[ "$module" == pam_howdy* ]]; then
            for dir in "${dirs[@]}"; do [[ -e "$dir/pam_howdy.so" ]] && continue 2; done
        fi
        for f in "$@"; do
            if pam_drop "$f" "$module"; then
                echo "    [+] ${f##*/}: removed a line for a Howdy module that's gone"
            fi
        done
    done
}
