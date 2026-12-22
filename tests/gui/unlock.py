"""The unlock window (lib/mkworkstation/auth.py): a folder's own password takes seconds to check, on
purpose, and the window mustn't stop meanwhile."""
import threading
import time

from harness import check, run, spin

from gi.repository import Adw

from mkworkstation import auth


def test(app):
    window = Adw.ApplicationWindow(application=app, default_width=600, default_height=500)
    window.present()
    spin(200)
    opened, threads = [], []

    def slow(secret):
        threads.append(threading.current_thread())
        time.sleep(0.8)
        return secret == "right"
    d = auth.UnlockDialog("Open Taxes", slow, lambda: opened.append(1), placeholder="The folder's password",
                          face=False, fingerprint=False, slow_check=True)
    d.present(window)
    spin(300)
    d.entry.set_text("wrong")
    d._submit()
    d._submit()
    held = spin(1500, lambda: d.error.get_visible())
    check("the window stays alive while it checks (under 250 ms)", held < 250, f"{held:.0f} ms")
    check("off the window's thread", all(t is not threading.main_thread() for t in threads))
    check("a wrong password says so and lets you type again", d.error.get_visible() and d.entry.get_sensitive()
          and not opened)
    d.entry.set_text("right")
    d._submit()
    spin(2500, lambda: opened)
    check("the right one opens it, once", opened == [1])
    spin(300)

    d = auth.UnlockDialog("Open Taxes", slow, lambda: opened.append(2), placeholder="x", face=False,
                          fingerprint=False, slow_check=True)
    d.present(window)
    spin(300)
    d.entry.set_text("right")
    d._submit()
    d.close()
    spin(1500)
    check("closed while checking: nothing opens", opened == [1])


run(Adw.Application(), test)
