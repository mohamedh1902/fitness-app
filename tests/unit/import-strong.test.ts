// Sample files are constructed from the documented Strong CSV layout (not real user exports).
import { describe, expect, it } from 'vitest'
import { parseStrong, parseStrongDate, parseDuration, matchExercise } from '../../src/core/importers/strong'
import { parseCsv, num } from '../../src/core/csv'
import { EXERCISES } from '../../src/data/exercises'

const COMMA = `Date,Workout Name,Duration,Exercise Name,Set Order,Weight,Reps,Distance,Seconds,Notes,Workout Notes,RPE
2024-03-04 18:02:11,"Push Day",1h 5m,"Bench Press (Barbell)",W,40,10,0,0,"","",
2024-03-04 18:02:11,"Push Day",1h 5m,"Bench Press (Barbell)",1,80,8,0,0,"felt good","",8
2024-03-04 18:02:11,"Push Day",1h 5m,"Bench Press (Barbell)",2,80,7,0,0,"","",8.5
2024-03-04 18:02:11,"Push Day",1h 5m,"Bench Press (Barbell)",Rest Timer,0,0,0,90,"","",
2024-03-04 18:02:11,"Push Day",1h 5m,"Lateral Raise (Dumbbell)",1,10,15,0,0,"","",
2024-03-04 18:02:11,"Push Day",1h 5m,"Lateral Raise (Dumbbell)",D,6,12,0,0,"","",
2024-03-04 18:02:11,"Push Day",1h 5m,"Plank",1,0,0,0,60,"","",
2024-03-06 07:30:00,"Legs",50m,"Squat (Barbell)",1,100,5,0,0,"","",
2024-03-06 07:30:00,"Legs",50m,"Squat (Barbell)",F,100,4,0,0,"","",
2024-03-06 07:30:00,"Legs",50m,"Zercher Thingy",1,60,8,0,0,"","",
`
const SEMI = `Date;Workout Name;Duration;Exercise Name;Set Order;Weight;Reps;Distance;Seconds;Notes;Workout Notes;RPE;Weight Unit
04/03/2024 18:02;Push;45m;Pull Up;1;0;10;0;0;;;;kg
04/03/2024 18:02;Push;45m;Pull Up;2;12,5;6;0;0;;;;kg
`

