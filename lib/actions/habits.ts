'use client';

import { db, doc, updateDoc, deleteField, Task, RepeatRule, CheckInLevel } from '@/lib/firebase/firestore';
import { useTasksStore, useCalendarStore } from '@/lib/store/optimistic';
import { formatDateKey } from '@/lib/utils/dates';
import { canBackfillDay, clearCheckIn, firstOpenDue, setCheckIn, rollHabit, repeatRulesEqual, undoTodayCheckIn as computeUndoToday } from '@/lib/habits/logic';
import { nextHabitColor } from '@/lib/habits/palette';
import { syncWeeklySeries, tearDownWeeklySeries } from '@/lib/actions/habitSeries';

export async function setTaskRepeat(
    taskId: string,
    repeat: RepeatRule | null,
    extras?: { sameTimeWeekly?: boolean; color?: string | null; startedOn?: string },
): Promise<void> {
    const task = useTasksStore.getState().tasks.find((t) => t.id === taskId);
    if (!task) return;

    const today = formatDateKey(new Date());

    if (repeat === null) {
        const updates: Partial<Task> = {
            repeat: null,
            habitStartedOn: null,
            sameTimeWeekly: false,
            lockedTime: null,
            dueDate: null,
        };
        const keepDateKey = task.calendarSlot?.date === today ? today : null;

        useTasksStore.getState().updateTask(taskId, updates);
        try {
            await updateDoc(doc(db, 'tasks', taskId), updates as Record<string, unknown>);
        } catch (error) {
            console.error('Failed to disable habit repeat:', error);
        }
        await tearDownWeeklySeries(taskId, keepDateKey);
        return;
    }

    let habitStartedOn = extras?.startedOn ?? task.habitStartedOn ?? today;
    if (habitStartedOn < today && habitStartedOn !== task.habitStartedOn) habitStartedOn = today;
    const otherHexes = useTasksStore
        .getState()
        .tasks.filter((t) => t.id !== taskId && t.repeat !== null && t.color)
        .map((t) => t.color as string);
    const color = extras?.color ?? task.color ?? nextHabitColor(otherHexes);
    const startChanged = habitStartedOn !== (task.habitStartedOn ?? today);
    const ruleUnchanged = Boolean(
        task.repeat && task.dueDate && repeatRulesEqual(task.repeat, repeat) && !startChanged,
    );
    const dueDate = ruleUnchanged ? task.dueDate : firstOpenDue(repeat, today, habitStartedOn);

    const updates: Partial<Task> = { repeat, habitStartedOn, color, dueDate };
    if (extras?.sameTimeWeekly === true) {
        updates.sameTimeWeekly = true;
    }

    useTasksStore.getState().updateTask(taskId, updates);
    try {
        await updateDoc(doc(db, 'tasks', taskId), updates as Record<string, unknown>);
    } catch (error) {
        console.error('Failed to enable habit repeat:', error);
    }
}

export async function completeHabit(taskId: string, level: CheckInLevel): Promise<void> {
    const task = useTasksStore.getState().tasks.find((t) => t.id === taskId);
    if (!task) return;

    const today = formatDateKey(new Date());
    if (task.habitStartedOn && today < task.habitStartedOn) return;
    const roll = rollHabit({ task, todayKey: today, level, nowMs: Date.now() });

    const optimisticUpdates: Partial<Task> = {
        status: roll.status,
        startedAt: roll.startedAt,
        pausedAt: roll.pausedAt,
        completedAt: roll.completedAt,
        elapsedMs: roll.elapsedMs,
        checkIns: roll.checkIns,
        checkInElapsed: roll.checkInElapsed,
        dueDate: roll.dueDate,
    };
    if (!task.sameTimeWeekly) {
        optimisticUpdates.calendarSlot = null;
    }
    useTasksStore.getState().updateTask(taskId, optimisticUpdates);

    const todayEvent = useCalendarStore.getState().events.find((e) => e.taskId === taskId && e.date === today);
    if (todayEvent) {
        useCalendarStore.getState().updateEvent(todayEvent.id, { status: 'completed' });
    }

    if (typeof navigator !== 'undefined' && navigator.vibrate) {
        navigator.vibrate([30, 50, 30, 50, 100]);
    }

    try {
        const firestoreUpdates: Record<string, unknown> = {
            status: roll.status,
            startedAt: roll.startedAt,
            pausedAt: roll.pausedAt,
            completedAt: roll.completedAt,
            elapsedMs: roll.elapsedMs,
            [`checkIns.${today}`]: roll.checkIns[today],
            [`checkInElapsed.${today}`]: roll.checkInElapsed[today],
            dueDate: roll.dueDate,
        };
        if (!task.sameTimeWeekly) {
            firestoreUpdates.calendarSlot = null;
        }
        await updateDoc(doc(db, 'tasks', taskId), firestoreUpdates);

        if (todayEvent) {
            await updateDoc(doc(db, 'calendar_events', todayEvent.id), { status: 'completed' });
        }

        if (task.sameTimeWeekly) {
            await syncWeeklySeries(taskId);
        }
    } catch (error) {
        console.error('Failed to complete habit:', error);
    }
}

