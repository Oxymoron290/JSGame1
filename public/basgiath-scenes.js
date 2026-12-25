export const BASGIATH_SCENES = Object.freeze({
    exterior: { path: 'entities/basgiath_exterior.json', title: 'Basgiath exterior',
        arrivals: ['start', 'fromInterior', 'fromThreshing', 'fromGauntlet'],
        gates: { 'to-interior': ['interior', 'fromExterior'], 'to-threshing': ['threshing', 'fromExterior'],
            'to-gauntlet': ['gauntlet', 'fromExterior'], 'to-forest': ['forest', 'start'] } },
    interior: { path: 'entities/basgiath_interior.json', title: 'Basgiath interior',
        arrivals: ['start', 'fromExterior', 'fromScribe'],
        gates: { 'to-exterior': ['exterior', 'fromInterior'], 'to-scribe': ['scribe', 'fromInterior'] } },
    scribe: { path: 'entities/basgiath_scribe.json', title: 'Scribe Quadrant',
        arrivals: ['start', 'fromInterior'], gates: { 'to-interior': ['interior', 'fromScribe'] } },
    threshing: { path: 'entities/basgiath_threshing.json', title: 'Threshing grounds',
        arrivals: ['start', 'fromExterior'], gates: { 'to-exterior': ['exterior', 'fromThreshing'] } },
    gauntlet: { path: 'entities/basgiath_gauntlet.json', title: 'The Gauntlet',
        arrivals: ['start', 'fromExterior'], gates: { 'to-exterior': ['exterior', 'fromGauntlet'] } }
});

export const FOREST_PATH = 'entities/countryside_forest.json';
export const BASGIATH_ENTRY = Object.freeze({ scene: BASGIATH_SCENES.exterior.path, arrival: 'start' });

export function sceneTravelTitle(path) {
    if (path === FOREST_PATH) return 'the forest';
    if (path === 'entities/countryside_desert.json') return 'the desert';
    if (path === 'entities/town.json') return 'town';
    return Object.values(BASGIATH_SCENES).find(scene => scene.path === path)?.title || 'scene';
}

export function sceneDisplayTitle(path) {
    if (!path) return 'No scene loaded';
    const title = sceneTravelTitle(path);
    const name = title === 'scene'
        ? path.split('/').at(-1).replace(/\.json$/i, '').replace(/[_-]+/g, ' ')
        : title.replace(/^the /, '');
    return name.replace(/^\w/, letter => letter.toUpperCase());
}
