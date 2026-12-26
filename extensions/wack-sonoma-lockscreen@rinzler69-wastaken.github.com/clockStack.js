// MK: what goes with the lock screen's clock, kept with the clock itself.
// WACK takes the time and date out of GNOME's clock box into a wrapper of its own
// (placed by hand, 9 % down the screen) and leaves the box behind, empty, at the
// screen's top-left corner: anything added to that box showed up there, small and
// cramped. Here the tagline, the battery and weather row and Now Playing go into a
// column inside WACK's wrapper, right under the time.
import Clutter from 'gi://Clutter';
import St from 'gi://St';

const GAP = 6;                         // between the time and the column under it

// WACK's wrapper, when the time is in one (null: still in GNOME's own clock box)
function wrapperOf(time) {
    const parent = time?.get_parent();
    return parent && !parent.has_style_class_name?.('unlock-dialog-clock') ? parent : null;
}

function place(wrapper) {
    const {time, under} = wrapper._mk;
    if (!time.get_parent() || !under.get_parent())
        return;
    under.set_position(0, Math.round(time.y + time.height + GAP));
    under.width = wrapper.width;
}

function parts(time) {
    const wrapper = wrapperOf(time);
    if (!wrapper)
        return null;
    if (wrapper._mk && wrapper._mk.under.get_parent() === wrapper)
        return wrapper._mk;
    const under = new St.BoxLayout({orientation: Clutter.Orientation.VERTICAL, style_class: 'wack-under-clock'});
    wrapper.add_child(under);
    wrapper._mk = {time, under};
    const queue = () => place(wrapper);
    time.connectObject('notify::allocation', queue, under);
    wrapper.connectObject('notify::width', queue, under);
    under.connectObject('notify::allocation', queue, under);
    under.connect('child-added', (_u, child) => (child.x_align = Clutter.ActorAlign.CENTER));
    under.connect('destroy', () => {
        time.disconnectObject?.(under);
        wrapper.disconnectObject?.(under);
        if (wrapper._mk?.under === under)
            wrapper._mk = null;
    });
    place(wrapper);
    return wrapper._mk;
}

// the column right under the time (GNOME's own clock box when WACK hasn't moved the time)
export function underClock(time) {
    return parts(time)?.under ?? time?.get_parent() ?? null;
}