export async function undoTodayCheckIn(taskId: string): Promise<void> {
    const task = useTasksStore.getState().tasks.find((t) => t.id === taskId);
    if (!task) return;

    const today = formatDateKey(new Date());
    const result = computeUndoToday(task, today);
    if (!result) return;

    const todayEvent = useCalendarStore.getState().events.find((e) => e.taskId === taskId && e.date === today);
    const restoreSlot =
        !task.calendarSlot && todayEvent
            ? {
                  date: todayEvent.date,
                  startTime: todayEvent.startTime,
                  endTime: todayEvent.endTime,
                  eventId: todayEvent.id,
              }
            : null;

    const optimistic: Partial<Task> = {
        checkIns: result.checkIns,
        checkInElapsed: result.checkInElapsed,
    };
    if (result.unroll) optimistic.dueDate = today;
    if (restoreSlot) optimistic.calendarSlot = restoreSlot;

    useTasksStore.getState().updateTask(taskId, optimistic);
    if (todayEvent) {
        useCalendarStore.getState().updateEvent(todayEvent.id, { status: 'scheduled' });
    }

    try {
        const firestoreUpdates: Record<string, unknown> = {
            [`checkIns.${today}`]: deleteField(),
            [`checkInElapsed.${today}`]: deleteField(),
        };
        if (result.unroll) firestoreUpdates.dueDate = today;
        if (restoreSlot) firestoreUpdates.calendarSlot = restoreSlot;
        await updateDoc(doc(db, 'tasks', taskId), firestoreUpdates);

        if (todayEvent) {
            await updateDoc(doc(db, 'calendar_events', todayEvent.id), { status: 'scheduled' });
        }
    } catch (error) {
        console.error('Failed to undo today’s check-in:', error);
    }
}

export async function backfillCheckIn(taskId: string, dateKey: string, level: CheckInLevel): Promise<void> {
    const task = useTasksStore.getState().tasks.find((t) => t.id === taskId);
    if (!task?.repeat || !task.habitStartedOn) return;

    const today = formatDateKey(new Date());
    if (!canBackfillDay(task.repeat, task.habitStartedOn, dateKey, today)) return;

    const checkIns = setCheckIn(task.checkIns, dateKey, level);
    useTasksStore.getState().updateTask(taskId, { checkIns });

    try {
        await updateDoc(doc(db, 'tasks', taskId), { [`checkIns.${dateKey}`]: level });
    } catch (error) {
        console.error('Failed to backfill habit day:', error);
    }
}

export async function clearBackfill(taskId: string, dateKey: string): Promise<void> {
    const task = useTasksStore.getState().tasks.find((t) => t.id === taskId);
    if (!task?.repeat || !task.habitStartedOn) return;
    if (task.checkIns[dateKey] === undefined) return;

    const today = formatDateKey(new Date());
    if (!canBackfillDay(task.repeat, task.habitStartedOn, dateKey, today)) return;

    useTasksStore.getState().updateTask(taskId, {
        checkIns: clearCheckIn(task.checkIns, dateKey),
        checkInElapsed: clearCheckIn(task.checkInElapsed, dateKey),
    });

    try {
        await updateDoc(doc(db, 'tasks', taskId), {
            [`checkIns.${dateKey}`]: deleteField(),
            [`checkInElapsed.${dateKey}`]: deleteField(),
        });
    } catch (error) {
        console.error('Failed to clear backfill:', error);
    }
}

export async function setCheckInLevel(taskId: string, dateKey: string, level: CheckInLevel): Promise<void> {
    const task = useTasksStore.getState().tasks.find((t) => t.id === taskId);
    if (!task) return;

    const checkIns = setCheckIn(task.checkIns, dateKey, level);
    useTasksStore.getState().updateTask(taskId, { checkIns });

    try {
        await updateDoc(doc(db, 'tasks', taskId), { [`checkIns.${dateKey}`]: level });
    } catch (error) {
        console.error('Failed to set check-in level:', error);
    }
}

export async function setHabitColor(taskId: string, color: string): Promise<void> {
    useTasksStore.getState().updateTask(taskId, { color });
    const events = useCalendarStore.getState().events.filter((e) => e.taskId === taskId);
    events.forEach((e) => useCalendarStore.getState().updateEvent(e.id, { color }));

    try {
        await updateDoc(doc(db, 'tasks', taskId), { color });
        await Promise.all(events.map((e) => updateDoc(doc(db, 'calendar_events', e.id), { color })));
    } catch (error) {
        console.error('Failed to set habit color:', error);
    }
}

export async function setSameTimeWeekly(taskId: string, enabled: boolean): Promise<void> {
    const task = useTasksStore.getState().tasks.find((t) => t.id === taskId);
    if (!task) return;

    const today = formatDateKey(new Date());

    if (enabled) {
        const lockedTime =
            task.lockedTime ??
            (task.calendarSlot
                ? { startTime: task.calendarSlot.startTime, endTime: task.calendarSlot.endTime }
                : null);

        useTasksStore.getState().updateTask(taskId, { sameTimeWeekly: true, lockedTime });
        try {
            await updateDoc(doc(db, 'tasks', taskId), { sameTimeWeekly: true, lockedTime });
        } catch (error) {
            console.error('Failed to enable same-time weekly:', error);
        }

        await syncWeeklySeries(taskId); // no-ops without lockedTime — never throws
        return;
    }

    const hasTodayEvent = useCalendarStore.getState().events.some((e) => e.taskId === taskId && e.date === today);
    useTasksStore.getState().updateTask(taskId, { sameTimeWeekly: false, lockedTime: null });

    try {
        await updateDoc(doc(db, 'tasks', taskId), { sameTimeWeekly: false, lockedTime: null });
    } catch (error) {
        console.error('Failed to disable same-time weekly:', error);
    }

    await tearDownWeeklySeries(taskId, hasTodayEvent ? today : null);
}
