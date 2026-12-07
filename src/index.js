export { Room } from './room.js';

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (url.pathname === '/ws') {
      return env.ROOM.get(env.ROOM.idFromName('main')).fetch(req);
    }
    return env.ASSETS.fetch(req);
  },
};
