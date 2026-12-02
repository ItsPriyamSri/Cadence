import assert from 'node:assert/strict';
import {
    isDueOn,
    nextDueDate,
    firstOpenDue,
    dueDaysInWeek,
    currentStreak,
    bestStreak,
    displayedElapsedMs,
    accumulateElapsed,
    rollHabit,
    todayRecapItems,
    weekStartKey,
    repeatRulesEqual,
    clearCheckIn,
    undoTodayCheckIn,
    isStaleDoneTask,
    parseDateKey,
    canBackfillDay,
} from './logic';
import { formatDateKey, subDays } from '@/lib/utils/dates';

assert.equal(repeatRulesEqual({ kind: 'daily' }, { kind: 'daily' }), true);
assert.equal(repeatRulesEqual({ kind: 'everyN', n: 2 }, { kind: 'everyN', n: 3 }), false);
assert.equal(repeatRulesEqual({ kind: 'weekdays', days: [1, 3] }, { kind: 'weekdays', days: [3, 1] }), true);

const daily = { kind: 'daily' as const };
const every2 = { kind: 'everyN' as const, n: 2 };
const mwf = { kind: 'weekdays' as const, days: [1, 3, 5] };

assert.equal(isDueOn(daily, '2026-09-19', '2026-09-01'), true);
assert.equal(isDueOn(every2, '2026-09-19', '2026-09-17'), true); // 2 days later
assert.equal(isDueOn(every2, '2026-09-18', '2026-09-17'), false);
assert.equal(isDueOn(mwf, '2026-09-21', '2026-09-01'), true); // Monday
assert.equal(isDueOn(mwf, '2026-09-22', '2026-09-01'), false); // Tuesday
assert.equal(nextDueDate(daily, '2026-09-19', '2026-09-01'), '2026-09-20');
assert.equal(firstOpenDue(daily, '2026-09-19', '2026-09-19'), '2026-09-19');
assert.equal(firstOpenDue(daily, '2026-09-19', '2026-09-20'), '2026-09-20');
assert.equal(firstOpenDue(mwf, '2026-09-20', '2026-09-20'), '2026-09-21'); // Sun start → Mon
assert.equal(firstOpenDue(every2, '2026-09-19', '2026-09-21'), '2026-09-21');
assert.equal(nextDueDate(mwf, '2026-09-21', '2026-09-01'), '2026-09-23'); // Mon → Wed
assert.equal(weekStartKey('2026-09-19'), '2026-09-14'); // Sat → Mon 14th
assert.deepEqual(dueDaysInWeek(mwf, '2026-09-14', '2026-09-01'), ['2026-09-14', '2026-09-16', '2026-09-18']);

assert.equal(currentStreak(daily, '2026-09-01', { '2026-09-18': 2, '2026-09-19': 2 }, '2026-09-19'), 2);
assert.equal(currentStreak(daily, '2026-09-01', { '2026-09-18': 2, '2026-09-19': 1 }, '2026-09-19'), 1);
assert.equal(currentStreak(daily, '2026-09-01', { '2026-09-17': 2, '2026-09-19': 2 }, '2026-09-19'), 1); // 18 missing breaks
assert.equal(bestStreak(daily, '2026-09-17', { '2026-09-17': 2, '2026-09-18': 1, '2026-09-19': 2 }, '2026-09-19'), 2);

assert.equal(displayedElapsedMs({ status: 'started', elapsedMs: 60_000, startedAt: 1_000 }, 4_000), 63_000);
assert.equal(displayedElapsedMs({ status: 'paused', elapsedMs: 60_000, startedAt: null }, 99_000), 60_000);
assert.equal(accumulateElapsed(10_000, 1_000, 4_000), 13_000);

const rolled = rollHabit({
    task: {
        id: 't1', userId: 'u', title: 'Run', status: 'started',
        createdAt: null as any, startedAt: { toMillis: () => 1000 }, pausedAt: null, completedAt: null,
        goalId: null, calendarSlot: null, order: 1, priority: false,
        repeat: daily, habitStartedOn: '2026-09-01', color: '#ef4444',
        sameTimeWeekly: false, lockedTime: null, checkIns: {}, checkInElapsed: {},
        elapsedMs: 5_000, dueDate: '2026-09-19',
    } as any,
    todayKey: '2026-09-19',
    level: 2,
    nowMs: 4000,
});
assert.equal(rolled.status, 'default');
assert.equal(rolled.elapsedMs, 0);
assert.equal(rolled.checkIns['2026-09-19'], 2);
assert.equal(rolled.checkInElapsed['2026-09-19'], 8_000); // 5000 + (4000-1000)
assert.equal(rolled.dueDate, '2026-09-20');

