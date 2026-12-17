import { writeFileSync } from 'node:fs';
import { QUESTIONS } from './questions.mjs';

const q = (s) => "'" + String(s).replace(/'/g, "''") + "'";
const rows = QUESTIONS.map(
  (x) => `  (${x.id}, ${q(x.category)}, ${q(x.difficulty)}, ${q(x.text)}, ${q(JSON.stringify(x.options))}::jsonb, ${x.correct_index}, ${q(x.explanation)})`
);
const sql = `-- DIBUAT OTOMATIS oleh scripts/gen-seed.mjs dari scripts/questions.mjs (100 soal). Jangan edit manual.
insert into public.questions (id, category, difficulty, text, options, correct_index, explanation) values
${rows.join(',\n')}
on conflict (id) do update set
  category = excluded.category, difficulty = excluded.difficulty, text = excluded.text,
  options = excluded.options, correct_index = excluded.correct_index, explanation = excluded.explanation;
`;
writeFileSync(new URL('../supabase/migrations/003_seed_questions.sql', import.meta.url), sql);
console.log(`Menulis supabase/migrations/003_seed_questions.sql (${QUESTIONS.length} soal)`);
