// MK Shell Engine: the opened Dynamic Island: one card under the centre capsule, with three tabs.
//   Island         the dial, the player and the quick actions (controlCard.js; Super+I, the song, the time)
//   Calendar       the month, and beside it the chosen day's tasks (calendarDeck.js; the date)
//   Notifications  the notifications, and beside them the latest copies (notifyCenter.js; Super+M)
//
// It is GNOME's own calendar menu, so its key, its grab, Esc, a click outside and screen readers work as
// they always did. Its two columns, which used to share one row with everything else, are the pages here:
// one is shown at a time, each with room of its own, all equally wide (the tabs never move).
import Clutter from 'gi://Clutter';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as BoxPointer from 'resource:///org/gnome/shell/ui/boxpointer.js';
import { Module } from './base.js';
import { moving, slideIn } from './motion.js';

export const TABS = [['controls', 'Island'], ['calendar', 'Calendar'], ['notifications', 'Notifications']];
const SWITCH_MS = 140;
// how the card comes and goes: the graphics card's work only (scale, position, opacity)
const OPEN = {scale: 0.96, y: -8, ms: 180, mode: Clutter.AnimationMode.EASE_OUT_CUBIC};
const CLOSE = {scale: 0.97, y: -6, ms: 130, mode: Clutter.AnimationMode.EASE_OUT_QUAD};

const column = style_class => new St.BoxLayout({orientation: Clutter.Orientation.VERTICAL, style_class, visible: false});

export class IslandDeck extends Module {
    // CONTROLS: the Controls page; ONCHANGE(tab): the shown tab ('' when closed)
    constructor(controls, onChange) {
        super('island');
        const dm = Main.panel.statusArea.dateMenu;
        this.menu = dm.menu;
        this._onChange = onChange;
        this.tab = 'controls';
        this._pages = dm._messageList?.get_parent();
        this._month = dm._calendar?.get_parent();
        if (!this._pages || this._month?.get_parent() !== this._pages)
            throw new Error('GNOME\'s calendar menu has changed shape');
        this.menu.box.add_style_class_name('mk-deck');
        // (GNOME freezes the menu's size while another day than today is chosen, and whatever then needs
        // more room is drawn over its neighbours. Every page here has a size of its own.)
        this._layout = this._pages.get_parent().layout_manager;
        this._layout.frozen = false;
        Object.defineProperty(this._layout, 'frozen', {configurable: true, get: () => false, set: () => {}});

        this._tabs = new St.BoxLayout({style_class: 'mk-deck-tabs', x_align: Clutter.ActorAlign.CENTER});
        this._buttons = TABS.map(([id, name]) => {
            const b = new St.Button({label: name, style_class: 'mk-deck-tab', can_focus: true, accessible_name: name});
            this.connect(b, 'clicked', () => this.select(id));
            this._tabs.add_child(b);
            return [id, b];
        });
        // the tabs in the middle; at the right, what a page puts there (header())
        this._head = this.own(new St.Widget({layout_manager: new Clutter.BinLayout(), x_expand: true, style_class: 'mk-deck-head'}));
        this._tabs.x_expand = true;
        this._head.add_child(this._tabs);
        this._extras = [];
        this.menu.box.insert_child_at_index(this._head, 0);

        // beside the month: the day's tasks; beside the notifications: the latest copies
        this.agenda = this.own(column('mk-deck-side mk-deck-agenda'));
        this.copies = this.own(column('mk-deck-side mk-deck-copies'));
        this.foot = new St.BoxLayout({style_class: 'mk-deck-foot'});
        this._controls = this.own(controls);
        this._pages.insert_child_above(this.copies, dm._messageList);
        this._pages.insert_child_above(this.agenda, this._month);
        this._pages.add_child(controls);
        this._parts = {controls: [controls], calendar: [this._month, this.agenda], notifications: [dm._messageList, this.copies]};
        for (const part of [this._month, dm._messageList])
            part.add_style_class_name('mk-deck-main');

        this.connect(this.menu, 'open-state-changed', (_m, open) => this._toggled(open));
        this.connect(this.menu.actor, 'captured-event', (_a, event) => this._key(event));
        this.connect(Main.sessionMode, 'updated', () => this._show());
        this._ownMotion();
        Main.panel._mkDeck = this;
        this._show();
        this.onDestroy(() => {
            if (Main.panel._mkDeck === this)
                delete Main.panel._mkDeck;
            this.menu.close({animate: false});
            this.menu.sourceActor = dm;
            delete this._layout.frozen;
            this._pages.remove_all_transitions();
            this._pages.set({opacity: 255, translation_x: 0});
            for (const part of [this._month, dm._messageList]) {
                part.remove_style_class_name('mk-deck-main');
                part.visible = true;
            }
            this.menu.box.remove_style_class_name('mk-deck');
        });
    }

    get isOpen() {
        return this.menu.isOpen;
    }

    // ACTOR at the header's right, while TAB is shown
    header(actor, tab) {
        actor.set({x_expand: true, x_align: Clutter.ActorAlign.END, y_align: Clutter.ActorAlign.CENTER});
        this._head.add_child(actor);
        this._extras.push([actor, tab]);
        this._show();
    }

    // the tabs' buttons, for the keyboard (or only the one that's shown)
    tabs(shown = false) {
        return shown ? this._buttons.find(([id]) => id === this.tab)[1] : this._buttons.map(([, b]) => b);
    }

