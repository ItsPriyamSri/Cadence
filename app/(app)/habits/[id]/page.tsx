'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { motion } from 'framer-motion';
import { ChevronLeft, Pencil, Trash2, Flame, Trophy } from 'lucide-react';
import { useHabits } from '@/lib/hooks/useHabits';
import { useAppStore } from '@/lib/store/app';
import { fadeIn } from '@/lib/utils/animations';
import { CadenceLoader } from '@/components/ui/CadenceLoader';
import { ContributionGraph, rollingDays, GRAPH_DAYS } from '@/components/habits/ContributionGraph';
import { IntensityChooser } from '@/components/habits/IntensityChooser';
import { HabitMonthCalendar } from '@/components/habits/HabitMonthCalendar';
import { HabitForm } from '@/components/habits/HabitForm';
import { Modal } from '@/components/ui/Modal';
import { backfillDateKeys, currentStreak, bestStreak } from '@/lib/habits/logic';
import { formatDateKey } from '@/lib/utils/dates';

export default function HabitDetailPage() {
    const params = useParams();
    const id = params?.id as string;
    const { habits, loading } = useHabits();
    const { isHabitFormOpen, openHabitForm, closeHabitForm, openDeleteConfirm } = useAppStore();

    const habit = habits.find((h) => h.id === id);
    const todayKey = formatDateKey(new Date());
    const [backfillDate, setBackfillDate] = useState<string | null>(null);
    const selectableDays = useMemo(() => {
        if (!habit?.repeat || !habit.habitStartedOn) return new Set<string>();
        return new Set(backfillDateKeys(habit.repeat, habit.habitStartedOn, todayKey));
    }, [habit, todayKey]);

    const { curStreak, maxStreak, historyDays } = useMemo(() => {
        if (!habit || !habit.repeat) {
            return { curStreak: 0, maxStreak: 0, historyDays: [] };
        }

        const startedOn = habit.habitStartedOn || todayKey;
        return {
            curStreak: currentStreak(habit.repeat, startedOn, habit.checkIns, todayKey),
            maxStreak: bestStreak(habit.repeat, startedOn, habit.checkIns, todayKey),
            historyDays: rollingDays(todayKey, GRAPH_DAYS),
        };
    }, [habit, todayKey]);

    if (loading) {
        return (
            <div className="flex items-center justify-center py-20">
                <CadenceLoader label="Loading habit" />
            </div>
        );
    }

    if (!habit) {
        return (
            <div className="max-w-[820px] mx-auto px-4 pt-10 text-center">
                <p className="text-base text-text-secondary mb-4">Habit not found</p>
                <Link
                    href="/habits"
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-accent text-on-accent text-sm font-semibold"
                >
                    <ChevronLeft className="w-4 h-4" /> Back to Habits
                </Link>
            </div>
        );
    }

    const habitColor = habit.color || '#3b82f6';

    return (
        <motion.div
            variants={fadeIn}
            initial="hidden"
            animate="visible"
            className="max-w-[820px] mx-auto px-4 pt-3 md:px-8 md:pt-0 pb-[calc(env(safe-area-inset-bottom,0px)+120px)] md:pb-10 space-y-6"
        >
            {/* Top Navigation */}
            <div className="flex items-center justify-between">
                <Link
                    href="/habits"
                    className="inline-flex items-center gap-1 py-1.5 pr-3 text-accent text-sm font-semibold hover:underline"
                >
                    <ChevronLeft className="w-4 h-4" /> Back to Habits
                </Link>

                <div className="flex items-center gap-2">
                    <button
                        type="button"
                        onClick={() => openDeleteConfirm(habit.id)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-border bg-bg-secondary text-danger text-sm font-semibold hover:bg-danger-bg transition-colors"
                    >
                        <Trash2 className="w-3.5 h-3.5" /> Delete
                    </button>
                    <button
                        type="button"
                        onClick={() => openHabitForm(habit.id)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-border bg-bg-secondary text-text-primary text-sm font-semibold hover:bg-bg-tertiary transition-colors"
                    >
                        <Pencil className="w-3.5 h-3.5" /> Edit
                    </button>
                </div>
            </div>

            {/* Title & Color Badge */}
            <div className="flex items-center gap-3">
                <span
                    className="w-4 h-4 rounded-full shrink-0 shadow-sm"
                    style={{ backgroundColor: habitColor }}
                />
                <h1 className="text-2xl md:text-3xl font-bold tracking-tight text-text-primary">
                    {habit.title}
                </h1>
            </div>

            {/* Streak metrics */}
            <div className="grid grid-cols-2 gap-3">
                <div className="p-4 rounded-lg bg-bg-primary border border-border shadow-elev-1 flex flex-col gap-1">
                    <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-text-tertiary">
                        <Flame className="w-4 h-4 text-started" /> Current Streak
                    </div>
                    <div className="text-3xl font-bold tracking-tight text-text-primary">
                        {curStreak} <span className="text-sm font-normal text-text-secondary">days</span>
                    </div>
                </div>

                <div className="p-4 rounded-lg bg-bg-primary border border-border shadow-elev-1 flex flex-col gap-1">
                    <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-text-tertiary">
                        <Trophy className="w-4 h-4 text-priority" /> Best Streak
                    </div>
                    <div className="text-3xl font-bold tracking-tight text-text-primary">
                        {maxStreak} <span className="text-sm font-normal text-text-secondary">days</span>
                    </div>
                </div>
            </div>

            {/* History Contribution Graph */}
            <div className="p-5 rounded-lg bg-bg-primary border border-border shadow-elev-1 space-y-3">
                <div className="text-sm font-bold text-text-primary">Activity History</div>
                <ContributionGraph
                    color={habitColor}
                    checkIns={habit.checkIns}
                    days={historyDays}
                    selectableDays={selectableDays}
                    onSelectDay={setBackfillDate}
                />
            </div>

            {/* Month Calendar */}
            <HabitMonthCalendar habit={habit} />

            <IntensityChooser
                isOpen={backfillDate !== null}
                onClose={() => setBackfillDate(null)}
                habit={habit}
                dateKey={backfillDate ?? todayKey}
                paintOnly
            />

            {/* Edit Modal */}
            <Modal
                isOpen={isHabitFormOpen}
                onClose={closeHabitForm}
                title="Edit Habit"
            >
                <HabitForm initialHabit={habit} onClose={closeHabitForm} />
            </Modal>
        </motion.div>
    );
}
