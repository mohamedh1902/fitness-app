// The sample export is constructed from Apple Health's documented export.xml layout (not a real export).
import { describe, expect, it } from 'vitest'
import 'fake-indexeddb/auto'
import { zipSync, strToU8 } from 'fflate'
import { parseAppleHealth } from '../../src/core/importers/appleHealth'
import { applyHealth, planHealth, undoImport } from '../../src/db/importers'
import { db } from '../../src/db/db'

const XML = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE HealthData [
<!ELEMENT HealthData (ExportDate,Me,(Record|Workout)*)>
]>
<HealthData locale="en_GB">
 <ExportDate value="2026-12-10 09:00:00 +0000"/>
 <Record type="HKQuantityTypeIdentifierStepCount" sourceName="Jo&apos;s iPhone" unit="count" creationDate="2026-12-01 10:00:00 +0000" startDate="2026-12-01 09:00:00 +0000" endDate="2026-12-01 09:30:00 +0000" value="3000"/>
 <Record type="HKQuantityTypeIdentifierStepCount" sourceName="Jo&apos;s iPhone" unit="count" creationDate="2026-12-01 10:00:00 +0000" startDate="2026-12-01 12:00:00 +0000" endDate="2026-12-01 12:30:00 +0000" value="2000"/>
 <Record type="HKQuantityTypeIdentifierStepCount" sourceName="Google Health" unit="count" creationDate="2026-12-01 23:00:00 +0000" startDate="2026-12-01 00:00:00 +0000" endDate="2026-12-01 23:59:00 +0000" value="6200">
  <MetadataEntry key="HKWasUserEntered" value="0"/>
 </Record>
 <Record type="HKQuantityTypeIdentifierActiveEnergyBurned" sourceName="Google Health" unit="kJ" creationDate="2026-12-01 23:00:00 +0000" startDate="2026-12-01 00:00:00 +0000" endDate="2026-12-01 23:59:00 +0000" value="1673.6"/>
 <Record type="HKQuantityTypeIdentifierBodyMass" sourceName="Health" unit="lb" creationDate="2026-12-02 07:00:00 +0000" startDate="2026-12-02 07:00:00 +0000" endDate="2026-12-02 07:00:00 +0000" value="180"/>
 <Record type="HKQuantityTypeIdentifierBodyMass" sourceName="Health" unit="kg" creationDate="2026-12-02 19:00:00 +0000" startDate="2026-12-02 19:00:00 +0000" endDate="2026-12-02 19:00:00 +0000" value="82.5"/>
 <Record type="HKCategoryTypeIdentifierSleepAnalysis" sourceName="Google Health" creationDate="2026-12-02 07:00:00 +0000" startDate="2026-12-01 23:00:00 +0000" endDate="2026-12-02 03:00:00 +0000" value="HKCategoryValueSleepAnalysisAsleepCore"/>
 <Record type="HKCategoryTypeIdentifierSleepAnalysis" sourceName="Google Health" creationDate="2026-12-02 07:00:00 +0000" startDate="2026-12-02 03:00:00 +0000" endDate="2026-12-02 06:30:00 +0000" value="HKCategoryValueSleepAnalysisAsleepDeep"/>
 <Record type="HKCategoryTypeIdentifierSleepAnalysis" sourceName="Google Health" creationDate="2026-12-02 07:00:00 +0000" startDate="2026-12-01 22:30:00 +0000" endDate="2026-12-02 06:45:00 +0000" value="HKCategoryValueSleepAnalysisInBed"/>
 <Record type="HKQuantityTypeIdentifierRestingHeartRate" sourceName="Google Health" unit="count/min" creationDate="2026-12-02 08:00:00 +0000" startDate="2026-12-02 00:00:00 +0000" endDate="2026-12-02 23:59:00 +0000" value="58"/>
 <Workout workoutActivityType="HKWorkoutActivityTypeRunning" duration="31.5" durationUnit="min" totalDistance="5.1" totalDistanceUnit="km" totalEnergyBurned="350" totalEnergyBurnedUnit="kcal" sourceName="Google Health" creationDate="2026-12-03 08:00:00 +0000" startDate="2026-12-03 07:20:00 +0000" endDate="2026-12-03 07:51:30 +0000">
  <WorkoutEvent type="HKWorkoutEventTypeSegment" date="2026-12-03 07:20:00 +0000"/>
 </Workout>
 <Workout workoutActivityType="HKWorkoutActivityTypeRunning" duration="31" durationUnit="min" sourceName="Jo&apos;s iPhone" creationDate="2026-12-03 08:00:00 +0000" startDate="2026-12-03 07:20:10 +0000" endDate="2026-12-03 07:51:00 +0000"/>
 <Workout workoutActivityType="HKWorkoutActivityTypeTraditionalStrengthTraining" duration="60" durationUnit="min" sourceName="Health" creationDate="2026-12-04 08:00:00 +0000" startDate="2026-12-04 18:00:00 +0000" endDate="2026-12-04 19:00:00 +0000"/>
</HealthData>
`
const asFile = (data: Uint8Array) => new Blob([data])

describe('Apple Health export', () => {
  it('streams the zipped XML and summarises by day', async () => {
    let last = 0
    const p = await parseAppleHealth(asFile(zipSync({ 'apple_health_export/export.xml': strToU8(XML), 'apple_health_export/export_cda.xml': strToU8('<x/>') })), f => { last = f })
    expect(last).toBe(1)
    expect(p.days['2026-12-01'].steps).toBe(6200) // highest single source, not 11,200
    expect(p.days['2026-12-01'].activeKcal).toBe(400)
    expect(p.days['2026-12-02'].sleepHours).toBe(7.5) // asleep only, attributed to wake-up day
    expect(p.days['2026-12-02'].restingHr).toBe(58)
    expect(p.weights).toEqual([{ date: '2026-12-02', kg: 81.65, at: '2026-12-02 07:00:00 +0000' }]) // first of the day
    expect(p.workouts).toHaveLength(1) // duplicate run from a second app dropped
    expect(p.workouts[0]).toMatchObject({ type: 'run', durationMin: 32, distanceKm: 5.1, kcal: 350 })
    expect(p.skippedWorkouts).toEqual({ TraditionalStrengthTraining: 1 })
    expect(p.issues.join()).toMatch(/2 sources/)
  })
  it('also reads a bare export.xml', async () => {
    const p = await parseAppleHealth(asFile(strToU8(XML)))
    expect(p.days['2026-12-01'].steps).toBe(6200)
  })
  it('imports only what is new and undoes cleanly', async () => {
    await db.delete(); await db.open()
    await db.activity.put({ date: '2026-12-01', steps: 9999, source: 'manual', updatedAt: 1 })
    const p = await parseAppleHealth(asFile(strToU8(XML)))
    const plan = await planHealth(p)
    expect(plan.dup.activity).toBe(1)
    const b = await applyHealth(plan, { fileName: 'export.zip', include: { activity: true, wellness: true, weights: true, cardio: true } })
    expect(b.counts).toMatchObject({ activityDays: 0, wellnessDays: 1, weights: 1, cardio: 1 })
    expect((await db.activity.get('2026-12-01'))?.steps).toBe(9999)
    const again = await planHealth(p)
    expect([again.wellness.length, again.weights.length, again.cardio.length]).toEqual([0, 0, 0])
    await undoImport(b.id)
    expect([await db.wellness.count(), await db.weights.count(), await db.cardio.count(), await db.activity.count()]).toEqual([0, 0, 0, 1])
  })
})
