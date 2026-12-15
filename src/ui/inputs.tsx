import { useState } from 'react'
import { NumInput } from './kit'
import { cmToFtIn, ftInToCm, kgToStLb, weightFromKg, weightToKg, type HeightUnit, type WeightUnit } from '../core/units'

export function WeightInput({ kg, unit, onChange, label, autoFocus }: { kg?: number; unit: WeightUnit; onChange: (kg: number | undefined) => void; label: string; autoFocus?: boolean }) {
  const [st, setSt] = useState<{ st?: number; lb?: number }>(() => (kg && unit === 'st' ? kgToStLb(kg) : {}))
  if (unit === 'st') {
    const emit = (s?: number, l?: number) => { setSt({ st: s, lb: l }); onChange(s != null ? weightToKg(s + (l ?? 0) / 14, 'st') : undefined) }
    return (
      <div className="field"><span>{label}</span>
        <div className="grid2">
          <NumInput value={st.st} onChange={v => emit(v, st.lb)} suffix="st" ariaLabel={`${label} stone`} autoFocus={autoFocus} min={2} max={60} />
          <NumInput value={st.lb} onChange={v => emit(st.st, v)} suffix="lb" ariaLabel={`${label} pounds`} min={0} max={13.99} />
        </div>
      </div>
    )
  }
  const shown = kg != null ? Math.round(weightFromKg(kg, unit) * 10) / 10 : undefined
  return <NumInput label={label} value={shown} onChange={v => onChange(v != null ? weightToKg(v, unit) : undefined)} suffix={unit} autoFocus={autoFocus} min={20} max={unit === 'kg' ? 400 : 880} />
}

export function HeightInput({ cm, unit, onChange }: { cm?: number; unit: HeightUnit; onChange: (cm: number | undefined) => void }) {
  const [fi, setFi] = useState<{ ft?: number; inch?: number }>(() => (cm ? cmToFtIn(cm) : {}))
  if (unit === 'ftin') {
    const emit = (ft?: number, inch?: number) => { setFi({ ft, inch }); onChange(ft != null ? ftInToCm(ft, inch ?? 0) : undefined) }
    return (
      <div className="field"><span>Height</span>
        <div className="grid2">
          <NumInput value={fi.ft} onChange={v => emit(v, fi.inch)} suffix="ft" ariaLabel="Height feet" min={3} max={8} />
          <NumInput value={fi.inch} onChange={v => emit(fi.ft, v)} suffix="in" ariaLabel="Height inches" min={0} max={11.99} />
        </div>
      </div>
    )
  }
  return <NumInput label="Height" value={cm != null ? Math.round(cm) : undefined} onChange={onChange} suffix="cm" min={100} max={250} />
}
