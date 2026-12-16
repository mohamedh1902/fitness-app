// Tiny bridge so any screen can open the exercise demonstration without loading it up front.
const listeners = new Set<(id: string | null) => void>()
/** Show the demonstration for an exercise over whatever is on screen. */
export function openDemo(exerciseId: string) { listeners.forEach(f => f(exerciseId)) }
export function onDemo(f: (id: string | null) => void) { listeners.add(f); return () => { listeners.delete(f) } }
