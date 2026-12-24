// Small files written and read without holding up a frame: all of it happens on GIO's worker threads.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

// BYTES (a GLib.Bytes or a Uint8Array) to PATH, private to you, whole or not at all. Its folder must exist.
export function writeBytes(path, bytes) {
    return new Promise((done, fail) => {
        Gio.File.new_for_path(path).replace_contents_bytes_async(bytes instanceof GLib.Bytes ? bytes : new GLib.Bytes(bytes), null,
            false, Gio.FileCreateFlags.PRIVATE, null, (file, res) => {
                try {
                    file.replace_contents_finish(res);
                    done();
                } catch (e) {
                    fail(e);
                }
            });
    });
}

// The names and change times (s) of the files in FOLDER; none when it can't be read
export async function listFiles(folder, attributes = 'standard::name,time::modified') {
    const dir = Gio.File.new_for_path(folder), found = [];
    try {
        const list = await new Promise((done, fail) => dir.enumerate_children_async(attributes, Gio.FileQueryInfoFlags.NONE,
            GLib.PRIORITY_LOW, null, (d, res) => {
                try {
                    done(d.enumerate_children_finish(res));
                } catch (e) {
                    fail(e);
                }
            }));
        for (;;) {
            const some = await new Promise((done, fail) => list.next_files_async(100, GLib.PRIORITY_LOW, null, (l, res) => {
                try {
                    done(l.next_files_finish(res));
                } catch (e) {
                    fail(e);
                }
            }));
            if (!some.length)
                break;
            found.push(...some.map(info => ({name: info.get_name(), time: info.get_attribute_uint64('time::modified')})));
        }
        list.close_async(GLib.PRIORITY_LOW, null, null);
    } catch {}
    return found;
}

export function removeLater(path) {
    Gio.File.new_for_path(path).delete_async(GLib.PRIORITY_LOW, null, (file, res) => {
        try {
            file.delete_finish(res);
        } catch {}                                   // (already gone)
    });
}
