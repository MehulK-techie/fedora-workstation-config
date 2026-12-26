"""python3 -m mkworkstation <command>

  apply-shortcuts           apply config/shortcuts.conf plus your changes
  fix-shortcuts             leave every key with one action (sync.sh runs it)
  check-shortcuts           list keys that two actions share (exit 1 if any)
  set-shortcut ACTION [KEYS]  new keys (<Super>x; none: no key) for "schema key" or "custom:id"
  brand                     print the name and short tag
  note TEXT [WHEN]          add a Companion note (first line is the title)
  task TEXT [WHEN]          add a Companion task
  list                      print notes, tasks and reminders
  device                    what this computer has and what MK does about it
  doctor [--strict]         the health check (the same as mk doctor)
WHEN: 30m, 2h, 1h30m, 18:00, 6pm, tomorrow, 'tomorrow 9:00'
"""
import sys
from pathlib import Path

import mkworkstation
from mkworkstation import companion


def _add(kind, args):
    if not args:
        raise SystemExit(f"Usage: mk {kind[:-1]} \"text\" [when]")
    text = args[0].strip()
    when = companion.parse_when(" ".join(args[1:])) if len(args) > 1 else None
    if kind == "notes":
        title, _, body = text.partition("\n")
        item = companion.new_note(title.strip(), body.strip())
    else:
        item = companion.new_task(text)
    item["remind_at"] = when
    companion.add(kind, item)
    extra = f", reminder {companion.describe(item)}" if when else ""
    print(f"✔ Added {kind[:-1]}: {text.splitlines()[0][:60]}{extra}")


def _list():
    data = companion.load()
    for kind, field in (("notes", "title"), ("tasks", "text")):
        print(kind.upper())
        for item in data[kind]:
            mark = "[x]" if item.get("done") else ("[ ]" if kind == "tasks" else " - ")
            pin = "(pinned) " if item.get("pinned") else ""
            when = companion.describe(item)
            label = (item.get(field) or item.get("body", "")).strip().splitlines()
            print(f"  {mark} {pin}{label[0][:70] if label else 'Untitled'}"
                  + (f"   {when}" if when else ""))


if __name__ == "__main__":
    command, args = (sys.argv[1], sys.argv[2:]) if len(sys.argv) > 1 else ("", [])
    try:
        if command == "apply-shortcuts":
            # apply-shortcuts [--only-new LEDGER | --record LEDGER]: all (noting each in LEDGER), or
            # only those LEDGER doesn't list yet
            if "--only-new" in args:
                mkworkstation.apply_all(verbose=True, only_new=args[args.index("--only-new") + 1])
            elif "--record" in args:
                mkworkstation.apply_all(verbose=True)
                ledger = args[args.index("--record") + 1]
                Path(ledger).parent.mkdir(parents=True, exist_ok=True)
                Path(ledger).write_text("\n".join(sorted(s.ident for s in mkworkstation.load_shortcuts())) + "\n")
            else:
                mkworkstation.apply_all(verbose=True)
        elif command in ("fix-shortcuts", "check-shortcuts"):
            done, left = mkworkstation.resolve_clashes() if command == "fix-shortcuts" else ([], mkworkstation.clashes())
            for line in done:
                print(f"    [+] {line}")
            for accel, owners in left.items():
                print(f"{'    [!] ' if done or command == 'fix-shortcuts' else ''}{mkworkstation.describe_key(accel)}: "
                      + ", ".join(a.label for a in owners))
            sys.exit(1 if left and command == "check-shortcuts" else 0)
        elif command == "set-shortcut" and args:
            if not mkworkstation.change_keys(args[0], [k for k in args[1:] if k]):
                raise ValueError(f"{args[0]} can't be changed here")
            mkworkstation.Gio.Settings.sync()
        elif command == "brand":
            print("\t".join(mkworkstation.brand()))
        elif command in ("note", "task"):
            _add(command + "s", args)
        elif command == "list":
            _list()
        elif command == "doctor":
            import os
            doctor = Path.home() / ".local/bin/mk-doctor"
            os.execv(str(doctor), [str(doctor), *args])
        elif command == "device":
            from mkworkstation import device
            print(device.report())
        else:
            print(__doc__.strip(), file=sys.stderr)
            sys.exit(2)
    except ValueError as error:
        print(f"[-] {error}", file=sys.stderr)
        sys.exit(2)
