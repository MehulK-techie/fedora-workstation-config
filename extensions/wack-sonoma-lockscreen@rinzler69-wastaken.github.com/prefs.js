// MehulK Workstation & Sonoma Suite: settings (the gear in Extension Manager).
// Four pages: Desktop & Audio, Finder & Top Bar, Performance & Refresh Rate, Power & Hibernate.
// The lock screen has a page of its own, with a live preview, in MK Settings (mk-control-center
// lockscreen; lib/mkworkstation/lockscreen_page.py): the Lock Screen row here opens it. Every
// switch writes the merged schema (org.gnome.shell.extensions.wack-sonoma-lockscreen).
// bin/mk-live-wallpaper sets the same keys from a terminal.
import Adw from 'gi://Adw';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Gtk from 'gi://Gtk';
import { ExtensionPreferences } from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

const MEDIA_TYPES = ['video/mp4', 'video/webm', 'video/x-matroska', 'video/quicktime', 'image/gif', 'image/png',
    'image/jpeg', 'image/webp'];
const IMAGE_TYPES = ['image/png', 'image/svg+xml', 'image/jpeg', 'image/webp'];
// root-owned, installed by setup.sh: pkexec only ever runs this fixed path, never a file in $HOME
const GDM_HELPER = '/usr/local/libexec/mk-gdm-monitors';
const BIN = GLib.build_filenamev([GLib.get_home_dir(), '.local', 'bin']);

export default class WackSonomaLivePrefs extends ExtensionPreferences {
    fillPreferencesWindow(window) {
        const s = this.getSettings();
        window.set_default_size(700, 760);
        window.set_search_enabled(true);
        window.set_title('MehulK Workstation & Sonoma Suite');
        window.add(this._wallpaperPage(window, s));
        window.add(this._topBarPage(window, s));
        window.add(this._performancePage(window, s));
        window.add(this._powerPage(s));
    }

    // ----- 1. Desktop & Audio
    _wallpaperPage(window, s) {
        const page = new Adw.PreferencesPage({title: 'Desktop & Audio', icon_name: 'video-display-symbolic'});
        const lock = new Adw.PreferencesGroup();
        const open = new Adw.ActionRow({title: 'Lock Screen', activatable: true,
            subtitle: 'Its background, clock, password field and unlock, with a live preview: in MK Settings'});
        open.add_suffix(new Gtk.Image({icon_name: 'go-next-symbolic'}));
        open.connect('activated', () => run([GLib.build_filenamev([BIN, 'mk-control-center']), 'lockscreen'],
            () => {}));
        lock.add(open);
        page.add(lock);

        const desktop = new Adw.PreferencesGroup({title: 'Desktop',
            description: 'A video, GIF or picture as the desktop background, below every window.'});
        desktop.add(fileRow(window, s, 'desktop-wallpaper-path', 'Desktop Live Wallpaper', MEDIA_TYPES,
            'None (GNOME\'s own wallpaper)', GLib.UserDirectory.DIRECTORY_VIDEOS));
        desktop.add(comboRow(s, 'desktop-hwaccel', 'Video Decoding', [['vaapi', 'Graphics card (VA-API)'],
            ['none', 'Processor']]));
        page.add(desktop);

        const audio = new Adw.PreferencesGroup({title: 'Sound',
            description: 'Off by default: with the sound off no audio stream is opened at all.'});
        audio.add(switchRow(s, 'desktop-audio-enabled', 'Desktop Wallpaper Sound'));
        const dVol = volumeRow(s, 'desktop-audio-volume', 'Desktop Volume');
        s.bind('desktop-audio-enabled', dVol, 'sensitive', Gio.SettingsBindFlags.GET);
        audio.add(dVol);
        audio.add(switchRow(s, 'audio-auto-mute-on-other-media', 'Mute While Other Media Plays',
            'Music or a video playing anywhere else silences the wallpaper until it stops'));
        page.add(audio);
        return page;
    }

