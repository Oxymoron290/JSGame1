import { desertRoute } from './desert-countryside.mjs';

export function desertPatrolRoute(route = desertRoute()) {
    const start = route[0], finish = route.at(-1);
    return {
        points: route.map(point => ({
            x: Number(point.x.toFixed(6)) || 0,
            y: Math.min(Math.hypot(point.x - start.x, point.z - start.z),
                Math.hypot(point.x - finish.x, point.z - finish.z)) <= 28 ? 0.65 : 0.6,
            z: Number(point.z.toFixed(6)) || 0
        }))
    };
}
