# Borne

Ride real roads on your smart trainer. Borne reads the gradient from a route, sets your trainer's resistance to match, and shows you riding it on a 3D map.

- **Routes:** 43 well-known climbs and big rides, search for places and signed cycle routes, or bring your own GPX, TCX or FIT file
- **Workouts:** 26 built in, from recovery to VO2 max, ridden on a road or with no map at all, plus a builder and Zwift workout import
- **Ghosts:** race your own past rides
- **Strava:** upload from the app, or ride your outdoor rides again

It works with trainers that use Bluetooth FTMS or Tacx's own Bluetooth protocol, and with Bluetooth heart rate straps. It has been tested against a simulated Tacx Neo 2, so please open an issue if yours behaves differently.

## Install

Download the latest version from the **Releases** page.

- **Windows:** run `Borne-Setup-x.y.z.exe`. If Windows shows a blue warning, choose **More info**, then **Run anyway**.
- **Mac:** open the `.dmg` (`arm64` for M1 or newer, `x64` for Intel) and drag Borne to Applications. The first time, macOS will refuse to open it. Go to **System Settings > Privacy & Security** and choose **Open Anyway**.

Close any other training app before connecting, because most trainers talk to one app at a time.

## Strava

Strava asks each person to use their own key, which needs a Strava subscription. The app walks you through it in Settings. Your key stays encrypted on your computer.

## Work on it

You need Node 22 or newer.

    npm install
    npm start
    npm test            # quick checks
    npm run test:app    # opens the real app and tests it with a pretend trainer

- `shared/`: the ride itself, with route smoothing, speed physics, workouts and trainer messages
- `main/`: files, Strava, route sources and the built-in library (`catalog.js`)
- `renderer/`: the screens, 3D map, charts and Bluetooth

To add a climb, add its waypoints to `main/catalog.js`. To add a workout, add a line to `LIBRARY` in `shared/workouts.js`.

## Publish a new version

1. Change `version` in `package.json` and commit it.
2. Tag it and push the tag:

       git tag v0.4.0
       git push origin main v0.4.0

GitHub builds the installers and puts them on the Releases page. You can also do this on the website: open **Releases**, choose **Draft a new release**, type the new tag and publish it.

### Signing

The installers aren't signed with a paid certificate, which is why Windows and macOS warn people. To remove the warnings, you'd need an Apple Developer account and a Windows code signing certificate, set up through [electron-builder](https://www.electron.build/code-signing).

## Licence

MIT. See `THIRD-PARTY.md` for the software, maps and data it relies on. Borne isn't connected with Garmin, Tacx, Strava or Zwift.
