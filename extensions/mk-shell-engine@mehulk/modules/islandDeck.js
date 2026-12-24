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
import { Module } from './base.js';
import { slideIn } from './motion.js';

export const TABS = [['controls', 'Island'], ['calendar', 'Calendar'], ['notifications', 'Notifications']];
const SWITCH_MS = 140;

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
        this.own(this._tabs);
        this.menu.box.insert_child_at_index(this._tabs, 0);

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

    // Ctrl+Tab, Ctrl+Shift+Tab: the next tab, the one before
    _key(event) {
        if (event.type() !== Clutter.EventType.KEY_PRESS || !(event.get_state() & Clutter.ModifierType.CONTROL_MASK))
            return Clutter.EVENT_PROPAGATE;
        const sym = event.get_key_symbol(), back = sym === Clutter.KEY_ISO_Left_Tab ||
            (sym === Clutter.KEY_Tab && (event.get_state() & Clutter.ModifierType.SHIFT_MASK));
        if (sym !== Clutter.KEY_Tab && !back)
            return Clutter.EVENT_PROPAGATE;
        const i = TABS.findIndex(([id]) => id === this.tab);
        this.select(TABS[(i + (back ? TABS.length - 1 : 1)) % TABS.length][0]);
        return Clutter.EVENT_STOP;
    }
}