    // ----- 2. Finder & Top Bar
    _topBarPage(window, s) {
        const page = new Adw.PreferencesPage({title: 'Finder & Top Bar', icon_name: 'view-app-grid-symbolic'});
        const bar = new Adw.PreferencesGroup({title: 'Top bar',
            description: 'Finder, Places and the app indicator, at the left of the bar. MK Shell Engine\'s own Finder and app pill stand aside while these show.'});
        bar.add(switchRow(s, 'topbar-enabled', 'Show Finder, Places and the App Indicator'));
        page.add(bar);

        const finder = new Adw.PreferencesGroup({title: 'Finder'});
        finder.add(comboRow(s, 'finder-logo-preset', 'Logo', [['fedora-blue', 'Fedora Blue'],
            ['fedora-mono', 'Fedora Monochrome'], ['mk', 'MK Emblem'], ['apple', 'Apple Fruit'], ['custom', 'Custom Image'],
            ['none', 'None']]));
        const custom = fileRow(window, s, 'finder-custom-logo', 'Custom Logo Image', IMAGE_TYPES, 'None chosen',
            GLib.UserDirectory.DIRECTORY_PICTURES);
        const syncCustom = () => (custom.sensitive = s.get_string('finder-logo-preset') === 'custom');
        s.connect('changed::finder-logo-preset', syncCustom);
        syncCustom();
        finder.add(custom);
        finder.add(switchRow(s, 'finder-show-label', 'Show the Label'));
        const label = new Adw.EntryRow({title: 'Label Text', text: s.get_string('finder-label'), show_apply_button: true});
        label.connect('apply', () => s.set_string('finder-label', label.text.trim()));
        finder.add(label);
        finder.add(scaleRow(s, 'finder-icon-size', 'Logo Size', 14, 30, 1, 'px', 'The top bar follows as you drag'));
        finder.add(switchRow(s, 'finder-logo-circular', 'Round Custom Logo', 'A picture is cropped to a circle, like an avatar'));
        page.add(finder);

        const more = new Adw.PreferencesGroup({title: 'Places and the app indicator'});
        more.add(switchRow(s, 'places-show-text', 'Places Label', 'Off: an icon only'));
        more.add(switchRow(s, 'show-app-indicator', 'App Indicator',
            'The focused app\'s icon and name, with New Window, Hide, Maximize, Close and Quit'));
        page.add(more);
        return page;
    }

    // ----- 3. Performance & Refresh Rate
    _performancePage(window, s) {
        const page = new Adw.PreferencesPage({title: 'Performance & Refresh Rate', icon_name: 'power-profile-performance-symbolic'});
        const perf = new Adw.PreferencesGroup({title: 'Lock screen'});
        perf.add(switchRow(s, 'zero-lag-lock', 'Zero-Lag Lock Screen',
            'A blur pass only while something is blurred, the video in step with the screen\'s refresh rate'));
        perf.add(switchRow(s, 'prompt-change-blur', 'Blur While the Password Field Shows', 'A single blur pass, only then'));
        perf.add(scaleRow(s, 'prompt-blur-radius', 'Password Field Blur', 0, 40, 1, 'px'));
        // Live Lock Screen's "at the end": 0 loops, 1 holds the last frame
        const loop = new Adw.SwitchRow({title: 'Loop the Video', subtitle: 'Off: it plays once and holds its last frame'});
        loop.active = s.get_int('general-action-on-end') === 0;
        loop.connect('notify::active', () => s.set_int('general-action-on-end', loop.active ? 0 : 1));
        perf.add(loop);
        page.add(perf);

        const gdm = new Adw.PreferencesGroup({title: 'Login screen',
            description: 'GDM (the login screen) keeps its own display settings: copying yours there makes it run at your refresh rate and resolution, with no mode switch as you log in.'});
        const row = new Adw.ActionRow({title: 'Sync Refresh Rate to GDM', subtitle: 'Asks for your password'});
        const button = new Gtk.Button({label: 'Sync', valign: Gtk.Align.CENTER, css_classes: ['suggested-action']});
        button.connect('clicked', () => {
            if (!rootOwned(GDM_HELPER)) {
                row.subtitle = 'Not installed yet: run sudo ./setup.sh once, or sudo scripts/setup-system-optimizations.sh';
                return;
            }
            button.sensitive = false;
            row.subtitle = 'Waiting for your password…';
            run(['pkexec', GDM_HELPER], (ok, out) => {
                button.sensitive = true;
                row.subtitle = GLib.markup_escape_text(ok ? out.trim().split('\n').pop()
                    : `Not synced: ${out.trim().split('\n').pop() || 'cancelled'}`, -1);
            });
        });
        row.add_suffix(button);
        gdm.add(row);
        page.add(gdm);
        return page;
    }

