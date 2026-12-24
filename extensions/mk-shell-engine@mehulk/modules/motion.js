// MK Shell Engine: how things move when their content changes, in one place. Only opacity, position and
// scale (the graphics card's work: nothing is laid out again), always from where it is now, and nothing
// at all with animations off or GNOME's Reduced Motion on.
import Clutter from 'gi://Clutter';
import St from 'gi://St';

const CUBIC = Clutter.AnimationMode.EASE_OUT_CUBIC;

// May things move? (Settings > Accessibility: animations off, or Reduced Motion)
export function moving() {
    const s = St.Settings.get();
    return s.enable_animations && !(s.reduced_motion ?? 0);
}

// ACTORS show something new: APPLY() changes it, then they come in from DIRECTION (1: from the right,
// -1: from the left, 0: a fade only)
export function slideIn(actors, direction, duration, apply = () => {}, distance = 10) {
    for (const a of actors)
        a.remove_all_transitions();
    apply();
    for (const a of actors) {
        if (!moving() || !a.mapped) {
            a.set({opacity: 255, translation_x: 0});
            continue;
        }
        a.set({opacity: 0, translation_x: direction * distance});
        // (cut short or not, it ends whole and in place)
        a.ease({opacity: 255, translation_x: 0, duration, mode: CUBIC,
            onStopped: done => done && a.set({opacity: 255, translation_x: 0})});
    }
}
