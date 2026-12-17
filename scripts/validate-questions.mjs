import { QUESTIONS, CATEGORIES } from './questions.mjs';

const expected = { tambah_kurang: 20, kali_bagi: 20, pecahan: 15, campuran: 15, nilai_tempat: 15, cerita: 15 };
const errors = [];
const err = (id, m) => errors.push(`Soal #${id}: ${m}`);

if (QUESTIONS.length !== 100) errors.push(`Jumlah soal ${QUESTIONS.length}, harus 100`);

const counts = {};
const texts = new Set();
const DIFF = new Set(['mudah', 'sedang', 'sulit']);

// Nilai numerik sebuah pilihan (mendukung "1.250", "Rp4.500", "3/4", "1 3/4"); null jika teks.
function value(s) {
  const t = s.replace(/^Rp/, '').trim();
  let m = t.match(/^(\d+) (\d+)\/(\d+)$/);
  if (m) return +m[1] + +m[2] / +m[3];
  m = t.match(/^(\d+)\/(\d+)$/);
  if (m) return +m[1] / +m[2];
  if (/^[\d.]+$/.test(t)) return Number(t.replace(/\./g, ''));
  return null;
}

for (const q of QUESTIONS) {
  counts[q.category] = (counts[q.category] || 0) + 1;
  if (!CATEGORIES[q.category]) err(q.id, `kategori tidak dikenal ${q.category}`);
  if (!DIFF.has(q.difficulty)) err(q.id, `kesulitan tidak valid ${q.difficulty}`);
  if (q.options.length !== 4) err(q.id, 'harus 4 pilihan');
  if (new Set(q.options).size !== 4) err(q.id, `pilihan ada yang kembar: ${q.options}`);
  if (!(q.correct_index >= 0 && q.correct_index <= 3)) err(q.id, 'correct_index di luar 0..3');
  if (!q.explanation || q.explanation.length < 8) err(q.id, 'penjelasan kosong');
  if (texts.has(q.text)) err(q.id, 'teks soal duplikat');
  texts.add(q.text);

  // Pilihan salah tidak boleh bernilai sama dengan jawaban benar (mis. 4/6 vs 2/3).
  const vals = q.options.map(value);
  if (vals.every((v) => v !== null)) {
    const uniq = new Set(vals.map((v) => Math.round(v * 1e9)));
    if (uniq.size !== 4) err(q.id, `ada dua pilihan bernilai sama: ${q.options}`);
  }
  if (q.options.some((o) => /NaN|undefined|-\d/.test(o))) err(q.id, `pilihan tidak wajar: ${q.options}`);
}

for (const [k, n] of Object.entries(expected)) {
  if ((counts[k] || 0) !== n) errors.push(`Kategori ${k}: ${counts[k] || 0} soal, harus ${n}`);
}

// Cek ulang soal hitung langsung dengan mengevaluasi ekspresi di teks soal.
let recomputed = 0;
for (const q of QUESTIONS) {
  const m = q.text.match(/^Berapa hasil (.+)\?$/);
  if (!m) continue;
  const expr = m[1].replace(/\./g, '').replace(/×/g, '*').replace(/÷/g, '/').replace(/−/g, '-');
  if (!/^[\d+\-*/() ]+$/.test(expr)) continue; // bukan ekspresi angka (mis. pecahan)
  const v = Function(`"use strict"; return (${expr})`)();
  const ans = value(q.options[q.correct_index]);
  recomputed++;
  if (Math.abs(v - ans) > 1e-9) err(q.id, `jawaban ${ans} tidak cocok dengan hasil hitung ${v}`);
}

// Cek pecahan: hitung ulang dengan aritmetika pecahan eksak.
const gcd = (a, b) => (b ? gcd(b, a % b) : a);
function frac(s) { const [a, b] = s.split('/').map(Number); return [a, b]; }
function fracOp(a, op, b) {
  const [n1, d1] = frac(a), [n2, d2] = frac(b);
  let n = op === '+' ? n1 * d2 + n2 * d1 : n1 * d2 - n2 * d1; let d = d1 * d2;
  const g = gcd(Math.abs(n), d); return [n / g, d / g];
}
let fracChecked = 0;
for (const q of QUESTIONS) {
  const m = q.text.match(/^(?:Berapa hasil|Hasil) (\d+\/\d+) ([+−]) (\d+\/\d+)/);
  if (!m) continue;
  const [n, d] = fracOp(m[1], m[2] === '+' ? '+' : '-', m[3]);
  const [an, ad] = frac(q.options[q.correct_index]);
  fracChecked++;
  if (an * d !== n * ad) err(q.id, `pecahan salah: seharusnya ${n}/${d}`);
  // opsi salah tidak boleh sama nilai dengan jawaban
}

if (errors.length) {
  console.error('GAGAL:\n' + errors.map((e) => ' - ' + e).join('\n'));
  process.exit(1);
}
console.log(`OK: ${QUESTIONS.length} soal valid.`);
console.log('Per kategori:', counts);
console.log(`Dihitung ulang: ${recomputed} soal aritmetika + ${fracChecked} soal pecahan.`);
const diff = {}; QUESTIONS.forEach((q) => (diff[q.difficulty] = (diff[q.difficulty] || 0) + 1));
console.log('Per kesulitan:', diff);
