// MK Shell Engine: small files (JSON the MK apps share with the shell) read and written without ever
// holding up a frame: every read and write happens on GIO's worker threads.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

// PATH's text, or null when it isn't there (or can't be read)
export function readText(path) {
    return new Promise(done => {
        Gio.File.new_for_path(path).load_contents_async(null, (file, res) => {
            try {
                done(new TextDecoder().decode(file.load_contents_finish(res)[1]));
            } catch {
                done(null);
            }
        });
    });
}

export async function readJson(path, fallback = null) {
    try {
        return JSON.parse(await readText(path)) ?? fallback;
    } catch {
        return fallback;
    }
}

function makeFolder(folder) {
    return new Promise(done => {
        folder.make_directory_async(GLib.PRIORITY_DEFAULT, null, (f, res) => {
            try {
                f.make_directory_finish(res);
                done(true);
            } catch (e) {
                done(e.matches?.(Gio.IOErrorEnum, Gio.IOErrorEnum.EXISTS) ?? false);
            }
        });
    });
}

function replace(file, bytes) {
    return new Promise((done, fail) => {
        // (private: these hold your own notes and copies)
        file.replace_contents_bytes_async(bytes, null, false, Gio.FileCreateFlags.PRIVATE, null, (f, res) => {
            try {
                f.replace_contents_finish(res);
                done();
            } catch (e) {
                fail(e);
            }
        });
    });
}

// Write TEXT to PATH, whole or not at all; its folder is made if it's missing. Throws when it can't.
export async function writeText(path, text) {
    const file = Gio.File.new_for_path(path), bytes = new GLib.Bytes(new TextEncoder().encode(text));
    try {
        await replace(file, bytes);
    } catch (e) {
        if (!e.matches?.(Gio.IOErrorEnum, Gio.IOErrorEnum.NOT_FOUND))
            throw e;
        const missing = [];
        for (let f = file.get_parent(); f && !await exists(f.get_path()); f = f.get_parent())
            missing.unshift(f);
        for (const f of missing)
            await makeFolder(f);
        await replace(file, bytes);
    }
}

// The Gio.FileInfos of what's in the folder at PATH (none when it can't be read)
export async function listFolder(path, attributes = 'standard::name') {
    const finish = (start, end) => new Promise((done, fail) => start((source, res) => {
        try {
            done(end(source, res));
        } catch (e) {
            fail(e);
        }
    }));
    const found = [];
    try {
        const list = await finish(cb => Gio.File.new_for_path(path).enumerate_children_async(attributes, Gio.FileQueryInfoFlags.NONE,
            GLib.PRIORITY_DEFAULT, null, cb), (f, res) => f.enumerate_children_finish(res));
        for (;;) {
            const some = await finish(cb => list.next_files_async(200, GLib.PRIORITY_DEFAULT, null, cb), (l, res) => l.next_files_finish(res));
            if (!some.length)
                break;
            found.push(...some);
        }
        list.close_async(GLib.PRIORITY_LOW, null, null);
    } catch {}
    return found;
}

export function exists(path) {
    return new Promise(done => {
        Gio.File.new_for_path(path).query_info_async('standard::type', Gio.FileQueryInfoFlags.NONE, GLib.PRIORITY_DEFAULT, null, (f, res) => {
            try {
                f.query_info_finish(res);
                done(true);
            } catch {
                done(false);
            }
        });
    });
}
