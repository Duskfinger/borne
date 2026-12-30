// Reads GPX, TCX and FIT files, and writes finished rides as FIT.
import { XMLParser } from 'fast-xml-parser';
import { readTrack, writeRide } from './fit.js';
const arr = x => x == null ? [] : Array.isArray(x) ? x : [x];

export function readRoute(buffer, filename) {
  const ext = (filename.split('.').pop() || '').toLowerCase(), base = filename.replace(/^.*[\\/]/, '').replace(/\.\w+$/, '').replace(/[_-]+/g, ' ');
  if (ext === 'fit' || buffer.subarray(8, 12).toString('latin1') === '.FIT') {
    const t = readTrack(buffer); if (!t.points.length) throw new Error('This FIT file has no GPS track.');
    return { name: t.name || base, points: t.points };
  }
  let x; try { x = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '@', removeNSPrefix: true }).parse(buffer.toString('utf8')); } catch { x = null; }
  if (x?.gpx) {
    const trk = arr(x.gpx.trk), pts = trk.flatMap(t => arr(t.trkseg).flatMap(s => arr(s?.trkpt)));
    const use = pts.length ? pts : arr(x.gpx.rte).flatMap(r => arr(r.rtept));
    if (!use.length) throw new Error('This GPX file has no track in it, only markers.');
    return { name: String(trk[0]?.name || arr(x.gpx.rte)[0]?.name || x.gpx.metadata?.name || base), points: use.map(p => ({ lat: +p['@lat'], lng: +p['@lon'], ele: p.ele == null || p.ele === '' ? null : +p.ele })) };
  }
  const tcx = x?.TrainingCenterDatabase;
  if (tcx) {
    const pts = [...arr(tcx.Courses?.Course).flatMap(c => arr(c.Track)), ...arr(tcx.Activities?.Activity).flatMap(a => arr(a.Lap).flatMap(l => arr(l.Track)))].flatMap(t => arr(t?.Trackpoint)).filter(p => p.Position);
    if (!pts.length) throw new Error('This TCX file has no GPS track.');
    return { name: String(arr(tcx.Courses?.Course)[0]?.Name || base), points: pts.map(p => ({ lat: +p.Position.LatitudeDegrees, lng: +p.Position.LongitudeDegrees, ele: p.AltitudeMeters == null ? null : +p.AltitudeMeters })) };
  }
  throw new Error('That isn’t a GPX, TCX or FIT file.');
}

export const writeFit = writeRide;