const recap = todayRecapItems([
    { ...({} as any), id: 'h1', title: 'Run', repeat: daily, checkIns: { '2026-09-19': 2 }, checkInElapsed: { '2026-09-19': 8_000 }, status: 'default', elapsedMs: 0, startedAt: null, dueDate: '2026-09-20' },
    { ...({} as any), id: 'o1', title: 'Email', repeat: null, status: 'started', elapsedMs: 1_000, startedAt: 1000, checkIns: {}, checkInElapsed: {}, completedAt: null },
], '2026-09-19', 4000);
assert.equal(recap.some((r) => r.taskId === 'h1' && r.kind === 'habit' && r.elapsedMs === 8_000), true);
assert.equal(recap.some((r) => r.taskId === 'o1' && r.inProgress), true);

assert.deepEqual(clearCheckIn({ '2026-09-18': 2, '2026-09-19': 1 }, '2026-09-19'), { '2026-09-18': 2 });
assert.deepEqual(clearCheckIn({ '2026-09-18': 2 }, '2026-09-19'), { '2026-09-18': 2 });

const rolledTask = {
    repeat: daily,
    habitStartedOn: '2026-09-01',
    checkIns: { '2026-09-19': 2 as const },
    checkInElapsed: { '2026-09-19': 8_000 },
    dueDate: '2026-09-20',
};
const undone = undoTodayCheckIn(rolledTask, '2026-09-19');
assert.equal(undone?.unroll, true);
assert.equal(undone?.dueDate, '2026-09-19');
assert.equal(undone?.checkIns['2026-09-19'], undefined);
assert.equal(undone?.checkInElapsed['2026-09-19'], undefined);

assert.equal(undoTodayCheckIn({ ...rolledTask, checkIns: {} }, '2026-09-19'), null);

const alreadyRolledMidweek = undoTodayCheckIn({
    repeat: mwf,
    habitStartedOn: '2026-09-01',
    checkIns: { '2026-09-21': 2 as const, '2026-09-22': 1 as const }, // Mon full, Tue intensity-only
    checkInElapsed: { '2026-09-21': 1 },
    dueDate: '2026-09-23', // next after Monday
}, '2026-09-22');
assert.equal(alreadyRolledMidweek?.unroll, false);
assert.equal(alreadyRolledMidweek?.dueDate, '2026-09-23');
assert.equal(alreadyRolledMidweek?.checkIns['2026-09-22'], undefined);
assert.equal(alreadyRolledMidweek?.checkIns['2026-09-21'], 2);

const today = '2026-09-29';
const keptDay = formatDateKey(subDays(parseDateKey(today), 90));
const droppedDay = formatDateKey(subDays(parseDateKey(today), 91));
const doneOn = (key: string | null) => ({
    status: 'done' as const,
    repeat: null,
    completedAt: key ? { toDate: () => parseDateKey(key) } : null,
});
assert.equal(isStaleDoneTask(doneOn(droppedDay), today), true);
assert.equal(isStaleDoneTask(doneOn(keptDay), today), false);
assert.equal(isStaleDoneTask(doneOn(today), today), false);
assert.equal(isStaleDoneTask({ ...doneOn(droppedDay), repeat: daily }, today), false);
assert.equal(isStaleDoneTask({ status: 'default', repeat: null, completedAt: null }, today), false);
assert.equal(isStaleDoneTask(doneOn(null), today), false);

assert.equal(canBackfillDay(daily, '2026-09-01', '2026-09-18', '2026-09-19'), true);
assert.equal(canBackfillDay(daily, '2026-09-01', '2026-09-17', '2026-09-19'), true);
assert.equal(canBackfillDay(daily, '2026-09-01', '2026-09-16', '2026-09-19'), false);
assert.equal(canBackfillDay(daily, '2026-09-01', '2026-09-19', '2026-09-19'), false);
assert.equal(canBackfillDay(mwf, '2026-09-01', '2026-09-20', '2026-09-21'), false); // Sunday
assert.equal(canBackfillDay(daily, '2026-09-18', '2026-09-17', '2026-09-19'), false); // before start

console.log('logic.selfcheck OK');
