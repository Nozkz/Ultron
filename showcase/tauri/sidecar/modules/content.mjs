// Content studio for the "What If?" channel: ideas, then a script pack per video (hook, outline, script, shot list,
// titles, thumbnail ideas, sources) that grows as it is worked on. Sources come from the research engine.
import { z } from 'zod';
export const tools = (v) => [
  { name: 'video_idea_add', description: 'Save a video idea for the "What If?" channel (premise, angle, why it would get views).',
    parameters: z.object({ premise: z.string().min(5).max(300), angle: z.string().max(500).optional() }),
    execute: async (d) => { const r = v.recordAdd('content', 'idea', { status: 'idea', ...d }); return `Idea ${r.id} saved.`; } },
  { name: 'video_pack_update', description: 'Create or update a video\'s script pack: hook, outline, script, shots (shot list), titles, thumbnails, sources (URLs; prefer topics saved with research_save), status (idea, researching, scripting, recording, editing, published). Give id to update.',
    parameters: z.object({ id: z.string().optional(), premise: z.string().max(300).optional(), status: z.enum(['idea', 'researching', 'scripting', 'recording', 'editing', 'published']).optional(), hook: z.string().max(600).optional(), outline: z.array(z.string().max(200)).max(30).optional(), script: z.string().max(15000).optional(), shots: z.array(z.string().max(200)).max(80).optional(), titles: z.array(z.string().max(100)).max(10).optional(), thumbnails: z.array(z.string().max(200)).max(10).optional(), sources: z.array(z.string().max(400)).max(30).optional() }),
    execute: async ({ id, ...p }) => { const clean = Object.fromEntries(Object.entries(p).filter(([, x]) => x != null));
      if (id) { const r = v.recordUpdate('content', id, clean); if (!r) throw new Error(`No video ${id}.`); return `Video ${id} updated (${r.data.status ?? 'idea'}).`; }
      if (!clean.premise) throw new Error('A new video needs its premise.');
      const r = v.recordAdd('content', 'idea', { status: 'idea', ...clean }); return `Video ${r.id} created.`; } },
  { name: 'content_board', description: 'The channel board: every video idea and pack by status, with what each still needs.',
    parameters: z.object({}),
    execute: async () => { const all = v.recordList('content', 'idea', { limit: 200 });
      if (!all.length) return 'No video ideas yet.';
      const need = (d) => ['hook', 'outline', 'script', 'shots', 'titles', 'thumbnails', 'sources'].filter((k) => !d[k] || (Array.isArray(d[k]) && !d[k].length));
      return all.map((r) => `- ${r.id} [${r.data.status}] ${r.data.premise}${need(r.data).length ? ` — needs ${need(r.data).join(', ')}` : ' — complete'}`).join('\n'); } },
];
