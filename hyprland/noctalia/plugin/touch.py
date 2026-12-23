#!/usr/bin/python3
"""touch.py SOCKET: an empty picture for a panel to lay over itself.

Noctalia tells a plugin where the pointer is, and when it is pressed, dragged or scrolled, only over
a "pixel stream": a picture another program provides. This is that program, for the dial and the
wallpaper strip. It hands over one fully transparent picture and then sleeps. The panel closing ends
it. It never sees the pointer itself: Noctalia reports that to the panel, not to us.

Protocol: Noctalia's docs, plugins/development/declarative-ui, "Companion protocol" (version 1).
"""
import fcntl
import os
import socket
import struct
import sys

SIZE = 16
HELLO, REQUEST = 1, 2                    # from Noctalia
BUFFER, FRAME = 1, 2                     # to it
IDLE_SECONDS = 4                         # nobody connected for this long: the panel is gone


def picture():
    fd = os.memfd_create("mk-touch", os.MFD_CLOEXEC | os.MFD_ALLOW_SEALING)
    os.ftruncate(fd, SIZE * SIZE * 4)    # zeros: transparent
    fcntl.fcntl(fd, fcntl.F_ADD_SEALS, fcntl.F_SEAL_SHRINK)
    return fd


def serve(peer, fd):
    sent = False
    while True:
        message = peer.recv(64)
        if len(message) < 8:
            return
        kind, value = struct.unpack("<2I", message[:8])
        if kind == HELLO and value != 1:
            return
        if kind == REQUEST and not sent:
            socket.send_fds(peer, [struct.pack("<4I", BUFFER, 0, SIZE, SIZE)], [fd])
            peer.send(struct.pack("<2I", FRAME, 0))
            sent = True


def main(path):
    os.umask(0o077)
    try:
        os.unlink(path)
    except FileNotFoundError:
        pass
    fd = picture()
    with socket.socket(socket.AF_UNIX, socket.SOCK_SEQPACKET) as server:
        server.bind(path)
        server.listen(1)
        server.settimeout(IDLE_SECONDS)
        while True:
            try:
                peer, _ = server.accept()
            except TimeoutError:
                return 0
            with peer:
                try:
                    serve(peer, fd)
                except OSError:
                    pass


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    sys.exit(main(sys.argv[1]))
