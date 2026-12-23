#!/usr/bin/env python3
"""pointer.py: a mouse for the headless test compositor (zwlr_virtual_pointer_v1, no dependencies).

  pointer.py WIDTH HEIGHT < commands      one command a line, until end of input:
    to X Y      move there
    down | up   the left button
    click       down and up; "rightclick" for the other button
    wheel N     N notches (negative: up); "hwheel N" sideways
    wait S      seconds
A headless compositor has no pointer at all until a client offers one, so this stays connected.
"""
import os
import socket
import struct
import sys
import time


class Wire:
    def __init__(self):
        path = os.path.join(os.environ["XDG_RUNTIME_DIR"], os.environ["WAYLAND_DISPLAY"])
        self.sock = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
        self.sock.connect(path)
        self.next = 2
        self.globals = {}

    def new(self):
        self.next += 1
        return self.next - 1

    def send(self, obj, opcode, payload=b""):
        self.sock.sendall(struct.pack("<II", obj, (len(payload) + 8) << 16 | opcode) + payload)

    def roundtrip(self, registry):
        done = self.new()
        self.send(1, 0, struct.pack("<I", done))                 # wl_display.sync
        data = b""
        while True:
            data += self.sock.recv(65536)
            while len(data) >= 8:
                obj, head = struct.unpack("<II", data[:8])
                size, opcode = head >> 16, head & 0xffff
                if len(data) < size:
                    break
                body, data = data[8:size], data[size:]
                if obj == registry and opcode == 0:
                    name, length = struct.unpack("<II", body[:8])
                    self.globals[body[8:8 + length - 1].decode()] = name
                elif obj == 1 and opcode == 0:
                    sys.exit("pointer.py: the compositor refused: " + repr(body))
                elif obj == done:
                    return


def string(text):
    raw = text.encode() + b"\0"
    return struct.pack("<I", len(raw)) + raw + b"\0" * (-len(raw) % 4)


def main(width, height):
    wire = Wire()
    registry = wire.new()
    wire.send(1, 1, struct.pack("<I", registry))
    wire.roundtrip(registry)
    interface = "zwlr_virtual_pointer_manager_v1"
    if interface not in wire.globals:
        sys.exit("pointer.py: this compositor has no virtual pointers")
    manager = wire.new()
    wire.send(registry, 0, struct.pack("<I", wire.globals[interface]) + string(interface) + struct.pack("<II", 1, manager))
    pointer = wire.new()
    wire.send(manager, 0, struct.pack("<II", 0, pointer))        # create_virtual_pointer(seat = null)
    wire.roundtrip(registry)

    def now():
        return int(time.monotonic() * 1000) & 0xffffffff

    def frame():
        wire.send(pointer, 4)
        time.sleep(0.02)

    def button(code, pressed):
        wire.send(pointer, 2, struct.pack("<III", now(), code, pressed))
        frame()

    def wheel(axis, notches):
        for _ in range(abs(notches)):
            one = 1 if notches > 0 else -1
            wire.send(pointer, 5, struct.pack("<I", 0))           # axis_source: wheel
            wire.send(pointer, 7, struct.pack("<IIii", now(), axis, one * 15 * 256, one))
            frame()

    for line in sys.stdin:
        word, *rest = line.split() or [""]
        if word == "to":
            wire.send(pointer, 1, struct.pack("<IIIII", now(), int(rest[0]), int(rest[1]), width, height))
            frame()
        elif word in ("down", "up"):
            button(0x110, word == "down")
        elif word in ("click", "rightclick"):
            for pressed in (1, 0):
                button(0x110 if word == "click" else 0x111, pressed)
        elif word in ("wheel", "hwheel"):
            wheel(0 if word == "wheel" else 1, int(rest[0]))
        elif word == "wait":
            time.sleep(float(rest[0]))
        elif word:
            sys.exit(f"pointer.py: what is {word!r}?")
        wire.roundtrip(registry)


if __name__ == "__main__":
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    main(int(sys.argv[1]), int(sys.argv[2]))
