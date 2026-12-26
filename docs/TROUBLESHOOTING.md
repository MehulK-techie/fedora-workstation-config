# Troubleshooting

Start with `mk doctor`. It changes nothing, and names a fix for each thing it finds.

## The desktop

| Problem | Try |
| :--- | :--- |
| A change doesn't show after `mk sync` | Log out and in: GNOME reads extensions once, at login. Close and open an MK window that was already open |
| The desktop is stuck | `Ctrl+Alt+F3`, sign in, `gsettings set org.gnome.shell disable-user-extensions true`, then `Ctrl+Alt+F2`. To turn them on again: the same with `false` |
| An extension says ERROR | `journalctl --user -b -g mk-` shows why. `mk update` gets the newest version |
| Top bar or dock looks wrong | `./sync.sh --reset-panel` puts only the top bar back to its preset |
| Brightness | [BRIGHTNESS.md](BRIGHTNESS.md) |
| It didn't wake up, or the screen stayed black after sleep | `mk doctor power` reads the last start's journal and NVIDIA's sleep settings, and names a fix |
| A shortcut does nothing | `Super+/` shows which are taken twice; `mk doctor` lists them too |
| Something you didn't want changed | `mk restore` puts back the settings from before the last sync |

## Signing in

| Problem | Try |
| :--- | :--- |
| Face or fingerprint fails | Type your password: it always works |
| Password isn't accepted at the login screen | Wait 5 minutes (five wrong tries lock the account that long), then [restore the PAM backup](SECURITY.md#sign-in-pam) |
| The lock screen asks for a finger, but there's no reader | `sudo ./scripts/repair-biometrics.sh` |
| The keyring asks for a password after a face sign-in | Expected; `mk keyring` explains the choice |

## Camera and sound

| Problem | Try |
| :--- | :--- |
| Photo Booth says there's no camera | Open the privacy shutter, close other apps that use it, then `v4l2-ctl --list-devices` |
| No Brightness slider in Photo Booth | Your camera doesn't have that control; only real ones are shown |
| No sound | `./scripts/setup-audio.sh`, then `./scripts/repair-audio.sh` (no sudo) |

## Notes and clipboard

| Problem | Try |
| :--- | :--- |
| A deleted note | MK Notes › Trash |
| Phone can't find the laptop | Same Wi-Fi, Phone sync on, and port 8765 open (`mk security fix firewall-ports` keeps it open) |
| `Super+V` is empty | Copies from password managers and copies made while locked are never kept |

## Setup

| Problem | Try |
| :--- | :--- |
| Setup stopped or warned | `/var/log/mk-workstation-setup.log`; running `sudo ./setup.sh` again is safe |
| See what it would do first | `sudo ./setup.sh --check` |
| NVIDIA driver isn't loaded | With Secure Boot, enroll its key once: [DUAL-BOOT.md](DUAL-BOOT.md#secure-boot) |

More messages and their meaning: [GUIDE.md](GUIDE.md#troubleshooting). Still stuck? Open an issue with the output of
`mk doctor`. Read it first and remove anything you'd rather not share.
