// Well-known climbs and rides, stored as waypoints. The road itself is fetched the first time you open one, then kept on your computer.
// km, gain and top are the published figures, used to check what comes back.
const P = {
  // Dolomites
  laVilla: [11.9013, 46.5853], corvara: [11.8736, 46.5503], campolongo: [11.8747, 46.5186], arabba: [11.8747, 46.4975], pordoi: [11.8147, 46.4878], canazei: [11.7711, 46.4767], sella: [11.7669, 46.5083], gardena: [11.8080, 46.5500], selvaCadore: [12.0347, 46.4517], giau: [12.0531, 46.4828], falzarego: [12.0092, 46.5189], valparola: [11.9897, 46.5319],
  // French Alps
  bourg: [6.0305, 45.0550], alpe: [6.0716, 45.0925], glandon: [6.1758, 45.2397], croixFer: [6.2033, 45.2275], stJean: [6.3453, 45.2767], stMichel: [6.4663, 45.2196], telegraphe: [6.4447, 45.2028], valloire: [6.4297, 45.1655], galibier: [6.4079, 45.0641], lautaret: [6.4050, 45.0350], laChambre: [6.2989, 45.3603], madeleine: [6.3756, 45.4347], brides: [6.5672, 45.4525], meribel: [6.5656, 45.3967], loze: [6.6022, 45.4033], bourgSM: [6.7694, 45.6183], iseran: [7.0308, 45.4172], briancon: [6.6358, 44.8953], izoard: [6.7350, 44.8200], guillestre: [6.6492, 44.6597], vars: [6.7028, 44.5386], jausiers: [6.7314, 44.4156], bonette: [6.8069, 44.3217],
  // Ventoux
  bedoin: [5.1794, 44.1247], ventoux: [5.2786, 44.1739], malaucene: [5.1325, 44.1742], sault: [5.4081, 44.0911],
  // Pyrenees
  laruns: [-0.4250, 42.9875], aubisque: [-0.3397, 42.9767], soulor: [-0.2606, 42.9608], argeles: [-0.0997, 43.0036], luz: [-0.0028, 42.8722], tourmalet: [0.1453, 42.9083], steMarie: [0.2286, 42.9836], aspin: [0.3278, 42.9422], arreau: [0.3583, 42.9069], peyresourde: [0.4561, 42.7969], luchon: [0.5933, 42.7897],
  // Italy, north
  prato: [10.5931, 46.6183], stelvio: [10.4528, 46.5286], bormio: [10.3711, 46.4683], gavia: [10.4875, 46.3436], ponte: [10.5094, 46.2594], mortirolo: [10.2983, 46.2478], mazzo: [10.2533, 46.2597], ovaro: [12.8675, 46.4811], zoncolan: [12.9261, 46.5031],
  // Switzerland
  andermatt: [8.5939, 46.6356], furka: [8.4150, 46.5725], grimsel: [8.3372, 46.5614], innert: [8.2289, 46.7036], susten: [8.4467, 46.7294], wassen: [8.6000, 46.7067],
  // Mallorca
  calobra: [2.7994, 39.8508], reis: [2.8186, 39.8267], pollenca: [3.0806, 39.9058], formentor: [3.2125, 39.9614],
  // UK
  tornapress: [-5.6097, 57.4117], bealach: [-5.7083, 57.4186], dorking: [-0.3306, 51.2325], boxFoot: [-0.3225, 51.2560], boxTop: [-0.3085, 51.2510], newlands: [-0.5058, 51.2314], shere: [-0.4642, 51.2192], leith: [-0.3770, 51.1760], grasmere: [-3.0244, 54.4597], kirkstone: [-2.9250, 54.4636], keswick: [-3.1350, 54.6010], honister: [-3.1975, 54.5114], newlandsHause: [-3.2456, 54.5433], whinlatter: [-3.2281, 54.6097], gosforth: [-3.4400, 54.4400], hardknott: [-3.1856, 54.4028], wrynose: [-3.1153, 54.4147],
};
const C = (id, region, name, from, via, km, gain, top, extra) => ({ id, region, name, from, kind: 'Climb', km, gain, top, via: via.map(k => P[k]), ...extra });
const S = (id, region, name, from, via, km, gain, top, extra) => ({ id, region, name, from, kind: 'Big ride', km, gain, top, via: via.map(k => P[k]), ...extra });
export const CATALOG = [
  S('maratona-long', 'Dolomites', 'Maratona dles Dolomites, long course', 'La Villa to Corvara', ['laVilla', 'corvara', 'campolongo', 'arabba', 'pordoi', 'sella', 'gardena', 'corvara', 'campolongo', 'arabba', 'selvaCadore', 'giau', 'falzarego', 'valparola', 'laVilla', 'corvara'], 138, 4230, 2239),
  S('maratona-middle', 'Dolomites', 'Maratona dles Dolomites, middle course', 'La Villa to Corvara', ['laVilla', 'corvara', 'campolongo', 'arabba', 'pordoi', 'sella', 'gardena', 'corvara', 'campolongo', 'arabba', 'falzarego', 'valparola', 'laVilla', 'corvara'], 106, 3130, 2239),
  S('maratona-sellaronda', 'Dolomites', 'Maratona dles Dolomites, Sellaronda', 'La Villa to Corvara', ['laVilla', 'corvara', 'campolongo', 'arabba', 'pordoi', 'sella', 'gardena', 'corvara'], 55, 1780, 2239),
  C('giau', 'Dolomites', 'Passo Giau', 'from Selva di Cadore', ['selvaCadore', 'giau'], 10.1, 922, 2236),
  C('pordoi', 'Dolomites', 'Passo Pordoi', 'from Arabba', ['arabba', 'pordoi'], 9.4, 638, 2239),
  C('sella', 'Dolomites', 'Passo Sella', 'from Canazei', ['canazei', 'sella'], 11.9, 780, 2218),
  C('gardena', 'Dolomites', 'Passo Gardena', 'from Corvara', ['corvara', 'gardena'], 9.6, 599, 2121),
  C('campolongo', 'Dolomites', 'Passo Campolongo', 'from Corvara', ['corvara', 'campolongo'], 5.8, 353, 1875),
  C('alpe-dhuez', 'French Alps', 'Alpe d’Huez', 'from Bourg-d’Oisans', ['bourg', 'alpe'], 14.8, 1104, 1820),
  C('galibier', 'French Alps', 'Col du Galibier', 'from Valloire', ['valloire', 'galibier'], 17.6, 1245, 2642),
  C('telegraphe-galibier', 'French Alps', 'Télégraphe and Galibier', 'from Saint-Michel-de-Maurienne', ['stMichel', 'telegraphe', 'valloire', 'galibier'], 35, 2120, 2642),
  C('galibier-lautaret', 'French Alps', 'Col du Galibier', 'from Col du Lautaret', ['lautaret', 'galibier'], 8.5, 585, 2642),
  C('croix-de-fer', 'French Alps', 'Col de la Croix de Fer', 'from Saint-Jean-de-Maurienne', ['stJean', 'croixFer'], 29.5, 1520, 2067),
  C('glandon', 'French Alps', 'Col du Glandon', 'from La Chambre', ['laChambre', 'glandon'], 21.3, 1472, 1924),
  C('madeleine', 'French Alps', 'Col de la Madeleine', 'from La Chambre', ['laChambre', 'madeleine'], 19.3, 1520, 1993),
  C('loze', 'French Alps', 'Col de la Loze', 'from Brides-les-Bains, through Méribel', ['brides', 'meribel', 'loze'], 22, 1700, 2304),
  C('iseran', 'French Alps', 'Col de l’Iseran', 'from Bourg-Saint-Maurice', ['bourgSM', 'iseran'], 47, 1955, 2764),
  C('izoard', 'French Alps', 'Col d’Izoard', 'from Briançon', ['briancon', 'izoard'], 20, 1120, 2360),
  C('vars', 'French Alps', 'Col de Vars', 'from Guillestre', ['guillestre', 'vars'], 19.5, 1110, 2108),
  C('bonette', 'French Alps', 'Cime de la Bonette', 'from Jausiers', ['jausiers', 'bonette'], 24, 1590, 2802),
  S('marmotte', 'French Alps', 'La Marmotte', 'Bourg-d’Oisans to Alpe d’Huez', ['bourg', 'glandon', 'stJean', 'stMichel', 'telegraphe', 'galibier', 'bourg', 'alpe'], 175, 5000, 2642),
  C('ventoux-bedoin', 'Provence', 'Mont Ventoux', 'from Bédoin', ['bedoin', 'ventoux'], 21.5, 1610, 1910),
  C('ventoux-malaucene', 'Provence', 'Mont Ventoux', 'from Malaucène', ['malaucene', 'ventoux'], 21.2, 1570, 1910),
  C('ventoux-sault', 'Provence', 'Mont Ventoux', 'from Sault', ['sault', 'ventoux'], 26, 1220, 1910),
  S('cingles', 'Provence', 'Cinglés du Ventoux', 'all three sides in a day', ['bedoin', 'ventoux', 'malaucene', 'ventoux', 'sault', 'ventoux', 'bedoin'], 137, 4400, 1910),
  C('tourmalet-luz', 'Pyrenees', 'Col du Tourmalet', 'from Luz-Saint-Sauveur', ['luz', 'tourmalet'], 19, 1404, 2115),
  C('tourmalet-campan', 'Pyrenees', 'Col du Tourmalet', 'from Sainte-Marie-de-Campan', ['steMarie', 'tourmalet'], 17.2, 1268, 2115),
  C('aubisque', 'Pyrenees', 'Col d’Aubisque', 'from Laruns', ['laruns', 'aubisque'], 17, 1190, 1709),
  C('aspin', 'Pyrenees', 'Col d’Aspin', 'from Arreau', ['arreau', 'aspin'], 12, 779, 1489),
  C('peyresourde', 'Pyrenees', 'Col de Peyresourde', 'from Bagnères-de-Luchon', ['luchon', 'peyresourde'], 14.5, 939, 1569),
  S('circle-of-death', 'Pyrenees', 'Pyrenees classic', 'Laruns to Luchon over Aubisque, Tourmalet, Aspin and Peyresourde', ['laruns', 'aubisque', 'soulor', 'argeles', 'luz', 'tourmalet', 'aspin', 'arreau', 'peyresourde', 'luchon'], 165, 4900, 2115),
  C('stelvio-prato', 'Italian Alps', 'Passo dello Stelvio', 'from Prato, 48 hairpins', ['prato', 'stelvio'], 25, 1808, 2757),
  C('stelvio-bormio', 'Italian Alps', 'Passo dello Stelvio', 'from Bormio', ['bormio', 'stelvio'], 21.5, 1533, 2757),
  C('gavia', 'Italian Alps', 'Passo Gavia', 'from Ponte di Legno', ['ponte', 'gavia'], 17.3, 1363, 2618),
  C('mortirolo', 'Italian Alps', 'Passo del Mortirolo', 'from Mazzo', ['mazzo', 'mortirolo'], 12.4, 1300, 1852),
  C('zoncolan', 'Italian Alps', 'Monte Zoncolan', 'from Ovaro', ['ovaro', 'zoncolan'], 10.1, 1210, 1740),
  S('three-passes', 'Switzerland', 'Furka, Grimsel and Susten', 'loop from Andermatt', ['andermatt', 'furka', 'grimsel', 'innert', 'susten', 'wassen', 'andermatt'], 120, 3000, 2429),
  C('sa-calobra', 'Mallorca', 'Sa Calobra', 'from the port to Coll dels Reis', ['calobra', 'reis'], 10.3, 703, 718),
  S('formentor', 'Mallorca', 'Cap de Formentor', 'from Port de Pollença to the lighthouse', ['pollenca', 'formentor'], 19.5, 450, 330),
  C('box-hill', 'UK', 'Box Hill', 'up the Zig Zag Road', ['boxFoot', 'boxTop'], 2.7, 125, 180),
  S('surrey-hills', 'UK', 'Surrey Hills loop', 'Box Hill, Newlands Corner and Leith Hill from Dorking', ['dorking', 'boxFoot', 'boxTop', 'newlands', 'shere', 'leith', 'dorking'], null, null, null),
  C('bealach', 'UK', 'Bealach na Bà', 'from Tornapress', ['tornapress', 'bealach'], 9.1, 626, 626),
  S('fred-whitton', 'UK', 'Fred Whitton passes', 'Lake District loop from Grasmere', ['grasmere', 'kirkstone', 'keswick', 'honister', 'newlandsHause', 'whinlatter', 'gosforth', 'hardknott', 'wrynose', 'grasmere'], 180, 3900, 454),
];
// Pages worth browsing for GPX files. Downloads made inside the app's own window go straight into the library.
export const SITES = [
  { name: 'CyclingStage', about: 'Stages of the Tour, Giro and Vuelta, and the Classics', url: 'https://www.cyclingstage.com/gpx-2026-pro-cycling-races' },
  { name: 'Maratona dles Dolomites', about: 'The course as a GPX track, from the South Tyrol tourist board', url: 'https://www.suedtirolerland.it/en/leisure-activities/top-events-in-south-tyrol/maratona-dles-dolomites-enel' },
  { name: 'Freewheeling France', about: 'Climbs and loops in the French Alps', url: 'https://freewheelingfrance.com/bike-routes-in-france/bike-routes-in-the-french-alps.html' },
  { name: 'Bikemap', about: 'Millions of rider-made routes worldwide. Needs a free account', url: 'https://www.bikemap.net/en/search/' },
];