    // ----- 4. Power & Hibernate
    _powerPage(s) {
        const page = new Adw.PreferencesPage({title: 'Power & Hibernate', icon_name: 'system-shutdown-symbolic'});
        const group = new Adw.PreferencesGroup({title: 'Hibernate',
            description: 'Saves everything to disk and powers off; it all comes back as it was.'});
        group.add(switchRow(s, 'show-hibernate', 'Hibernate Buttons',
            'In the Finder menu, Quick Settings\' power menu and the lock screen\'s power button'));
        group.add(switchRow(s, 'remap-sleep-to-hibernate', 'Sleep Means Hibernate',
            'This extension\'s Sleep buttons hibernate instead'));
        const status = new Adw.ActionRow({title: 'This Computer', subtitle: 'Checking…'});
        const check = () => run([GLib.build_filenamev([BIN, 'mk-hibernate']), '--check'], (ok, out) => {
            status.subtitle = ok ? GLib.markup_escape_text(out.trim(), -1)
                : 'mk-hibernate isn\'t installed yet (./sync.sh)';
        });
        const again = new Gtk.Button({icon_name: 'view-refresh-symbolic', valign: Gtk.Align.CENTER, css_classes: ['flat'],
            tooltip_text: 'Check again'});
        again.connect('clicked', check);
        status.add_suffix(again);
        check();
        group.add(status);
        page.add(group);

        const setup = new Adw.PreferencesGroup({title: 'Setting it up',
            description: 'Once, in a terminal: scripts/setup-hibernate.sh shows what is set up; with sudo and --apply it does it (a swap file the size of your memory, the kernel\'s resume setting, and permission to hibernate without a password). Secure Boot keeps the kernel from hibernating while it\'s on.'});
        page.add(setup);

        const about = new Adw.PreferencesGroup({title: 'About',
            description: 'MehulK Workstation and Sonoma Suite, v18.0 (MehulK Personal Edition), by MehulK. ' +
                'Built on WACK Sonoma Lockscreen by rinzler69-wastaken (GPL-3.0) and Live Lock Screen by nick-redwill ' +
                '(AGPL-3.0); the whole is under AGPL-3.0 (LICENSE.AGPL-3.0, NOTICE).'});
        page.add(about);
        return page;
    }
}

// a file root owns and only root can change (else pkexec would run what anyone wrote)
function rootOwned(path) {
    try {
        const info = Gio.File.new_for_path(path).query_info('unix::uid,unix::mode,standard::type,standard::is-symlink',
            Gio.FileQueryInfoFlags.NOFOLLOW_SYMLINKS, null);
        return info.get_file_type() === Gio.FileType.REGULAR && info.get_attribute_uint32('unix::uid') === 0 &&
            (info.get_attribute_uint32('unix::mode') & 0o022) === 0;
    } catch {
        return false;
    }
}

// a command's output, asynchronously: done(succeeded, stdout + stderr)
// (the live preview group is built per page: a widget lives in one place)

function run(argv, done) {
    try {
        const proc = Gio.Subprocess.new(argv, Gio.SubprocessFlags.STDOUT_PIPE | Gio.SubprocessFlags.STDERR_MERGE);
        proc.communicate_utf8_async(null, null, (p, res) => {
            try {
                const [, out] = p.communicate_utf8_finish(res);
                done(p.get_successful(), out ?? '');
            } catch (e) {
                done(false, e.message);
            }
        });
    } catch (e) {
        done(false, e.message);
    }
}

// ~/.config/mk/wallpaper.json's note of the desktop video, emptied (desktop.js restores a desktop
// video that was emptied while the note still named it)
function forgetDesktopNote() {
    const path = GLib.build_filenamev([GLib.get_user_config_dir(), 'mk', 'wallpaper.json']);
    try {
        const note = JSON.parse(new TextDecoder().decode(GLib.file_get_contents(path)[1]));
        note.desktop = '';
        GLib.file_set_contents(path, JSON.stringify(note, null, 2));
    } catch {}
}

