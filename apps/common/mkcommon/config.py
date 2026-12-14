"""The user's MK configuration: ~/.config/mk-workstation/config.json.

Every key is optional; what the file doesn't set comes from
config/mk-config.defaults.json. The schema is config/schema/mk-config.schema.json.

  from mkcommon import config
  config.get("power.bootProfile")            -> "balanced"
  config.set("preset", "hypr-minimal")       (validated, written atomically)

Command line (used by core/lib.sh and scripts/verify.sh):
  python3 -m mkcommon.config get KEY [DEFAULT]
  python3 -m mkcommon.config set KEY JSON_VALUE
  python3 -m mkcommon.config validate [FILE]
  python3 -m mkcommon.config dump
"""
import copy
import json
import os
import sys
import tempfile

from .paths import MK_CONFIG, shared

USER_FILE = MK_CONFIG / "config.json"
_MISSING = object()


def _read(path):
    try:
        with open(path, encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return {}


def defaults():
    return _read(shared("config/mk-config.defaults.json"))


def schema():
    return _read(shared("config/schema/mk-config.schema.json"))


def merge(base, over):
    """Deep merge: dicts merge key by key, anything else replaces."""
    out = copy.deepcopy(base)
    for key, value in (over or {}).items():
        if isinstance(value, dict) and isinstance(out.get(key), dict):
            out[key] = merge(out[key], value)
        else:
            out[key] = copy.deepcopy(value)
    return out


def user():
    data = _read(USER_FILE)
    return data if isinstance(data, dict) else {}


def load():
    return merge(defaults(), user())


def _walk(data, key):
    for part in key.split("."):
        if not isinstance(data, dict) or part not in data:
            return _MISSING
        data = data[part]
    return data


def get(key, default=None):
    value = _walk(load(), key)
    return default if value is _MISSING else value


def validate(data, node=None, where="config"):
    """A list of problems (empty when valid). Covers the JSON Schema subset the schema uses."""
    node = schema() if node is None else node
    problems = []
    if not node:
        return problems
    if "const" in node and data != node["const"]:
        problems.append(f"{where}: must be {node['const']!r}")
    if "enum" in node and data not in node["enum"]:
        problems.append(f"{where}: {data!r} is not one of {node['enum']}")
    kind = node.get("type")
    checks = {"object": lambda v: isinstance(v, dict),
              "boolean": lambda v: isinstance(v, bool),
              "integer": lambda v: isinstance(v, int) and not isinstance(v, bool),
              "number": lambda v: isinstance(v, (int, float)) and not isinstance(v, bool),
              "string": lambda v: isinstance(v, str)}
    if kind and not checks[kind](data):
        return problems + [f"{where}: should be {kind}"]
    if kind in ("integer", "number"):
        if "minimum" in node and data < node["minimum"]:
            problems.append(f"{where}: below {node['minimum']}")
        if "maximum" in node and data > node["maximum"]:
            problems.append(f"{where}: above {node['maximum']}")
    if isinstance(data, dict):
        props = node.get("properties", {})
        extra = node.get("additionalProperties", True)
        for key, value in data.items():
            if key in props:
                problems += validate(value, props[key], f"{where}.{key}")
            elif extra is False:
                problems.append(f"{where}: unknown key {key!r}")
            elif isinstance(extra, dict):
                problems += validate(value, extra, f"{where}.{key}")
    return problems


def set(key, value):  # noqa: A001 (the module's public verb)
    data = user()
    parts = key.split(".")
    node = data
    for part in parts[:-1]:
        node = node.setdefault(part, {})
        if not isinstance(node, dict):
            raise ValueError(f"{key}: {part} is not an object")
    node[parts[-1]] = value
    problems = validate(merge(defaults(), data))
    if problems:
        raise ValueError("; ".join(problems))
    save(data)


def save(data):
    USER_FILE.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp = tempfile.mkstemp(prefix=".config-", suffix=".json", dir=USER_FILE.parent)
    with os.fdopen(fd, "w", encoding="utf-8") as f:
        json.dump(data, f, indent=2, sort_keys=False)
        f.write("\n")
    os.replace(tmp, USER_FILE)


def reset():
    """Back to the defaults: the user file is moved aside (config.json.bak), never deleted."""
    if USER_FILE.exists():
        os.replace(USER_FILE, USER_FILE.with_suffix(".json.bak"))


def _main(argv):
    if not argv:
        print(__doc__.strip(), file=sys.stderr)
        return 2
    verb, rest = argv[0], argv[1:]
    if verb == "get" and rest:
        value = get(rest[0], _MISSING)
        if value is _MISSING:
            if len(rest) > 1:
                print(rest[1])
                return 0
            return 1
        print(json.dumps(value) if isinstance(value, (dict, list)) else
              ("true" if value is True else "false" if value is False else value))
        return 0
    if verb == "set" and len(rest) == 2:
        try:
            value = json.loads(rest[1])
        except ValueError:
            value = rest[1]
        try:
            set(rest[0], value)
        except ValueError as error:
            print(f"config: {error}", file=sys.stderr)
            return 1
        return 0
    if verb == "validate":
        data = merge(defaults(), _read(rest[0])) if rest else load()
        problems = validate(data)
        for p in problems:
            print(p, file=sys.stderr)
        return 1 if problems else 0
    if verb == "dump":
        print(json.dumps(load(), indent=2))
        return 0
    print(__doc__.strip(), file=sys.stderr)
    return 2


if __name__ == "__main__":
    sys.exit(_main(sys.argv[1:]))