    // This one menu's own way of opening and closing. Each starts from where the card is now, so pressing the
    // key again halfway turns it round; and however it ends, a closed card is hidden: nothing is left over the
    // desktop that takes clicks. (GNOME's own open and close do the rest, without their animation.)
    _ownMotion() {
        const card = this.menu.actor, {NONE} = BoxPointer.PopupAnimation;
        const rest = {opacity: 255, scale_x: 1, scale_y: 1, translation_y: 0};
        let closing = false;
        const open = (animate, done) => {
            const from = card.visible && closing ? {opacity: card.opacity, scale_x: card.scale_x, scale_y: card.scale_y,
                translation_y: card.translation_y} : {opacity: 0, scale_x: OPEN.scale, scale_y: OPEN.scale, translation_y: OPEN.y};
            closing = false;
            card.remove_all_transitions();
            delete card.open;                        // (the class's own, once)
            card.open(NONE, done);
            card.open = open;
            card.remove_all_transitions();
            card.set(rest);
            if (!animate || !moving())
                return;
            card.set_pivot_point(0.5, 0);
            card.set(from);
            card.ease({...rest, duration: OPEN.ms, mode: OPEN.mode});
        };
        const close = (animate, done) => {
            if (!card.visible)
                return;
            card.remove_all_transitions();
            const end = () => {
                closing = false;
                delete card.close;
                card.close(NONE, done);
                card.close = close;
                card.remove_all_transitions();
                card.set(rest);
            };
            if (!animate || !moving() || !card.mapped) {
                end();
                return;
            }
            closing = true;
            card.set_pivot_point(0.5, 0);
            for (const part of [card._muteInput, card._muteKeys].filter(Boolean))
                part.enabled = true;                 // (a card on its way out takes no key and no click)
            card.ease({opacity: 0, scale_x: CLOSE.scale, scale_y: CLOSE.scale, translation_y: CLOSE.y, duration: CLOSE.ms, mode: CLOSE.mode,
                onStopped: finished => finished && closing && end()});
        };
        card.open = open;
        card.close = close;
        this.onDestroy(() => {
            card.remove_all_transitions();
            delete card.open;
            delete card.close;
            card.set(rest);
            if (!this.menu.isOpen)
                card.hide();
        });
    }

    // Open on TAB, or go to it when it's already open
    open(tab) {
        if (!this.alive || Main.sessionMode.isLocked)
            return;
        if (this.menu.isOpen) {
            this.select(tab);
            return;
        }
        this._asked = tab;
        this.menu.open();
        this._asked = null;
    }

    toggle(tab) {
        if (this.menu.isOpen && this.tab === tab)
            this.menu.close();
        else
            this.open(tab);
    }

    select(tab) {
        if (tab === this.tab)
            return;
        const order = TABS.map(([id]) => id);
        const from = order.indexOf(this.tab), to = order.indexOf(tab);
        this.tab = tab;
        slideIn([this._pages], Math.sign(to - from), SWITCH_MS, () => this._show(), 14);
        if (this.menu.isOpen)
            this._onChange(tab);
    }

    _show() {
        for (const [id, parts] of Object.entries(this._parts))
            parts.forEach(p => (p.visible = id === this.tab));
        for (const [id, b] of this._buttons)
            (id === this.tab ? b.add_style_pseudo_class : b.remove_style_pseudo_class).call(b, 'checked');
        for (const [actor, tab] of this._extras)
            actor.visible = tab === this.tab;
    }

    _toggled(open) {
        // it hangs from the middle of the capsule, whatever is in it (GNOME places it right after this)
        this.menu.sourceActor = open ? Main.panel._centerBox : Main.panel.statusArea.dateMenu;
        if (!open) {
            this._onChange('');
            return;
        }
        // (opened by GNOME itself, Super+M or a click on a notification's dot: that's for the notifications)
        this.tab = this._asked ?? 'notifications';
        this._pages.remove_all_transitions();
        this._pages.set({opacity: 255, translation_x: 0});
        this._show();
        this._onChange(this.tab);
    }

    // Ctrl+Tab or ], Ctrl+Shift+Tab or [: the next tab, the one before
    _key(event) {
        if (event.type() !== Clutter.EventType.KEY_PRESS)
            return Clutter.EVENT_PROPAGATE;
        const sym = event.get_key_symbol(), state = event.get_state(), {CONTROL_MASK, SHIFT_MASK, MOD1_MASK, SUPER_MASK} = Clutter.ModifierType;
        let by = 0;
        if (state & CONTROL_MASK)
            by = sym === Clutter.KEY_ISO_Left_Tab || (sym === Clutter.KEY_Tab && state & SHIFT_MASK) ? -1 : sym === Clutter.KEY_Tab ? 1 : 0;
        else if (!(state & (MOD1_MASK | SUPER_MASK)) && !(global.stage.get_key_focus() instanceof Clutter.Text))
            by = sym === Clutter.KEY_bracketleft ? -1 : sym === Clutter.KEY_bracketright ? 1 : 0;
        if (!by)
            return Clutter.EVENT_PROPAGATE;
        const i = TABS.findIndex(([id]) => id === this.tab);
        this.select(TABS[(i + by + TABS.length) % TABS.length][0]);
        // (the page that had the keyboard is gone: Tab goes on from the header into the new one)
        if (this.tab !== 'controls')
            global.stage.set_key_focus(this.tabs(true));
        return Clutter.EVENT_STOP;
    }
}
