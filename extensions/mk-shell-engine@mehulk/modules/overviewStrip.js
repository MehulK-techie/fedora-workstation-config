// MK Shell Engine: the Overview's workspace strip (the mini thumbnails on the right of the Overview)
// stays visible with one or two desktops, so you can always see how many there are, drag a window
// onto a thumbnail to send it there, and drop it between two thumbnails (or on the empty last one)
// to make a new desktop. GNOME shows the strip only once there is more than one desktop; this keeps
// it up. The drag-and-drop itself is GNOME's own.
//
// An override on the one thumbnails-box INSTANCE (nothing on a prototype), put back on destroy.
// Every step is guarded: if this GNOME names things differently, the strip is simply GNOME's own.
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import { Module } from './base.js';

export class OverviewStrip extends Module {
    constructor() {
        super('overview strip');
        const box = Main.overview._overview?._controls?._thumbnailsBox;
        if (!box || typeof box._updateShouldShow !== 'function') {
            console.warn('mk-shell-engine: overview strip: this GNOME has no _updateShouldShow, leaving GNOME\'s own strip');
            return;
        }
        this._box = box;
        box._updateShouldShow = function () {
            if (this._shouldShow === true)
                return;
            this._shouldShow = true;
            this.notify?.('should-show');
        };
        this.onDestroy(() => {
            delete box._updateShouldShow;                // (the class's own again)
            try {
                box._updateShouldShow();
            } catch (e) {
                console.warn(`mk-shell-engine: overview strip restore: ${e.message}`);
            }
        });
        try {
            box._updateShouldShow();
        } catch (e) {
            console.warn(`mk-shell-engine: overview strip: ${e.stack ?? e.message}`);
        }
    }
}
