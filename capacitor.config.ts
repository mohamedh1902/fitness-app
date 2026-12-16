import type { CapacitorConfig } from '@capacitor/cli'

// iPhone app build. Change appId to something unique to you (e.g. com.yourname.fitness) if Xcode says
// the identifier isn't available.
const config: CapacitorConfig = {
  appId: 'uk.personal.fitnessapp',
  appName: 'Fitness',
  webDir: 'dist',
  ios: { contentInset: 'never', backgroundColor: '#111827' },
}
export default config
