// MK Shell Engine: the calendar with a way to plan. In the opened Dynamic Island it's the Calendar tab
// (islandDeck.js): the month on the left, the chosen day on the right. (With the control card switched
// off, GNOME's own two columns stay, and the day's card sits under the month.)
//
// The chosen day: ‹ and › go to the day before and after, a click on its name back to today. Type what it
// is, then a time chip (today: 15m, 1h, tonight 8 PM, tomorrow 9 AM; a later day: 9 AM, noon, 6 PM) or
// Enter (in 1 hour today, 9 AM on a later day). It goes straight into the Companion's tasks, so the
// agenda in the top bar and the reminder notification pick it up at once (agendaStore.js).
//
// Typed times: Enter reads "Review code in 25m", "Call Sam in 2h", "Standup @ 11:30", "Dinner at 7pm"
// (the time leaves the title). Below, that day's tasks in time order, each with a countdown ("in 14m",
// "at 18:30"), a box to tick and ×; click one for its notes, when it was added and Edit Time. Pointing at
// a day in the month shows its tasks. Super+Alt+A opens it with the box ready to type in.
//
// The month is a plain typographic grid, today and the chosen day in the accent; World Clocks and Weather
// only when you've set a place up, GNOME's events only on a day that has some.
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Meta from 'gi://Meta';
import Shell from 'gi://Shell';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import { addTask, completeTask, deleteTask, moveTask, reopenTask, tasksOn } from './agendaStore.js';
import { addWallpaperGlass, desktopCopy } from './blur.js';
import { addKey, removeKey } from './keys.js';

const CAL_GLASS = {sigma: 48, brightness: 0.58};

