export const KG_PER_LB = 0.45359237
export const CM_PER_IN = 2.54
export const KJ_PER_KCAL = 4.184
export const SALT_PER_SODIUM = 2.5 // UK labelling convention: salt = sodium × 2.5

export type WeightUnit = 'kg' | 'lb' | 'st'
export type LengthUnit = 'cm' | 'in'
export type HeightUnit = 'cm' | 'ftin'
export type EnergyUnit = 'kcal' | 'kj'

export interface UnitPrefs {
  weight: WeightUnit
  height: HeightUnit
  length: LengthUnit
  energy: EnergyUnit
  volume: 'ml' | 'floz'
}

export const UK_UNITS: UnitPrefs = { weight: 'kg', height: 'cm', length: 'cm', energy: 'kcal', volume: 'ml' }

export const kgToLb = (kg: number) => kg / KG_PER_LB
export const lbToKg = (lb: number) => lb * KG_PER_LB
export const cmToIn = (cm: number) => cm / CM_PER_IN
export const inToCm = (inch: number) => inch * CM_PER_IN
export const kcalToKj = (kcal: number) => kcal * KJ_PER_KCAL
export const kjToKcal = (kj: number) => kj / KJ_PER_KCAL
export const mlToFlOz = (ml: number) => ml / 28.4130625 // imperial fl oz

export function cmToFtIn(cm: number): { ft: number; inch: number } {
  const total = cmToIn(cm)
  let ft = Math.floor(total / 12)
  let inch = Math.round((total - ft * 12) * 10) / 10
  if (inch >= 12) { ft += 1; inch -= 12 }
  return { ft, inch }
}
export const ftInToCm = (ft: number, inch: number) => inToCm(ft * 12 + inch)

export function kgToStLb(kg: number): { st: number; lb: number } {
  const lb = kgToLb(kg)
  let st = Math.floor(lb / 14)
  let rem = Math.round((lb - st * 14) * 10) / 10
  if (rem >= 14) { st += 1; rem -= 14 }
  return { st, lb: rem }
}

export function round(n: number, dp = 0): number {
  const f = 10 ** dp
  return Math.round((n + Number.EPSILON) * f) / f
}

/** Display a body weight stored in kg. */
export function fmtWeight(kg: number | null | undefined, unit: WeightUnit, dp = 1): string {
  if (kg == null || !Number.isFinite(kg)) return '—'
  if (unit === 'lb') return `${round(kgToLb(kg), dp)} lb`
  if (unit === 'st') {
    // Changes and small amounts read better in pounds alone ("−0.8 lb", not "−0 st 0.8 lb").
    const sign = kg < 0 ? '−' : ''
    const a = Math.abs(kg)
    if (a < 6.35) return `${sign}${round(kgToLb(a), dp)} lb`
    let { st, lb } = kgToStLb(a)
    lb = round(lb, dp)
    if (lb >= 14) { st += 1; lb -= 14 }
    return `${sign}${st} st ${lb} lb`
  }
  return `${round(kg, dp)} kg`
}

/** Display a load (gym weight) stored in kg. */
export function fmtLoad(kg: number, unit: WeightUnit): string {
  return unit === 'kg' ? `${round(kg, 2)}` : `${round(kgToLb(kg), 1)}`
}
export const loadUnitLabel = (unit: WeightUnit) => (unit === 'kg' ? 'kg' : 'lb')
export const toKgFromLoad = (v: number, unit: WeightUnit) => (unit === 'kg' ? v : lbToKg(v))

export function fmtEnergy(kcal: number | null | undefined, unit: EnergyUnit): string {
  if (kcal == null || !Number.isFinite(kcal)) return '—'
  return unit === 'kj' ? `${Math.round(kcalToKj(kcal)).toLocaleString('en-GB')} kJ` : `${Math.round(kcal).toLocaleString('en-GB')} kcal`
}
export const energyValue = (kcal: number, unit: EnergyUnit) => (unit === 'kj' ? Math.round(kcalToKj(kcal)) : Math.round(kcal))
export const energyLabel = (unit: EnergyUnit) => (unit === 'kj' ? 'kJ' : 'kcal')

export function fmtLength(cm: number | null | undefined, unit: LengthUnit, dp = 1): string {
  if (cm == null) return '—'
  return unit === 'in' ? `${round(cmToIn(cm), dp)} in` : `${round(cm, dp)} cm`
}

export function fmtHeight(cm: number | null | undefined, unit: HeightUnit): string {
  if (cm == null) return '—'
  if (unit === 'ftin') { const { ft, inch } = cmToFtIn(cm); return `${ft}′ ${Math.round(inch)}″` }
  return `${Math.round(cm)} cm`
}

/** Convert a user-entered weight in their unit to kg. */
export const weightToKg = (v: number, unit: WeightUnit) => (unit === 'kg' ? v : lbToKg(unit === 'st' ? v * 14 : v))
export const weightFromKg = (kg: number, unit: WeightUnit) => (unit === 'kg' ? kg : unit === 'lb' ? kgToLb(kg) : kgToLb(kg) / 14)
