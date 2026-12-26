// The clipboard's large look at a picture (Space): over the deck, as big as the screen allows, sharp at the
// size you see. The picture is decoded on a worker thread and never whole when it's bigger than that (a 4K
// screenshot is 32 MB); its small copy shows until then, and closing it lets the memory go.
import Clutter from 'gi://Clutter';
import Cogl from 'gi://Cogl';
import GdkPixbuf from 'gi://GdkPixbuf';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import St from 'gi://St';

const SHARE = 0.78;              // of the screen, at most

export class Look {
    // ROOT: the full-screen layer it's drawn on; ONCLICK(): it was clicked
    constructor(root, onClick) {
        this._root = root;
        this._onClick = onClick;
        this.item = null;
    }

    get isOpen() {
        return this.item !== null;
    }

    // ITEM {image, w, h}, THUMB: its small copy's path, WORDS: the line under it
    show(item, thumb, words) {
        const first = !this._box;
        if (first) {
            this._box = new St.BoxLayout({style_class: 'mk-clip-look', orientation: Clutter.Orientation.VERTICAL, reactive: true});
            this._picture = new St.Widget({style_class: 'mk-clip-look-picture', x_align: Clutter.ActorAlign.CENTER,
                layout_manager: new Clutter.BinLayout()});
            this._line = new St.Label({style_class: 'mk-clip-look-line', x_align: Clutter.ActorAlign.CENTER});
            this._box.add_child(this._picture);
            this._box.add_child(this._line);
            this._box.connect('button-release-event', () => {
                this._onClick();
                return Clutter.EVENT_STOP;
            });
            this._root.add_child(this._box);
        }
        this._stop();
        this.item = item;
        const {scale_factor: hidpi} = St.ThemeContext.get_for_stage(global.stage);
        const [w, h] = [item.w || 640, item.h || 400];
        const scale = Math.min(hidpi, this._root.width * SHARE / w, this._root.height * SHARE / h);
        const [width, height] = [Math.max(1, Math.round(w * scale)), Math.max(1, Math.round(h * scale))];
        this._picture.set({width, height, content: null,
            style: GLib.file_test(thumb, GLib.FileTest.EXISTS) ? `background-image: url("file://${thumb}");` : ''});
        this._line.text = words;
        const [, all] = this._box.get_preferred_width(-1), [, tall] = this._box.get_preferred_height(all);
        this._box.set_position(Math.round((this._root.width - all) / 2), Math.round((this._root.height - tall) / 2));
        if (first) {
            this._box.set_pivot_point(0.5, 0.5);
            this._box.set({opacity: 0, scale_x: 0.97, scale_y: 0.97});
            this._box.ease({opacity: 255, scale_x: 1, scale_y: 1, duration: 130, mode: Clutter.AnimationMode.EASE_OUT_CUBIC});
        }
        this._load(item, Math.min(width, w), Math.min(height, h));
    }

    _load(item, width, height) {
        const cancel = this._cancel = new Gio.Cancellable(), picture = this._picture;
        Gio.File.new_for_path(item.image).read_async(GLib.PRIORITY_DEFAULT, cancel, (file, opened) => {
            let stream;
            try {
                stream = file.read_finish(opened);
            } catch {
                return;                              // (gone, or closed already: the small one stays)
            }
            GdkPixbuf.Pixbuf.new_from_stream_at_scale_async(stream, width, height, true, cancel, (_s, res) => {
                stream.close_async(GLib.PRIORITY_LOW, null, null);
                try {
                    const pix = GdkPixbuf.Pixbuf.new_from_stream_finish(res);
                    if (cancel.is_cancelled() || this._cancel !== cancel)
                        return;
                    const content = St.ImageContent.new_with_preferred_size(pix.width, pix.height);
                    content.set_bytes(global.stage.context.get_backend().get_cogl_context(), pix.read_pixel_bytes(),
                        pix.has_alpha ? Cogl.PixelFormat.RGBA_8888 : Cogl.PixelFormat.RGB_888, pix.width, pix.height, pix.rowstride);
                    picture.set({content, style: ''});
                    this.sharp = true;
                } catch (e) {
                    if (!cancel.is_cancelled())
                        console.warn(`mk-indicator: clipboard: the large picture: ${e.message}`);
                }
            });
        });
    }

    _stop() {
        this._cancel?.cancel();
        this._cancel = null;
        this.sharp = false;
    }

    hide() {
        this._stop();
        this.item = null;
        this._box?.destroy();
        this._box = this._picture = this._line = null;
    }
}