// Read a time out of what was typed: "in 25m", "in 2h", "in 1h30m",
// "@ 11:30", "at 18:30", "at 7pm", "@6:30 pm". Returns [title, unix time]
// (the time phrase taken out of the title), or [text, null]. DAY: the day
// chosen in the calendar (clock times are on it; past ones today move on a day).
export function parseWhen(text, day = GLib.DateTime.new_now_local()) {
    const rel = text.match(/\s*\bin\s+(?:(\d+)\s*h(?:ours?|rs?)?)?\s*(?:(\d+)\s*m(?:in(?:ute)?s?)?)?\s*$/i);
    if (rel && (rel[1] || rel[2])) {
        const secs = (Number(rel[1] ?? 0) * 60 + Number(rel[2] ?? 0)) * 60;
        if (secs > 0)
            return [text.slice(0, rel.index).trim(), Date.now() / 1000 + secs];
    }
    const abs = text.match(/\s*(?:@|\bat\b)\s*(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\s*$/i);
    if (abs) {
        let h = Number(abs[1]);
        const m = Number(abs[2] ?? 0), half = abs[3]?.toLowerCase();
        if (half === 'pm' && h < 12)
            h += 12;
        else if (half === 'am' && h === 12)
            h = 0;
        if (h < 24 && m < 60) {
            let when = GLib.DateTime.new_local(day.get_year(), day.get_month(), day.get_day_of_month(), h, m, 0);
            if (when.to_unix() <= Date.now() / 1000)
                when = when.add_days(1);           // "at 9" at 10 pm: tomorrow at 9
            return [text.slice(0, abs.index).trim(), when.to_unix()];
        }
    }
    return [text, null];
}

// "Overdue", "in 14m", "at 18:30" (today), "Tue 9:00"
function countdown(at, h24) {
    const d = at - Date.now() / 1000;
    if (d < 0)
        return 'Overdue';
    if (d < 3600)
        return `in ${Math.max(1, Math.round(d / 60))}m`;
    const when = GLib.DateTime.new_from_unix_local(at), now = GLib.DateTime.new_now_local();
    const clock = when.format(h24 ? '%H:%M' : '%-l:%M %p');
    const sameDay = when.get_year() === now.get_year() && when.get_day_of_year() === now.get_day_of_year();
    return sameDay ? `at ${clock}` : `${when.format('%a')} ${clock}`;
}

export class CalendarDeck {
    constructor(settings) {
        this._dateMenu = Main.panel.statusArea.dateMenu;
        const calendar = this._dateMenu?._calendar;
        if (!calendar)
            throw new Error('no calendar in the top bar');
        this._menu = this._dateMenu.menu;
        this._menu.box.add_style_class_name('mk-cal');

        this._deck = Main.panel._mkDeck ?? null;
        this._card = new St.BoxLayout({style_class: 'mk-cal-card', orientation: Clutter.Orientation.VERTICAL, x_expand: true,
            y_expand: Boolean(this._deck)});
        // ‹ the chosen day ›
        const head = new St.BoxLayout({style_class: 'mk-cal-card-head'});
        const step = (icon, name, days) => {
            const b = new St.Button({style_class: 'mk-cal-step', can_focus: true, accessible_name: name, y_align: Clutter.ActorAlign.CENTER,
                child: new St.Icon({icon_name: icon, icon_size: 14})});
            b.connect('clicked', () => this._go(days));
            head.add_child(b);
        };
        this._heading = new St.Label({style_class: 'mk-cal-card-title', x_align: Clutter.ActorAlign.CENTER, y_align: Clutter.ActorAlign.CENTER});
        this._heading.clutter_text.ellipsize = 3;            // END
        const today = new St.Button({child: this._heading, x_expand: true, can_focus: true, accessible_name: 'Back to today',
            style_class: 'mk-cal-today'});
        today.connect('clicked', () => this._go(0));
        step('go-previous-symbolic', 'The day before', -1);
        head.add_child(today);
        step('go-next-symbolic', 'The day after', 1);
        this._entry = new St.Entry({hint_text: 'Add event / reminder…', can_focus: true, x_expand: true,
            style_class: 'mk-cal-entry'});
        this._entry.clutter_text.connect('activate', () => this._save(null));
        this._chips = new St.BoxLayout({style_class: 'mk-cal-chips', orientation: Clutter.Orientation.VERTICAL});
        this._saved = new St.Label({style_class: 'mk-cal-saved', visible: false});
        this._saved.clutter_text.ellipsize = 3;
        this._queue = new St.BoxLayout({orientation: Clutter.Orientation.VERTICAL, style_class: 'mk-cal-queue'});
        this._queueScroll = new St.ScrollView({child: this._queue, style_class: 'mk-cal-queue-scroll', y_expand: true,
            hscrollbar_policy: St.PolicyType.NEVER, vscrollbar_policy: St.PolicyType.AUTOMATIC, overlay_scrollbars: true});
        for (const actor of [head, this._entry, this._chips, this._saved, this._queueScroll])
            this._card.add_child(actor);
        this._iface = new Gio.Settings({schema_id: 'org.gnome.desktop.interface'});
        if (this._deck) {
            this._deck.agenda.add_child(this._card);
            this._foot();
        } else {
            calendar.get_parent().insert_child_above(this._card, calendar);
        }

        this._calendar = calendar;
        this._ids = [
            [calendar, calendar.connect('selected-date-changed', (_c, datetime) => this._chosen(datetime))],
            // hovering a day previews its tasks in the list (the chosen day comes back on leaving)
            [calendar, calendar.connect('motion-event', (_c, event) => this._hoverAt(event))],
            [calendar, calendar.connect('leave-event', () => this._hoverAt(null))],
            [this._menu, this._menu.connect('open-state-changed', (_m, open) => this._glass(open))],
        ];
        this._placeholders();
        this._events();
        // Super+Alt+A: the calendar, ready to type a reminder
        this._settings = settings;
        if (settings) {
            addKey('calendar-quick-add', settings, Meta.KeyBindingFlags.IGNORE_AUTOREPEAT,
                Shell.ActionMode.NORMAL | Shell.ActionMode.OVERVIEW, () => this.quickAdd());
        }
    }

    quickAdd() {
        if (this._menu.isOpen && (!this._deck || this._deck.tab === 'calendar')) {
            this._menu.close();
            return;
        }
        if (this._deck)
            this._deck.open('calendar');
        else
            this._menu.open();
        this._entry.grab_key_focus();
    }

    // the chosen day, DAYS on (0: today)
    _go(days) {
        const from = days ? this._day ?? GLib.DateTime.new_now_local() : GLib.DateTime.new_now_local(), to = from.add_days(days);
        this._calendar.setDate(new Date(to.get_year(), to.get_month() - 1, to.get_day_of_month()));
    }

    // under the tasks: the Focus timer (notifyCenter.js puts it there) and the Calendar app, if there is one
    _foot() {
        this._deck.agenda.add_child(this._deck.foot);
        const app = Gio.AppInfo.get_default_for_type('text/calendar', false);
        if (!app)
            return;
        this._app = new St.Button({label: 'Open Calendar', style_class: 'mk-cal-open button', can_focus: true, x_expand: true,
            x_align: Clutter.ActorAlign.END, y_align: Clutter.ActorAlign.CENTER});
        this._app.connect('clicked', () => {
            this._menu.close();
            app.launch([], global.create_app_launch_context(0, -1));
        });
        this._deck.foot.add_child(this._app);
    }

    // GNOME's events of the chosen day: there only when it has some ("No Events" beside the tasks says nothing)
    _events() {
        const item = this._dateMenu._eventsItem, list = item?._eventsList;
        if (!list)
            return;
        const none = () => list.get_children().every(c => c.has_style_class_name('event-placeholder'));
        const hold = () => item.visible && none() && (item.visible = false);
        this._ids.push([item, item.connect('notify::visible', hold)], [list, list.connect('child-added', () => {
            item.visible = Boolean(item._eventSource?.hasCalendars) && !none();
        })]);
        hold();
    }

    // World Clocks and Weather only once you've set a place up (unset, they were
    // buttons that only said "Add world clocks…" / "Select weather location…")
    _placeholders() {
        const dm = this._dateMenu;
        this._hidden = [];
        const rules = [
            [dm._clocksItem, 'org.gnome.shell.world-clocks'],
            [dm._weatherItem, 'org.gnome.shell.weather'],
        ];
        for (const [item, schema] of rules) {
            if (!item)
                continue;
            let s;
            try {
                s = new Gio.Settings({schema_id: schema});
            } catch {
                continue;
            }
            const unset = () => s.get_value('locations').n_children() === 0;
            const hold = () => {
                if (unset() && item.visible)
                    item.visible = false;
            };
            const ids = [item.connect('notify::visible', hold)];
            const sid = s.connect('changed::locations', () => {
                if (unset())
                    hold();
                else
                    item._sync?.();          // GNOME's own rule again (set up: shown)
            });
            hold();
            this._hidden.push({item, ids, s, sid});
        }
    }

    // The chosen day's tasks (open ones with a time that day), in time order: a card each
    // with its countdown and Done; a click opens its preview (notes, when it was added,
    // Edit Time, Delete, Complete). An empty day says so.
    async _fillQueue(peek = null) {
        const serial = this._serial = (this._serial ?? 0) + 1;
        const day = peek ?? this._day ?? GLib.DateTime.new_now_local();
        const tasks = await tasksOn(day);
        if (!this._card || serial !== this._serial)
            return;                                  // (closed for good, or another day was picked meanwhile)
        this._queue.destroy_all_children();
        const h24 = this._iface.get_string('clock-format') === '24h';
        if (!tasks.length)
            this._queue.add_child(new St.Label({text: 'No tasks scheduled for this day', style_class: 'mk-cal-queue-empty'}));
        for (const task of tasks)
            this._queue.add_child(this._taskCard(task, h24));
    }

    _taskCard(task, h24) {
        const card = new St.BoxLayout({orientation: Clutter.Orientation.VERTICAL, style_class: 'mk-cal-queue-card'});
        const row = new St.BoxLayout({style_class: 'mk-cal-queue-row'});
        const head = new St.Button({x_expand: true, can_focus: true, style_class: 'mk-cal-queue-head',
            accessible_name: `${task.text}: details`});
        const headBox = new St.BoxLayout({style: 'spacing: 8px;', x_expand: true, x_align: Clutter.ActorAlign.FILL});
        const stamp = task.remind_at ?? task.was_at;
        const time = GLib.DateTime.new_from_unix_local(stamp).format(h24 ? '%H:%M' : '%-l:%M %p');
        // a checkbox: ticked, the title is struck through (it stays on the day); unticked, it's back
        const check = new St.Button({style_class: `mk-cal-check${task.done ? ' mk-cal-checked' : ''}`, can_focus: true,
            y_align: Clutter.ActorAlign.CENTER, accessible_name: task.done ? 'Not done' : 'Done',
            child: new St.Icon({icon_name: 'object-select-symbolic', icon_size: 11, opacity: task.done ? 255 : 0})});
        check.connect('clicked', () => this._act(() => (task.done ? reopenTask(task.id) : completeTask(task.id))));
        const title = new St.Label({x_expand: true, y_align: Clutter.ActorAlign.CENTER,
            style_class: `mk-cal-queue-title${task.done ? ' mk-cal-queue-struck' : ''}`});
        title.clutter_text.set_markup(task.done ? `<s>${GLib.markup_escape_text(task.text ?? '', -1)}</s>`
            : GLib.markup_escape_text(task.text ?? '', -1));
        title.clutter_text.ellipsize = 3;      // END
        headBox.add_child(title);
        head.set_child(headBox);
        // its time as a badge (a countdown while it's still to come)
        const when = task.done ? time : countdown(task.remind_at, h24);
        const badge = new St.Label({text: when, y_align: Clutter.ActorAlign.CENTER,
            style_class: when === 'Overdue' ? 'mk-cal-queue-badge mk-cal-queue-late' : 'mk-cal-queue-badge'});
        const remove = new St.Button({style_class: 'mk-cal-remove', can_focus: true, accessible_name: 'Delete',
            y_align: Clutter.ActorAlign.CENTER, child: new St.Icon({icon_name: 'window-close-symbolic', icon_size: 12})});
        remove.connect('clicked', () => this._act(() => deleteTask(task.id)));
        for (const a of [check, head, badge, remove])
            row.add_child(a);
        card.add_child(row);
        // the preview, folded until the card is clicked
        const preview = new St.BoxLayout({orientation: Clutter.Orientation.VERTICAL, style_class: 'mk-cal-queue-preview',
            visible: false});
        const lines = [];
        if (task.notes)
            lines.push(task.notes);
        lines.push(GLib.DateTime.new_from_unix_local(stamp).format('%A %-e %B, ') + time +
            (task.repeat && task.repeat !== 'none' ? ` · repeats ${task.repeat}` : ''));
        if (task.created)
            lines.push(`Added ${GLib.DateTime.new_from_unix_local(Math.round(task.created)).format('%a %-e %b, %H:%M')}`);
        for (const line of lines) {
            const l = new St.Label({text: line, style_class: 'mk-cal-queue-detail'});
            l.clutter_text.line_wrap = true;
            preview.add_child(l);
        }
        const edit = new St.Entry({hint_text: 'New time: in 30m, @ 18:00, 7pm…', can_focus: true, visible: false,
            style_class: 'mk-cal-entry'});
        edit.clutter_text.connect('activate', () => {
            const typed = edit.get_text().trim();                 // ("7pm" or "18:00" alone: at that time)
            const [, at] = parseWhen(`x ${/^\d/.test(typed) ? `at ${typed}` : typed}`,
                GLib.DateTime.new_from_unix_local(stamp));
            if (!at) {
                edit.set_text('');
                edit.hint_text = 'Try: in 30m, @ 18:00, at 7pm';
                return;
            }
            this._act(() => moveTask(task.id, at));
        });
        const actions = new St.BoxLayout({style_class: 'mk-cal-queue-actions'});
        actions.add_child(this._pill('document-edit-symbolic', 'Edit Time', () => {
            edit.visible = !edit.visible;
            if (edit.visible)
                edit.grab_key_focus();
        }));
        actions.add_child(this._pill('user-trash-symbolic', 'Delete', () => this._act(() => deleteTask(task.id)), true));
        actions.add_child(this._pill('object-select-symbolic', 'Complete', () => this._act(() => completeTask(task.id))));
        preview.add_child(actions);
        preview.add_child(edit);
        card.add_child(preview);
        head.connect('clicked', () => {
            preview.visible = !preview.visible;
            if (preview.visible)
                card.add_style_pseudo_class('checked');
            else
                card.remove_style_pseudo_class('checked');
        });
        return card;
    }

    _pill(icon, label, callback, danger = false) {
        const b = new St.Button({style_class: `mk-cal-queue-done button${danger ? ' mk-cal-queue-danger' : ''}`,
            can_focus: true, accessible_name: label});
        const box = new St.BoxLayout({style: 'spacing: 4px;'});
        box.add_child(new St.Icon({icon_name: icon, icon_size: 12}));
        const text = new St.Label({text: label, y_align: Clutter.ActorAlign.CENTER});
        text.clutter_text.ellipsize = 0;           // (the whole word: Complete, not Compl…)
        box.add_child(text);
        b.set_child(box);
        b.connect('clicked', callback);
        return b;
    }

    // change the store, then show the day again (the agenda pill follows the file by itself)
    async _act(change) {
        try {
            await change();
        } catch (e) {
            this._say(`Couldn't save: ${e.message}`);
        }
        this._fillQueue();
    }

    _say(text) {
        if (!this._card)
            return;
        this._saved.text = text;
        this._saved.visible = true;
    }

    // ----- hover to preview a day
    _hoverAt(event) {
        let date = null;
        if (event) {
            const [x, y] = event.get_coords();
            for (let a = global.stage.get_actor_at_pos(Clutter.PickMode.REACTIVE, x, y); a && a !== this._calendar;
                a = a.get_parent()) {
                if (a._date instanceof Date) {
                    date = a._date;
                    break;
                }
            }
        }
        const key = date ? date.toDateString() : null;
        if (key === this._peekKey)
            return Clutter.EVENT_PROPAGATE;
        this._peekKey = key;
        if (this._peekId)
            GLib.source_remove(this._peekId);
        // (a short wait: sweeping the pointer across the month doesn't flicker the list)
        this._peekId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, key ? 90 : 160, () => {
            this._peekId = 0;
            this._peek(date);
            return GLib.SOURCE_REMOVE;
        });
        return Clutter.EVENT_PROPAGATE;
    }

    _peek(date) {
        if (!this._card || !this._menu.isOpen)
            return;
        const chosen = this._day ?? GLib.DateTime.new_now_local();
        const day = date ? GLib.DateTime.new_local(date.getFullYear(), date.getMonth() + 1, date.getDate(), 12, 0, 0) : null;
        const same = !day || day.format('%F') === chosen.format('%F');
        const peeking = !same;
        if (peeking === Boolean(this._peeking) && (!peeking || this._peeking === day.format('%F')))
            return;
        this._peeking = peeking ? day.format('%F') : null;
        // the list cross-fades to the hovered day; adding stays with the chosen day (greyed meanwhile)
        this._queueScroll.remove_transition('opacity');
        this._queueScroll.ease({opacity: 0, duration: 90, mode: Clutter.AnimationMode.EASE_OUT_QUAD,
            onComplete: () => {
                if (!this._card)
                    return;
                this._setPeeking(peeking ? day : null);
                this._fillQueue(peeking ? day : null);
                this._queueScroll.ease({opacity: 255, duration: 140, mode: Clutter.AnimationMode.EASE_OUT_QUAD});
            }});
    }

    // (nothing comes or goes: the card keeps its layout while the pointer crosses the month)
    _setPeeking(day) {
        this._heading.text = day ? `${day.format('%A %-e %B')} · preview` : this._title ?? '';
        [this._entry, this._chips].forEach(a => (a.opacity = day ? 90 : 255));
        (day ? this._card.add_style_class_name : this._card.remove_style_class_name).call(this._card, 'mk-cal-peeking');
    }

    _chosen(datetime) {
        this._peeking = null;
        const today = GLib.DateTime.new_now_local();
        const midnight = d => GLib.DateTime.new_local(d.get_year(), d.get_month(), d.get_day_of_month(), 0, 0, 0);
        // (rounded: a day the clocks change on is 23 or 25 hours long)
        const day = Math.round(midnight(datetime).difference(midnight(today)) / GLib.TIME_SPAN_DAY);   // 0 today, 1 tomorrow
        this._day = datetime;
        this._title = {0: 'Today', 1: 'Tomorrow', [-1]: 'Yesterday'}[day] ?? datetime.format('%A %-e %B');
        this._setPeeking(null);
        this._fillQueue();
        // (a day that's over takes no new reminders; its tasks still show)
        this._entry.visible = this._chips.visible = day >= 0;
        this._saved.visible = false;
        this._chips.destroy_all_children();
        if (day < 0)
            return;
        const at = (h, base = datetime) => GLib.DateTime.new_local(base.get_year(), base.get_month(),
            base.get_day_of_month(), h, 0, 0).to_unix();
        const now = Date.now() / 1000, tomorrow = today.add_days(1);
        const chips = day === 0
            ? [['15m', now + 900], ['1h', now + 3600], ['Tonight 8 PM', at(20)], ['Tomorrow 9 AM', at(9, tomorrow)]]
                .filter(([, t]) => t > now)
            : [['9 AM', at(9)], ['Noon', at(12)], ['6 PM', at(18)]];
        this._default = day === 0 ? now + 3600 : at(9);
        // one row in the island; two of two under the month, which is narrower
        const each = this._deck ? 4 : 2;
        let row = null;
        for (const [i, [label, time]] of chips.entries()) {
            if (i % each === 0) {
                row = new St.BoxLayout({style_class: 'mk-cal-chip-row'});
                this._chips.add_child(row);
            }
            const text = new St.Label({text: label});
            text.clutter_text.ellipsize = 0;                 // (Pango NONE: the whole label, always)
            const chip = new St.Button({child: text, style_class: 'mk-cal-chip button', can_focus: true});
            chip.connect('clicked', () => this._save(time));
            row.add_child(chip);
        }
    }

    async _save(at) {
        let text = this._entry.get_text().trim();
        if (!text) {
            this._entry.grab_key_focus();
            return;
        }
        if (at === null) {
            // Enter: a time typed with it ("in 25m", "@ 11:30") wins over the default
            const [title, typed] = parseWhen(text, this._day ?? GLib.DateTime.new_now_local());
            if (typed && title) {
                text = title;
                at = typed;
            }
        }
        at = Math.round(at ?? this._default);
        try {
            await addTask(text, at);
        } catch (e) {
            this._say(`Couldn't save: ${e.message}`);
            return;                                  // (what you typed stays in the box)
        }
        this._say(`Saved: ${text} · ${GLib.DateTime.new_from_unix_local(at).format('%a %-e %b, %-l:%M %p')}`);
        this._entry?.set_text('');
        this._fillQueue();
    }

    _glass(open) {
        this._unglass?.();
        this._unglass = null;
        if (open) {
            this._unglass = addWallpaperGlass(this._menu.box, this._menu.actor, CAL_GLASS, 14, desktopCopy,
                {overOverview: true});
            this._chosen(GLib.DateTime.new_now_local());     // (GNOME opens it on today: the card's chips for today)
        } else {
            this._saved.visible = false;
        }
    }

    destroy() {
        if (this._peekId)
            GLib.source_remove(this._peekId);
        this._peekId = 0;
        if (this._settings)
            removeKey('calendar-quick-add');
        for (const {item, ids, s, sid} of this._hidden ?? []) {
            ids.forEach(id => item.disconnect(id));
            s.disconnect(sid);
            item._sync?.();
        }
        for (const [object, id] of this._ids)
            object.disconnect(id);
        this._unglass?.();
        this._app?.destroy();
        this._card.destroy();
        this._card = this._entry = null;
        this._menu.box.remove_style_class_name('mk-cal');
    }
}
