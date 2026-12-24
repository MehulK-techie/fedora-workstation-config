// MK Shell Engine: more on GNOME's "Screenshot Captured" notification. In
// place of its single Show in Files: Open Viewer, Annotate Markup (Swappy or
// Satty when installed; without one, OCR Text: Tesseract reads the screenshot
// onto the clipboard) and Delete (to the Trash). Clicking the notification
// still opens the picture.
//
// GNOME's own notification, picked up as it's posted (before its banner is
// drawn); the file is the newest picture in the Screenshots folder.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import St from 'gi://St';
import Gettext from 'gettext';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import { listFolder } from './files.js';
import { launchCommand } from './launch.js';

const _ = s => Gettext.domain('gnome-shell').gettext(s);
const ANNOTATORS = [['swappy', ['-f']], ['satty', ['--filename']]];

function screenshotsDir() {
    const pictures = GLib.get_user_special_dir(GLib.UserDirectory.DIRECTORY_PICTURES) ?? GLib.get_home_dir();
    return Gio.File.new_for_path(GLib.build_filenamev([pictures, _('Screenshots')]));
}

// the picture just saved: the newest in the folder, from the last 15 seconds
// (a folder of thousands of pictures is read on a worker thread)
async function newestShot() {
    const dir = screenshotsDir();
    let best = null, bestTime = 0;
    for (const info of await listFolder(dir.get_path(), 'standard::name,standard::fast-content-type,time::modified')) {
        const t = info.get_attribute_uint64('time::modified');
        if (t > bestTime && info.get_attribute_string('standard::fast-content-type')?.startsWith('image/')) {
            bestTime = t;
            best = dir.get_child(info.get_name());
        }
    }
    return best && Date.now() / 1000 - bestTime < 15 ? best : null;
}

function launch(argv) {
    launchCommand(argv, {name: GLib.path_get_basename(argv[0])});
}

export class ScreenshotActions {
    constructor() {
        this._watched = new Map();
        this._last = null;
        this._dismissId = 0;
        this._trayId = Main.messageTray.connect('source-added', (_t, source) => this._watch(source));
        for (const source of Main.messageTray.getSources())
            this._watch(source);
    }

    _watch(source) {
        if (this._watched.has(source))
            return;
        const ids = [
            source.connect('notification-added', (_s, notification) => this._extend(notification).catch(e =>
                console.warn(`mk-shell-engine: screenshot: ${e.message}`))),
            source.connect('destroy', () => this._watched.delete(source)),
        ];
        this._watched.set(source, ids);
    }

    async _extend(notification) {
        if (notification.title !== _('Screenshot Captured'))
            return;
        let gone = false;
        notification.connect('destroy', () => (gone = true));
        const file = await newestShot();
        if (!file || gone || this._gone)
            return;                           // (not saved to disk: GNOME's notification as it is)
        Main.panel._mkIsland?.show({icon: 'camera-photo-symbolic', text: 'Screenshot saved and copied'});
        this._tidy(notification);
        const path = file.get_path();
        const annotator = ANNOTATORS.find(([bin]) => GLib.find_program_in_path(bin));
        notification.clearActions();
        notification.addAction('Open Viewer', () => Gio.app_info_launch_default_for_uri(file.get_uri(),
            global.create_app_launch_context(0, -1)));
        if (annotator)
            notification.addAction('Annotate Markup', () => launch([annotator[0], ...annotator[1], path]));
        else
            notification.addAction('OCR Text', () => this._ocr(path));      // (no annotator installed)
        notification.addAction('Delete', () => {
            try {
                file.trash(null);                                           // (to the Trash: recoverable)
                Main.panel._mkIsland?.show({icon: 'user-trash-symbolic', text: 'Screenshot moved to the Trash'});
            } catch (e) {
                Main.notify('Couldn\'t delete the screenshot', e.message);
            }
        });
    }

    // One screenshot notification at most: the earlier one goes, this one is transient (no entry is
    // kept in the tray) and closes itself after 3 s. The island flash above is the confirmation.
    _tidy(notification) {
        try {
            if (this._last && this._last !== notification)
                this._last.destroy();
        } catch (e) {
            console.warn(`mk-shell-engine: screenshot: ${e.message}`);
        }
        this._last = notification;
        notification.isTransient = true;
        notification.connect('destroy', () => {
            if (this._last === notification)
                this._last = null;
        });
        if (this._dismissId)
            GLib.source_remove(this._dismissId);
        this._dismissId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 3000, () => {
            this._dismissId = 0;
            try {
                this._last?.destroy();
            } catch (e) {
                console.warn(`mk-shell-engine: screenshot: ${e.message}`);
            }
            this._last = null;
            return GLib.SOURCE_REMOVE;
        });
    }

    // the screenshot's text onto the clipboard
    _ocr(path) {
        if (!GLib.find_program_in_path('tesseract')) {
            Main.notify('OCR needs Tesseract', 'Install it with: sudo dnf install tesseract tesseract-langpack-eng');
            return;
        }
        let proc;
        try {
            proc = Gio.Subprocess.new(['tesseract', path, '-', '--psm', '3'],
                Gio.SubprocessFlags.STDOUT_PIPE | Gio.SubprocessFlags.STDERR_SILENCE);
        } catch (e) {
            Main.notify('OCR failed', e.message);
            return;
        }
        proc.communicate_utf8_async(null, null, (p, res) => {
            try {
                const [, out] = p.communicate_utf8_finish(res);
                const text = (out ?? '').replace(/\f/g, '').trim();
                if (!text) {
                    Main.notify('No text found', 'Tesseract found no text in that screenshot.');
                    return;
                }
                St.Clipboard.get_default().set_text(St.ClipboardType.CLIPBOARD, text);
                Main.notify('Text copied to clipboard', text.length > 90 ? `${text.slice(0, 90)}…` : text);
            } catch (e) {
                Main.notify('OCR failed', e.message);
            }
        });
    }

    destroy() {
        this._gone = true;
        if (this._dismissId)
            GLib.source_remove(this._dismissId);
        this._dismissId = 0;
        Main.messageTray.disconnect(this._trayId);
        for (const [source, ids] of this._watched)
            ids.forEach(id => source.disconnect(id));
        this._watched.clear();
    }
}
