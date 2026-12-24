// MK Shell Engine: the Companion's tasks (~/.local/share/mk-workstation/companion.json), as the calendar
// reads and changes them. The Companion, mk-reminders and the top bar's task badge use the same file.
// A change reads the file again first and goes in a queue, so two quick clicks never undo each other.
import GLib from 'gi://GLib';
import { readJson, readText, writeText } from './files.js';

export const STORE = GLib.build_filenamev([GLib.get_user_data_dir(), 'mk-workstation', 'companion.json']);

const midnight = d => GLib.DateTime.new_local(d.get_year(), d.get_month(), d.get_day_of_month(), 0, 0, 0).to_unix();

let queue = Promise.resolve();

// CHANGE(data) on what's in the file now; false leaves the file alone
function change(fn) {
    const step = queue.then(async () => {
        const text = await readText(STORE);
        // (a file that's there but can't be understood is yours to look at: never written over)
        const data = text?.trim() ? JSON.parse(text) : {};
        data.notes ??= [];
        data.tasks ??= [];
        if (fn(data) !== false)
            await writeText(STORE, JSON.stringify(data, null, 2));
    });
    queue = step.catch(() => {});
    return step;
}

const changeTask = (id, fn) => change(data => {
    const task = data.tasks.find(t => t.id === id);
    return task ? fn(task, data) : false;
});

// the tasks of DAY (a GLib.DateTime): open ones with a time that day, then the ones ticked off it
export async function tasksOn(day) {
    await queue;
    const start = midnight(day), end = midnight(day.add_days(1)), at = t => t.remind_at ?? t.was_at ?? 0;
    const tasks = (await readJson(STORE, {})).tasks;
    return (Array.isArray(tasks) ? tasks : []).filter(t => (!t.done && t.remind_at >= start && t.remind_at < end) ||
        (t.done && t.agenda_day === start)).sort((a, b) => Boolean(a.done) - Boolean(b.done) || at(a) - at(b));
}

// (the same shape the Companion writes)
export const addTask = (text, at) => change(data => {
    data.tasks.unshift({id: GLib.uuid_string_random().replace(/-/g, ''), text, done: false, pinned: false,
        created: Date.now() / 1000, remind_at: Math.round(at), repeat: 'none'});
});

// Done (a one-off's reminder cleared, as the Companion does). It stays ticked in its day's list
// (agenda_day), and unticking puts its time back (was_at).
export const completeTask = id => changeTask(id, task => {
    task.done = true;
    if (task.remind_at) {
        task.agenda_day = midnight(GLib.DateTime.new_from_unix_local(task.remind_at));
        task.was_at = task.remind_at;
    }
    if ((task.repeat ?? 'none') === 'none')
        task.remind_at = null;
});

export const reopenTask = id => changeTask(id, task => {
    task.done = false;
    if (!task.remind_at && task.was_at)
        task.remind_at = task.was_at;
});

export const moveTask = (id, at) => changeTask(id, task => {
    task.remind_at = Math.round(at);
});

export const deleteTask = id => changeTask(id, (_t, data) => {
    data.tasks = data.tasks.filter(t => t.id !== id);
});
