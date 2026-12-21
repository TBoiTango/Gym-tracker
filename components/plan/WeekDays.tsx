// The seven days of a plan week. Hold the ⠿ handle and slide a workout to
// another day; the move saves straight away and can be undone.
"use client";

import { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import {
  closestCenter, DndContext, DragOverlay, KeyboardSensor, PointerSensor, pointerWithin,
  useDraggable, useDroppable, useSensor, useSensors, type CollisionDetection,
} from "@dnd-kit/core";
import WorkoutRow from "@/components/plan/WorkoutRow";
import { formatDay, type ISODate } from "@/lib/plan/dates";
import type { PlannedWorkout } from "@/lib/plan/server";
import type { UnitSystem } from "@/lib/preferences";

type Move = (id: string, date: ISODate) => Promise<{ error?: string }>;
const collide: CollisionDetection = (a) => {
  const under = pointerWithin(a);
  return under.length ? under : closestCenter(a);
};
const dayName = (d: ISODate) => formatDay(d, { weekday: "long" });

export default function WeekDays({ days, workouts, today, units, move }: {
  days: ISODate[]; workouts: PlannedWorkout[]; today: ISODate; units: UnitSystem; move: Move;
}) {
  // Where workouts were dropped, shown at once while the save runs.
  const [moved, setMoved] = useState<Record<string, ISODate>>({});
  const [dragging, setDragging] = useState<string | null>(null);
  const [note, setNote] = useState<{ text: string; undo?: { id: string; to: ISODate } } | null>(null);
  const [saving, startSaving] = useTransition();
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }), useSensor(KeyboardSensor));

  useEffect(() => {
    if (!note) return;
    const t = setTimeout(() => setNote(null), 8000);
    return () => clearTimeout(t);
  }, [note]);

  const dateOf = (w: PlannedWorkout) => moved[w.id] ?? w.scheduled_date;
  const firstId = workouts[0]?.id;
  const firstMovable = workouts.find((w) => w.status === "planned")?.id;
  const active = workouts.find((w) => w.id === dragging);

  function place(id: string, to: ISODate, isUndo = false) {
    const w = workouts.find((x) => x.id === id);
    if (!w || dateOf(w) === to) return;
    const from = dateOf(w);
    setMoved((m) => ({ ...m, [id]: to }));
    setNote(isUndo ? { text: `${w.title} is back on ${dayName(to)}.` } : { text: `${w.title} moved to ${dayName(to)}.`, undo: { id, to: from } });
    startSaving(async () => {
      const res = await move(id, to).catch(() => ({ error: "Couldn't save the move. Check your connection and try again." }));
      if (res.error) {
        setMoved((m) => ({ ...m, [id]: from }));
        setNote({ text: res.error });
      }
    });
  }

  return (
    <DndContext
      id="plan-week"
      sensors={sensors}
      collisionDetection={collide}
      onDragStart={(e) => { setDragging(String(e.active.id)); setNote(null); }}
      onDragCancel={() => setDragging(null)}
      onDragEnd={(e) => { setDragging(null); if (e.over && !saving) place(String(e.active.id), String(e.over.id)); }}
    >
      {firstMovable && <p className="text-xs text-gray-500">Slide a workout by its ⠿ handle to move it to another day.</p>}
      <ol className="space-y-3">
        {days.map((day, di) => {
          const list = workouts.filter((w) => dateOf(w) === day).sort((a, b) => a.sort - b.sort);
          return (
            <Day key={day} day={day} isToday={day === today} first={di === 0}>
              {list.length ? (
                <div className="space-y-2" data-tour={list.some((w) => w.id === firstId) ? "workout" : undefined}>
                  {list.map((w) => <Item key={w.id} w={w} units={units} disabled={saving} tour={w.id === firstMovable} />)}
                </div>
              ) : (
                <p className="rounded-xl border border-dashed border-gray-800 px-3 py-2.5 text-xs text-gray-500">Rest day</p>
              )}
            </Day>
          );
        })}
      </ol>
      <DragOverlay>
        {active && <div className="flex items-center rounded-xl shadow-2xl"><Grip /><div className="min-w-0 flex-1"><WorkoutRow w={active} units={units} /></div></div>}
      </DragOverlay>
      <div aria-live="polite">
        {note && (
          <div className="fixed inset-x-4 z-40 mx-auto flex max-w-md items-center justify-between gap-3 rounded-xl border border-gray-700 bg-gray-800 px-4 py-1 text-sm shadow-xl"
            style={{ bottom: "calc(5.5rem + env(safe-area-inset-bottom))" }}>
            <span className="min-w-0 py-2">{note.text}</span>
            {note.undo
              ? <button type="button" disabled={saving} onClick={() => place(note.undo!.id, note.undo!.to, true)} className="shrink-0 px-2 font-semibold text-accent-300 disabled:opacity-50">Undo</button>
              : <button type="button" onClick={() => setNote(null)} aria-label="Dismiss" className="shrink-0 px-2 text-gray-400">✕</button>}
          </div>
        )}
      </div>
    </DndContext>
  );
}

const Grip = () => <span aria-hidden className="grid h-11 w-8 shrink-0 place-items-center text-gray-500">⠿</span>;

function Day({ day, isToday, first, children }: { day: ISODate; isToday: boolean; first: boolean; children: React.ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id: day });
  return (
    <li ref={setNodeRef} id={day} className={`rounded-xl ${isOver ? "bg-accent-500/10 outline outline-2 outline-accent-500" : ""}`}>
      <div className="flex items-center justify-between" data-tour={first ? "add" : undefined}>
        <p className={`text-xs font-semibold uppercase tracking-wider ${isToday ? "text-white" : "text-gray-500"}`}>
          {formatDay(day, { weekday: "long", month: "short", day: "numeric" })}
          {isToday && <span className="ml-2 rounded-full bg-accent-500 px-2 py-0.5 text-[10px] text-on-color">Today</span>}
        </p>
        <Link href={`/plan/new?date=${day}`} className="flex items-center pl-4 text-xs text-gray-500 hover:text-gray-300" aria-label={`Add workout on ${day}`}>+ Add</Link>
      </div>
      {children}
    </li>
  );
}

function Item({ w, units, disabled, tour }: { w: PlannedWorkout; units: UnitSystem; disabled: boolean; tour: boolean }) {
  const { setNodeRef, setActivatorNodeRef, attributes, listeners, isDragging } = useDraggable({ id: w.id, disabled });
  // Finished and skipped workouts stay where they are.
  if (w.status !== "planned") return <WorkoutRow w={w} units={units} />;
  return (
    <div ref={setNodeRef} className={`flex items-center ${isDragging ? "opacity-30" : ""}`}>
      <button ref={setActivatorNodeRef} type="button" {...attributes} {...listeners} aria-label={`Move ${w.title}`} data-tour={tour ? "drag" : undefined}
        className="shrink-0 cursor-grab touch-none select-none active:cursor-grabbing" style={{ WebkitTouchCallout: "none" }}>
        <Grip />
      </button>
      <div className="min-w-0 flex-1"><WorkoutRow w={w} units={units} /></div>
    </div>
  );
}