describe('Strong CSV', () => {
  it('groups rows into workouts, exercises and sets', () => {
    const p = parseStrong(COMMA)
    expect(p.counts.workouts).toBe(2)
    const push = p.workouts[0]
    expect(push.name).toBe('Push Day')
    expect(push.date).toBe('2024-03-04')
    expect(push.durationMin).toBe(65)
    expect(push.exercises.map(e => e.name)).toEqual(['Bench Press (Barbell)', 'Lateral Raise (Dumbbell)'])
    expect(push.exercises[0].sets.map(s => s.type)).toEqual(['warmup', 'working', 'working'])
    expect(push.exercises[0].sets[1]).toMatchObject({ weight: 80, reps: 8, rpe: 8, note: 'felt good' })
    expect(push.exercises[1].sets[1].type).toBe('drop')
    expect(p.workouts[1].exercises[0].sets[1].type).toBe('failure')
    expect(p.skipped.restTimers).toBe(1)
    expect(p.skipped.distanceOrTimeSets).toBe(1)
    expect(p.issues.some(i => i.includes('timed'))).toBe(true)
    expect(p.counts.sets).toBe(8)
  })
  it('reads semicolon files, comma decimals, dd/mm dates and a unit column', () => {
    const p = parseStrong(SEMI)
    expect(p.unit).toBe('kg')
    expect(p.workouts[0].date).toBe('2024-03-04')
    expect(p.workouts[0].exercises[0].sets.map(s => s.weight)).toEqual([0, 12.5])
  })
  it('rejects files that are not Strong exports', () => {
    const p = parseStrong('Date,Meal,Calories\n2024-01-01,Breakfast,300\n')
    expect(p.workouts).toHaveLength(0)
    expect(p.issues[0]).toMatch(/doesn't look like a Strong export/)
  })
  it('parses dates and durations in several forms', () => {
    expect(parseStrongDate('2024-03-04 18:02:11')?.time).toBe('18:02')
    expect(parseStrongDate('03/14/2024 6:05 PM')).toMatchObject({ date: '2024-03-14', time: '18:05' })
    expect(parseStrongDate('nonsense')).toBeUndefined()
    expect(parseDuration('1h 5m')).toBe(65)
    expect(parseDuration('45m')).toBe(45)
    expect(parseDuration('1:05:00')).toBe(65)
    expect(parseDuration('3900')).toBe(65)
    expect(parseDuration('')).toBeUndefined()
  })
  it('matches exercise names to the library, or leaves them for a custom exercise', () => {
    expect(matchExercise('Bench Press (Barbell)', EXERCISES)).toEqual({ id: 'bench-press', how: 'name' })
    expect(matchExercise('Squat (Barbell)', EXERCISES)).toEqual({ id: 'squat', how: 'alias' })
    expect(matchExercise('Pull Up', EXERCISES)?.id).toBe('pull-up')
    expect(matchExercise('Lateral Raise (Dumbbell)', EXERCISES)?.id).toBe('lateral-raise')
    expect(matchExercise('Zercher Thingy', EXERCISES)).toBeUndefined()
    // a loose match never drops a position the name mentions
    expect(matchExercise('Incline Bench Press (Smith Machine)', EXERCISES)?.id).toBe('smith-incline-press')
    expect(matchExercise('Incline Smith Bench Press', EXERCISES.filter(e => e.id !== 'smith-incline-press'))?.id).not.toBe('smith-bench-press')
  })
})

describe('CSV reader', () => {
  it('handles quotes, embedded newlines and BOM', () => {
    const c = parseCsv('﻿a,b\n"x, y","line1\nline2"\n"say ""hi""",2\n')
    expect(c.rows).toEqual([{ a: 'x, y', b: 'line1\nline2' }, { a: 'say "hi"', b: '2' }])
  })
  it('reads numbers', () => {
    expect(num('1,234.5')).toBe(1234.5)
    expect(num('12,5')).toBe(12.5)
    expect(num('')).toBeUndefined()
  })
})

import 'fake-indexeddb/auto'
import { db } from '../../src/db/db'
import { applyStrong, strongDuplicates, undoImport } from '../../src/db/importers'

describe('Strong import into the database', () => {
  it('adds workouts, creates unmatched exercises with their names, skips duplicates, undoes cleanly', async () => {
    await db.delete(); await db.open()
    await db.exercises.bulkPut(EXERCISES)
    const p = parseStrong(COMMA)
    const mapping = Object.fromEntries(p.exerciseNames.map(n => { const m = matchExercise(n, EXERCISES); return [n, m ? { kind: 'existing' as const, id: m.id } : { kind: 'new' as const }] }))
    const b = await applyStrong(p, { fileName: 'strong.csv', unit: 'lb', mapping, skip: await strongDuplicates(p) })
    expect(b.counts).toMatchObject({ workouts: 2, sets: 8, newExercises: 1 })
    const s = await db.sessions.toArray()
    expect(s.every(x => x.source === 'strong' && x.status === 'completed')).toBe(true)
    const bench = s.find(x => x.name === 'Push Day')!.exercises[0]
    expect(bench.exerciseId).toBe('bench-press')
    expect(bench.sets[1].kg).toBeCloseTo(36.29, 2) // 80 lb
    expect((await db.exercises.filter(e => e.name === 'Zercher Thingy').first())?.custom).toBe(true)
    expect((await strongDuplicates(p)).size).toBe(2)
    await undoImport(b.id)
    expect(await db.sessions.count()).toBe(0)
    expect(await db.exercises.filter(e => e.name === 'Zercher Thingy').count()).toBe(0)
    expect(await db.exercises.count()).toBe(EXERCISES.length)
  })
})
