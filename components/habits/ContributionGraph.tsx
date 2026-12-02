'use client';

import React from 'react';
import { parseDateKey } from '@/lib/habits/logic';
import { formatDateKey, subDays } from '@/lib/utils/dates';
import { cn } from '@/lib/utils/cn';

export interface ContributionGraphProps {
    color: string;
    checkIns: Record<string, 1 | 2>;
    days: string[];
    columns?: number;
    className?: string;
    selectableDays?: ReadonlySet<string>;
    onSelectDay?: (dateKey: string) => void;
}

export const GRAPH_COLS = 30;
export const GRAPH_ROWS = 3;
export const GRAPH_DAYS = GRAPH_COLS * GRAPH_ROWS;

export const LIST_COLS = 10;
export const LIST_ROWS = 3;
export const LIST_DAYS = LIST_COLS * LIST_ROWS;

export function rollingDays(todayKey: string, count = GRAPH_DAYS): string[] {
    const today = parseDateKey(todayKey);
    const days: string[] = [];
    for (let i = count - 1; i >= 0; i--) {
        days.push(formatDateKey(subDays(today, i)));
    }
    return days;
}

export function ContributionGraph({
    color,
    checkIns,
    days,
    className,
    columns = GRAPH_COLS,
    selectableDays,
    onSelectDay,
}: ContributionGraphProps) {
    return (
        <div
            aria-hidden={onSelectDay ? undefined : true}
            className={cn('grid w-full gap-1', className)}
            style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}
        >
            {days.map((dateKey) => {
                const level = checkIns[dateKey];
                const hasLevel = level === 1 || level === 2;
                const selectable = Boolean(onSelectDay && selectableDays?.has(dateKey));
                const label = `${dateKey}${level === 2 ? ' (Full)' : level === 1 ? ' (Partial)' : ' (Empty)'}`;
                const cellClass = cn(
                    'aspect-square rounded-[3px] transition-colors',
                    !hasLevel && 'bg-bg-tertiary',
                    selectable && 'ring-1 ring-inset ring-accent cursor-pointer'
                );
                const style = hasLevel
                    ? { backgroundColor: color, opacity: level === 2 ? 1 : 0.42 }
                    : undefined;

                if (!selectable) {
                    return <div key={dateKey} title={label} className={cellClass} style={style} />;
                }

                return (
                    <button
                        key={dateKey}
                        type="button"
                        title={label}
                        aria-label={`Mark ${label}`}
                        onClick={(event) => {
                            event.stopPropagation();
                            onSelectDay?.(dateKey);
                        }}
                        className={cellClass}
                        style={style}
                    />
                );
            })}
        </div>
    );
}
