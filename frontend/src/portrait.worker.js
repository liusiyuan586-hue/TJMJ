import { transaction, scanRounds } from './training.js';
import { analyze, portrait } from './portrait.js';
import { waitCount } from './waits.js';

self.onmessage = async ({data:mode}) => {
  try {
    const profile = portrait();
    const ids = [];
    await scanRounds(mode, r => {
      analyze(profile,r);
      if (r.discards.length) ids.push(r.id);
    });
    self.postMessage({profile});
    const waits = { total:0, ready:0, wide:0 };
    for (const [i,id] of ids.entries()) {
      let counts = await transaction('waits','readonly',store => store.get(id));
      if (!counts) {
        const round = await transaction('samples','readonly',store => store.get(id));
        counts = round.discards.map(waitCount).filter(n => n != null);
        await transaction('waits','readwrite',store => store.put(counts,id));
      }
      waits.total += counts.length;
      waits.ready += counts.filter(n => n > 0).length;
      waits.wide += counts.filter(n => n >= 2).length;
      if (i % 10 === 0) self.postMessage({progress: Math.round(100*(i+1)/ids.length)});
    }
    self.postMessage({waits});
  } catch { self.postMessage({error:true}); }
};
