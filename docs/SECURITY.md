# Security audit

What MK does with root, what was checked, and what it can't protect you from. How to report a
problem, and the table of every security-relevant feature, are in the root [SECURITY.md](../SECURITY.md).

Audited in December 2026 by reading every script, helper, unit and policy in the repository, running
the unit tests in `tests/test_system_files.py` on copies in a temporary folder, and searching the tree
and the full Git history for secrets. **Not tested on a real computer:** ClamAV, PAM, polkit prompts,
Snapper and the camera. Those are in the [checklist](REGRESSION-CHECKLIST.md).

## What runs as root, and how it's limited

| Part | Runs as root when | Limits |
| :--- | :--- | :--- |
| `setup.sh`, `register-face.sh`, `scripts/setup-*.sh` | You start them with `sudo` | System files are backed up once to `.bak`; `--check` shows what would change |
| `mk-security-scan` | `mk security`, through polkit | Only reads. A fix runs only when you name it, from a fixed list |
| `mk-legion-helper` | A power, battery or Fn Lock switch | Fixed commands with fixed values; writes only those `/sys` files |
| `mk-lock-key` | You open a locked folder | Asks for your fingerprint or password every time; gives out only the caller's own keys, 0600 on disk |
| `mk-drop-caches`, Storage Sense's system part | You press the button or run the command | One fixed script each, no arguments from you |
| `mk-gdm-monitors` | The login screen should use your display layout | Reads your `monitors.xml` as you, refuses links |
| `mk-face`, `mk-face-auth` | Face unlock | Sockets are open to local programs, but the kernel says who's calling: only the user at the screen gets an answer, and never a secret |

Checked and not found anywhere: `shell=True`, `os.system`, `NOPASSWD`, `setenforce 0`, or a udev rule
with `MODE="0666"` (device access uses `uaccess`: whoever sits at the computer). A test fails if one comes back.

One known leftover: any local account can keep the face check busy, because its sockets accept every
local connection before looking at who it is. The result is a slower prompt; the password still works.

## Sign-in (PAM)

- Every edit goes through `core/pam.sh`: a `.bak` that is never overwritten, the new file built beside
  the original, checked, then swapped in whole. Running it twice adds nothing.
- Face and fingerprint are only ever `sufficient`, in front of your password. The password line is
  never removed, and an edit that would leave a file without one is refused.
- `pam_python.so` lines left by Howdy 2 are removed. That module isn't in Fedora any more, and a line
  naming a missing module logs an error at every sign-in.
- `mk doctor` checks that every module a sign-in file names is installed.

Before changing PAM, keep a second terminal open with `sudo -i`. If signing in breaks, press
`Ctrl+Alt+F3`, sign in with your password and restore the backup:

```bash
sudo cp -a /etc/pam.d/gdm-password.bak /etc/pam.d/gdm-password
sudo cp -a /etc/pam.d/sudo.bak /etc/pam.d/sudo
```

## Face unlock is a convenience

- **A normal webcam sees a flat picture.** MK compares faces strictly, but it can't measure depth or
  heat, so a good photo or a video of you may pass. Don't use it where that matters.
- An infrared camera (the Windows Hello kind) is much harder to fool. Howdy's own authors still call
  it less secure than a password.
- Howdy has no build for Fedora 45, so MK uses its own engine there (OpenCV's YuNet and SFace models,
  downloaded once and checked against a SHA-256 in the script).
- `sudo` by face is off unless you say yes.
- A face saved as *Guest* opens **your** account. Remove it after the demo.
- After a fingerprint or face sign-in GNOME can't open your keyring, because that needs the password.

## Disk encryption

Nothing in this repository encrypts your disk. Whoever has the computer in their hands can read an
unencrypted disk from a USB stick, whatever the lock screen says.

- Fedora's full-disk encryption (LUKS) is a tick box **in the installer**. Adding it later means
  reinstalling, so back up first. `mk security` tells you which one you have.
- `mk lock PATH` encrypts one folder with gocryptfs. Its key is kept by root on the same disk: it keeps
  other programs and accounts out, but without LUKS it doesn't stop someone who takes the disk.
- `mk lock app` is a gate, not encryption: the program can still be started from a terminal.
- Swap: Fedora's is in memory (zram). `setup-hibernate.sh` writes memory to the disk, so use it with LUKS.

## `mk security`: fixes, and how to undo them

| `mk security fix …` | Does | Undo |
| :--- | :--- | :--- |
| `firewall` | Turns firewalld on | `sudo systemctl disable --now firewalld` |
| `firewall-ports` | Closes Fedora Workstation's open range 1025-65535; keeps MK Notes' phone sync and discovery | The command it prints (it adds the range back) |
| `llmnr` | Turns off name lookups anyone on the Wi-Fi can answer | `sudo rm /etc/systemd/resolved.conf.d/40-mk-no-llmnr.conf && sudo systemctl restart systemd-resolved` |
| `autoupdates` | Security updates install by themselves | `sudo systemctl disable --now dnf5-automatic.timer` |
| `ssh` | No root sign-in, keys only | `sudo rm /etc/ssh/sshd_config.d/40-mk-hardening.conf && sudo systemctl reload sshd` |
| `selinux` | Back to enforcing. If SELinux was off, files are relabelled at the next start first | `/etc/selinux/config.bak` has the old setting (leave it on) |

A virus scan says how many files ClamAV really read. If it was cancelled, ran out of time or has no
signatures yet, it says that, never "clean". ClamAV mostly knows Windows malware: a clean result means
no known virus in the files it read, nothing more.

## Privacy of the repository

- The tree and all of its history were searched for keys, tokens, passwords, browser databases, e-mail
  addresses and home folder paths. None were found.
- `.gitignore` blocks browser databases, face models and keys, and a test fails if one is ever tracked.
- `mk export` replaces your home folder with `__USER_HOME__` and leaves out history and machine IDs.
  Read `git diff` before you push anyway.
- Phone sync is off until you turn it on. It listens on your local address only, and messages are
  signed and, with PyNaCl installed, encrypted.
