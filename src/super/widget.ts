import { Hono } from 'hono';

// What a home screen widget asks for with its key: its lines (`GET /widget`), and its one change (`POST /widget/tap`).
// Not built yet.
export const widgetRoutes = new Hono<{ Bindings: Env }>();

widgetRoutes.get('/widget', (c) => c.json({ error: { code: 'not_built', message: 'Widgets are not built yet' } }, 501));
widgetRoutes.post('/widget/tap', (c) => c.json({ error: { code: 'not_built', message: 'Widgets are not built yet' } }, 501));
