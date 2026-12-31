# Borne

Desktop app (Electron, plain JavaScript modules, no bundler or framework) for riding real roads on a Bluetooth smart trainer. The target user rides a Tacx Neo 2 with a Garmin heart rate strap, on Windows.

## Commands

- `npm start` runs the app
- `npm test` runs the quick checks: route maths, physics, trainer messages, workouts, FIT files, Strava, imports. One test needs Python with `fitdecode` and skips itself otherwise
- `npm run test:app` opens the real app with a test script inside it. Add `trainer` or `screens` to run only one. `fec` and `ftms` are the two halves of `trainer`, and all three can run at the same time. `LIVE=1` makes `screens` use the real maps and services
- `npm run dist` builds the installer for the computer you're on

After changing anything visual, run `npm run test:app screens` and look at the pictures in `test/app/shots`. After touching Bluetooth, sessions or trainer messages, run `npm run test:app trainer`.

## How it fits together

- `shared/` has no browser or Electron code, so it runs in plain Node tests
  - `route.js`: evenly spaced points every 10 m, height smoothing, gradients, climb finding
  - `physics.js`: speed from power, gradient, weight, rolling resistance and drag
  - `session.js`: one ride. `tick()` moves the rider, `command()` says what the trainer should do, `samples` is the recording. `route` is null for a workout without a map, and then positions and heights are null too, never 0
  - `workouts.js`: the text format (`5x(3m 115%, 3m 50%)`), the built-in library, `.zwo` import
  - `protocol.js`: byte formats for Tacx FE-C over Bluetooth, FTMS, cycling power and heart rate
- `main/` is the Electron main process. `main.js` holds the `api` object, and the screens call it with `borne.call(name, ...args)`. `catalog.js` is the route library, stored as waypoints. `sources.js` fetches roads, places and heights. `fit.js` reads and writes FIT files. `strava.js` handles sign-in and uploads
- `renderer/` is the interface. `app.js` has every screen, `map.js` is the single 3D map behind them all, `devices.js` is Bluetooth, `draw.js` is the charts. `vendor/` is an unmodified copy of MapLibre GL JS

The app is served from its own `borne://app/` address, which Bluetooth and the map worker need. Saved data goes in Electron's `userData` folder.

## Things that are easy to break

- **Bluetooth needs a click.** `requestDevice` only works from a user action. Reconnecting at launch gets round this with `executeJavaScript(..., true)` in `main.js`
- **Two trainer protocols.** FTMS is used when the trainer offers a control point, otherwise Tacx FE-C. Neo 2 firmware varies, so keep both working
- **Never leave a write hanging.** `devices.js` gives up on a write after four seconds and reconnects after repeated failures
- **BRouter takes one leg at a time.** Its public server refused routes with many waypoints, so `planRoad` asks for each leg separately
- **Nominatim allows one search a second** and no search-as-you-type
- **Strava uploads must not set `trainer`,** because that hides the map. `sport_type` is `VirtualRide`
- **Pins need re-placing on the map's `idle` event,** because terrain heights arrive after the pins do
- **Rides are saved every ten seconds** to `current.jsonl`, and offered back after a crash

## Rules for this project

- It's public, so no personal data in the repository: no real rides, weights, names, home locations or keys. `*.borne` backups and `*.local.md` notes are ignored by git
- Don't switch the default satellite pictures to Esri without a key. Their terms expect a subscription. EOX is allowed for non-commercial apps, with the credit shown
- Don't add Garmin's FIT SDK. Its licence restricts passing it on, which is why `fit.js` exists
- Check the licence before adding any dependency, and list it in `THIRD-PARTY.md`

## Look and wording

- The map is the background, and panels float over it in dark glass. One typeface, Instrument Sans. Pink (`--rosa`) is only for the main action and the rider. Gradient colours run green, amber, red, purple
- Numbers people read while riding must stay large and steady, so use tabular figures
- Plain British English in sentence case. Buttons say what they do. Errors say what went wrong and what to do next. No exclamation marks

## Releasing

Change `version` in `package.json`, commit, then push a matching tag such as `v0.4.0`. `.github/workflows/release.yml` tests, builds the Windows installer and Mac disk images, and adds them to the GitHub release. The installers aren't signed with paid certificates, so Windows and macOS warn people.
