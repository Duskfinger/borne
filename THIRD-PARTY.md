# Third-party software and data

## Included in the app

| What | Licence |
| --- | --- |
| Electron | MIT |
| MapLibre GL JS 6.23.1 (`renderer/vendor`) | BSD 3-Clause, see `renderer/vendor/maplibre-LICENSE.txt` |
| Instrument Sans (`renderer/fonts`) | SIL Open Font License 1.1, see `renderer/fonts/LICENSE.txt` |
| fast-xml-parser, pngjs | MIT |

## Online services

The app calls these directly from each person's computer. Their terms apply to whoever uses the app.

| Service | Used for | Notes |
| --- | --- | --- |
| BRouter, OpenStreetMap data | Working out roads | Public server run by volunteers. Data © OpenStreetMap contributors, ODbL |
| Nominatim and Photon | Finding places | Light use only |
| Waymarked Trails | Signed cycle routes | Data © OpenStreetMap contributors, ODbL |
| AWS Terrain Tiles | Heights | Public dataset |
| EOX Sentinel-2 cloudless 2024 | Satellite pictures | Free for non-commercial use with the credit shown on the map |
| Esri World Imagery | Sharper pictures | Only with your own ArcGIS key |
| OpenFreeMap | Drawn map | Data © OpenStreetMap contributors |
| Strava | Uploading rides | Each person uses their own API key |

If you turn Borne into a paid product, the satellite pictures need a commercial licence and the free public servers need replacing.