function fileRow(window, s, key, title, types, none, folder) {
    const row = new Adw.ActionRow({title});
    const show = () => {
        const path = s.get_string(key);
        row.subtitle = GLib.markup_escape_text(path ? GLib.path_get_basename(path) : none, -1);
    };
    show();
    s.connect(`changed::${key}`, show);
    const choose = new Gtk.Button({label: 'Choose…', valign: Gtk.Align.CENTER});
    choose.connect('clicked', () => {
        const filter = new Gtk.FileFilter({name: title});
        types.forEach(t => filter.add_mime_type(t));
        const filters = new Gio.ListStore({item_type: Gtk.FileFilter});
        filters.append(filter);
        const dialog = new Gtk.FileDialog({title, filters, default_filter: filter});
        const dir = GLib.get_user_special_dir(folder);
        if (dir)
            dialog.set_initial_folder(Gio.File.new_for_path(dir));
        dialog.open(window, null, (d, res) => {
            try {
                const picked = d.open_finish(res);
                if (picked)
                    s.set_string(key, picked.get_path());
            } catch {}                                 // (cancelled)
        });
    });
    const clear = new Gtk.Button({icon_name: 'edit-clear-symbolic', valign: Gtk.Align.CENTER, css_classes: ['flat'],
        tooltip_text: 'Clear'});
    clear.connect('clicked', () => {
        if (key === 'desktop-wallpaper-path')
            forgetDesktopNote();                  // (cleared on purpose: desktop.js mustn't put it back)
        s.set_string(key, '');
    });
    row.add_suffix(choose);
    row.add_suffix(clear);
    return row;
}

function switchRow(s, key, title, subtitle = '') {
    const row = new Adw.SwitchRow({title, subtitle});
    s.bind(key, row, 'active', Gio.SettingsBindFlags.DEFAULT);
    return row;
}

function comboRow(s, key, title, choices) {
    const row = new Adw.ComboRow({title, model: Gtk.StringList.new(choices.map(([, label]) => label))});
    const sync = () => {
        const i = choices.findIndex(([value]) => value === s.get_string(key));
        row.selected = Math.max(0, i);
    };
    sync();
    s.connect(`changed::${key}`, sync);
    row.connect('notify::selected', () => {
        const value = choices[row.selected]?.[0];
        if (value && value !== s.get_string(key))
            s.set_string(key, value);
    });
    return row;
}

function slider(min, max, step, format) {
    const scale = Gtk.Scale.new_with_range(Gtk.Orientation.HORIZONTAL, min, max, step);
    scale.set_hexpand(true);
    scale.set_size_request(220, -1);
    scale.set_valign(Gtk.Align.CENTER);
    scale.set_draw_value(true);
    scale.set_value_pos(Gtk.PositionType.RIGHT);
    scale.set_format_value_func((_s, v) => format(v));
    return scale;
}

function scaleRow(s, key, title, min, max, step, unit, subtitle = '') {
    const row = new Adw.ActionRow({title, subtitle});
    const scale = slider(min, max, step, v => `${Math.round(v)} ${unit}`);
    scale.set_value(s.get_int(key));
    scale.connect('value-changed', () => {
        const v = Math.round(scale.get_value() / step) * step;
        if (v !== s.get_int(key))
            s.set_int(key, v);
    });
    s.connect(`changed::${key}`, () => {
        if (Math.round(scale.get_value()) !== s.get_int(key))
            scale.set_value(s.get_int(key));
    });
    row.add_suffix(scale);
    return row;
}

// a 0-1 volume (a double key) as 0-100 %; the shell follows it as it moves
function volumeRow(s, key, title) {
    const row = new Adw.ActionRow({title});
    const scale = slider(0, 100, 1, v => `${Math.round(v)} %`);
    scale.set_value(Math.round(s.get_double(key) * 100));
    scale.connect('value-changed', () => {
        const v = Math.round(scale.get_value()) / 100;
        if (Math.abs(v - s.get_double(key)) > 0.001)
            s.set_double(key, v);
    });
    s.connect(`changed::${key}`, () => {
        const v = Math.round(s.get_double(key) * 100);
        if (Math.round(scale.get_value()) !== v)
            scale.set_value(v);
    });
    row.add_suffix(scale);
    return row;
}
