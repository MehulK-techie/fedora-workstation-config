// MK Indicator: reading where an actor is on screen, safely. Every geometry read and every
// blur gate in this extension goes through here. A copy of mk-shell-engine@mehulk/modules/geometry.js
// (an extension cannot import another's files); tests/js/geometry.test.js checks the two stay the same.
//
// Why: Clutter's get_transformed_extents() on an actor that has no allocation (just made, or
// unrealized when it, or a parent, left the stage) hits a g_warn_if_reached(), logged as
//   clutter_actor_get_transformed_extents: code should not be reached
// and the engine read extents from relayout signals, so opening the Overview (which re-lays out
// and unmaps a lot) flooded the journal. get_transformed_position() / get_transformed_size() on
// an actor that isn't on the stage don't warn, but return nonsense (0,0, the preferred size).
// So nothing here touches an actor's transform unless it is mapped, on global.stage and has
// an allocation; otherwise the answer is null and the caller skips the update.
//
// No GNOME Shell imports: tests/js/geometry.test.js runs this under plain gjs.

// the stage everything must be on (global.stage in GNOME Shell; a test may set its own)
function stage() {
    return globalThis.global?.stage ?? null;
}

// Has ACTOR been allocated (since it last joined the stage)? An unallocated box is
// {x1: +inf, y1: +inf, x2: -inf, y2: -inf} (CLUTTER_ACTOR_BOX_UNINITIALIZED).
export function allocated(actor) {
    try {
        const box = actor.get_allocation_box();
        return !!box && [box.x1, box.y1, box.x2, box.y2].every(Number.isFinite);
    } catch {
        return false;               // (disposed)
    }
}

// Is ACTOR mapped and on global.stage? (What a blur needs to run.)
export function shown(actor) {
    if (!actor)
        return false;
    try {
        const s = stage();
        return !!actor.mapped && !!s && actor.get_stage() === s;
    } catch {
        return false;               // (disposed)
    }
}

// shown() and allocated: its transformed geometry can be read.
export function onStage(actor) {
    return shown(actor) && allocated(actor);
}

// ACTOR's bounding box on screen, {x, y, width, height}, or null while it can't be read
// (not on the stage, unmapped, never allocated, or not a finite box).
export function extents(actor) {
    if (!onStage(actor))
        return null;
    try {
        const e = actor.get_transformed_extents();
        const r = {x: e.origin.x, y: e.origin.y, width: e.size.width, height: e.size.height};
        return Object.values(r).every(Number.isFinite) ? r : null;
    } catch {
        return null;
    }
}

// ACTOR's transformed position and size, {x, y, width, height}, or null (as extents()).
export function rect(actor) {
    if (!onStage(actor))
        return null;
    try {
        const [x, y] = actor.get_transformed_position();
        const [width, height] = actor.get_transformed_size();
        const r = {x, y, width, height};
        return Object.values(r).every(Number.isFinite) ? r : null;
    } catch {
        return null;
    }
}

// Keep EFFECT (a Shell.BlurEffect or any other) switched off whenever ACTOR is unmapped or
// off global.stage, and while WANT() is false; on otherwise. Returns {sync, release}: sync()
// re-checks (call it when WANT's answer changes), release() stops following the actor.
export function gateEffect(actor, effect, want = () => true) {
    const sync = () => {
        try {
            effect.enabled = shown(actor) && !!want();
        } catch {}                  // (the effect or actor is gone)
    };
    let id = 0;
    try {
        id = actor.connect('notify::mapped', sync);
    } catch {}
    sync();
    return {
        sync,
        release() {
            if (!id)
                return;
            try {
                actor.disconnect(id);
            } catch {}
            id = 0;
        },
    };
}
