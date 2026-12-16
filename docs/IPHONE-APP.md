# Installing the iPhone app (free, with a Mac)

The web app can't read Apple Health. This iPhone build of the same app can, so steps, sleep, heart rate,
weight and workouts (including Fitbit data synced through the Google Health app) arrive automatically.

**Cost:** nothing. Xcode is free and a normal Apple ID can install apps on your own phone.
**Catch:** with a free Apple ID the app stops opening after 7 days. Plug the phone in and press Run in
Xcode again (about a minute). Your data stays on the phone.
**Unknown:** Apple may not allow Apple Health access for free Apple IDs. If so, Xcode shows a signing
error mentioning HealthKit in step 5 and nothing is installed. Tell Claude what it says.

## One-time setup on the Mac

1. **Xcode:** install it from the Mac App Store (free, large download). Open it once and let it install
   its components.
2. **Node.js 24:** download the LTS installer from nodejs.org and run it.
3. **Get the project:** open Terminal and paste:
   ```
   git clone https://github.com/mohamedh1902/fitness-app.git
   cd fitness-app
   npm install
   npm run ios
   ```
   If the Mac asks to install "command line developer tools" for git, click Install, then paste the
   lines again. `npm run ios` builds the app and opens it in Xcode.
4. **iPhone:** plug it into the Mac with a cable and tap **Trust** on the phone.
   Then on the phone: Settings → Privacy & Security → **Developer Mode** → on (the phone restarts).
5. **Sign the app in Xcode:**
   - Click **App** at the top of the left sidebar, then the **Signing & Capabilities** tab.
   - Team: **Add an Account…**, sign in with your Apple ID, then pick "Your Name (Personal Team)".
   - Bundle Identifier: change `uk.personal.fitnessapp` to something unique, e.g. `com.yourname.fitness`.
   - Check **HealthKit** is listed under the capabilities. If Xcode shows a red error, read it: an error
     about HealthKit not being supported means a free Apple ID can't use Apple Health.
6. **Install:** pick your iPhone at the top of Xcode (next to "App") and press the ▶ Run button.
   The first time, the phone says the developer isn't trusted: on the phone go to Settings → General →
   VPN & Device Management → your Apple ID → **Trust**. Press Run again.
7. **Connect Apple Health:** in the app, You → Integrations → **Connect Apple Health**, and allow the
   items you want to share.

## Fitbit into Apple Health

In the **Google Health** app: Connections → Apps and services → **Apple Health** → turn on. Fitbit data
then flows into Apple Health and from there into this app.

## Every 7 days

Plug the phone in, open Xcode (the project is in the `fitness-app/ios/App` folder; open
`App.xcodeproj` if it isn't already open), choose the phone and press ▶ Run.

## Getting updates

In Terminal: `cd fitness-app && git pull && npm install && npm run ios`, then press ▶ Run.

## Your data

The iPhone app keeps its own copy of your data, separate from the web app in Safari. To move what you
logged in the web app: in Safari, You → Your data → Full export (JSON); in the iPhone app, You → Your
data → Restore a backup.

## Known differences in the iPhone build

- Reminders show inside the app only (no notifications when closed).
- Barcode scanning, food search and the AI coach work as in the web app.
