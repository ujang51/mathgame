// Sumber bank soal Math Survival (100 soal).
// Jawaban benar DIHITUNG oleh kode (bukan diketik manual) agar pasti benar secara matematis.
// Jalankan `npm run questions:validate` untuk memeriksa dan `npm run questions:seed` untuk membuat SQL seed.

export const CATEGORIES = {
  tambah_kurang: 'Penjumlahan & Pengurangan',
  kali_bagi: 'Perkalian & Pembagian',
  pecahan: 'Pecahan Dasar',
  campuran: 'Operasi Hitung Campuran',
  nilai_tempat: 'Bilangan & Nilai Tempat',
  cerita: 'Soal Cerita',
};

export const fmt = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
export const rp = (n) => 'Rp' + fmt(n);

const list = [];

// Soal angka: pilihan salah dibuat otomatis kecuali `w` diberikan.
function num(cat, diff, text, ans, explanation, o = {}) {
  const f = o.f ?? fmt;
  let wrong = o.w;
  if (!wrong) {
    const s = o.s ?? (ans < 20 ? 1 : ans < 1000 ? 10 : 100);
    const cands = [ans - s, ans + s, ans + (s >= 10 ? s / 10 : 2), ans - (s >= 10 ? s / 10 : 2), ans + 2 * s, ans - 2 * s];
    wrong = [...new Set(cands)].filter((x) => x >= 0 && x !== ans).slice(0, 3);
  }
  list.push({
    cat, diff, text,
    options: [...wrong, ans].map(f),
    answer: f(ans),
    explanation,
    check: o.check,
  });
}

// Soal teks/pecahan: semua pilihan ditulis eksplisit.
function str(cat, diff, text, ans, wrong, explanation, check) {
  list.push({ cat, diff, text, options: [...wrong, ans], answer: ans, explanation, check });
}

const TK = 'tambah_kurang', KB = 'kali_bagi', PC = 'pecahan', CP = 'campuran', NT = 'nilai_tempat', CR = 'cerita';

// ───────────── 1. Penjumlahan & Pengurangan (20) ─────────────
num(TK, 'mudah', 'Berapa hasil 78 + 46?', 78 + 46, '78 + 46 = 124.');
num(TK, 'mudah', 'Berapa hasil 48 + 59?', 48 + 59, '48 + 59 = 107.');
num(TK, 'mudah', 'Berapa hasil 15 + 27 + 38?', 15 + 27 + 38, '15 + 27 = 42, lalu 42 + 38 = 80.');
num(TK, 'mudah', 'Berapa hasil 9.999 + 1?', 9999 + 1, '9.999 ditambah 1 menjadi 10.000.', { w: [9990, 10001, 9999 + 100] });
num(TK, 'sedang', 'Berapa hasil 347 + 285?', 347 + 285, '347 + 285 = 632. Jangan lupa menyimpan angka saat menjumlah.');
num(TK, 'sedang', 'Berapa hasil 256 + 189?', 256 + 189, '256 + 189 = 445.');
num(TK, 'sedang', 'Berapa hasil 900 − 456?', 900 - 456, '900 − 456 = 444.');
num(TK, 'sedang', 'Berapa hasil 703 − 358?', 703 - 358, '703 − 358 = 345.');
num(TK, 'sedang', 'Berapa hasil 1.000 − 487?', 1000 - 487, '1.000 − 487 = 513.');
num(TK, 'sedang', 'Berapa hasil 100 − 36 − 25?', 100 - 36 - 25, '100 − 36 = 64, lalu 64 − 25 = 39.');
num(TK, 'sedang', 'Berapa hasil 1.250 + 3.475?', 1250 + 3475, '1.250 + 3.475 = 4.725.');
num(TK, 'sedang', 'Berapa hasil 5.000 − 2.378?', 5000 - 2378, '5.000 − 2.378 = 2.622.');
num(TK, 'sedang', 'Berapa hasil 12.500 + 7.800?', 12500 + 7800, '12.500 + 7.800 = 20.300.');
num(TK, 'sedang', 'Berapa hasil 30.000 − 14.250?', 30000 - 14250, '30.000 − 14.250 = 15.750.');
num(TK, 'sedang', 'Bilangan berapa yang jika ditambah 245 hasilnya 612?', 612 - 245, 'Gunakan kebalikannya: 612 − 245 = 367.');
num(TK, 'sedang', 'Bilangan berapa yang jika dikurangi 138 hasilnya 275?', 275 + 138, 'Gunakan kebalikannya: 275 + 138 = 413.');
num(TK, 'sulit', 'Berapa hasil 2.345 + 1.678?', 2345 + 1678, '2.345 + 1.678 = 4.023.');
num(TK, 'sulit', 'Berapa hasil 4.567 + 2.894?', 4567 + 2894, '4.567 + 2.894 = 7.461.');
num(TK, 'sulit', 'Berapa hasil 6.430 − 2.915?', 6430 - 2915, '6.430 − 2.915 = 3.515.');
num(TK, 'sulit', 'Berapa hasil 8.020 − 3.456?', 8020 - 3456, '8.020 − 3.456 = 4.564.');

// ───────────── 2. Perkalian & Pembagian (20) ─────────────
num(KB, 'mudah', 'Berapa hasil 7 × 8?', 7 * 8, '7 × 8 = 56.');
num(KB, 'mudah', 'Berapa hasil 9 × 6?', 9 * 6, '9 × 6 = 54.');
num(KB, 'mudah', 'Berapa hasil 48 ÷ 6?', 48 / 6, '6 × 8 = 48, jadi 48 ÷ 6 = 8.');
num(KB, 'mudah', 'Berapa hasil 96 ÷ 4?', 96 / 4, '4 × 24 = 96, jadi 96 ÷ 4 = 24.', { s: 2 });
num(KB, 'mudah', 'Berapa hasil 24 × 5?', 24 * 5, '24 × 5 = 120.');
num(KB, 'mudah', 'Berapa hasil 12 × 11?', 12 * 11, '12 × 11 = 132.');
num(KB, 'sedang', 'Berapa hasil 144 ÷ 12?', 144 / 12, '12 × 12 = 144, jadi 144 ÷ 12 = 12.');
num(KB, 'sedang', 'Berapa hasil 360 ÷ 9?', 360 / 9, '9 × 40 = 360, jadi 360 ÷ 9 = 40.');
num(KB, 'sedang', 'Berapa hasil 640 ÷ 8?', 640 / 8, '8 × 80 = 640, jadi 640 ÷ 8 = 80.');
num(KB, 'sedang', 'Berapa hasil 15 × 15?', 15 * 15, '15 × 15 = 225.');
num(KB, 'sedang', 'Berapa hasil 45 × 20?', 45 * 20, '45 × 2 = 90, lalu kalikan 10 menjadi 900.');
num(KB, 'sedang', 'Berapa hasil 35 × 12?', 35 * 12, '35 × 10 = 350 dan 35 × 2 = 70, jumlahnya 420.');
num(KB, 'sedang', 'Berapa hasil 125 × 8?', 125 * 8, '125 × 8 = 1.000.');
num(KB, 'sedang', 'Berapa hasil 250 × 6?', 250 * 6, '250 × 6 = 1.500.');
num(KB, 'sedang', 'Berapa hasil 13 × 14?', 13 * 14, '13 × 14 = 130 + 52 = 182.');
num(KB, 'sedang', 'Berapa hasil 18 × 25?', 18 * 25, '18 × 25 = 450 (karena 25 × 4 = 100, maka 18 × 25 = 4,5 × 100).');
num(KB, 'sulit', 'Berapa hasil 1.200 ÷ 25?', 1200 / 25, '25 × 48 = 1.200, jadi 1.200 ÷ 25 = 48.', { s: 10 });
num(KB, 'sulit', 'Berapa hasil 23 × 17?', 23 * 17, '23 × 17 = 23 × 10 + 23 × 7 = 230 + 161 = 391.');
num(KB, 'sulit', 'Berapa hasil 504 ÷ 7?', 504 / 7, '7 × 72 = 504, jadi 504 ÷ 7 = 72.');
num(KB, 'sulit', 'Berapa hasil 756 ÷ 9?', 756 / 9, '9 × 84 = 756, jadi 756 ÷ 9 = 84.');

// ───────────── 3. Pecahan Dasar (15) ─────────────
str(PC, 'mudah', 'Berapa hasil 1/2 + 1/4?', '3/4', ['2/6', '1/6', '2/4'], 'Samakan penyebut: 2/4 + 1/4 = 3/4.');
str(PC, 'mudah', 'Berapa hasil 3/5 + 1/5?', '4/5', ['4/10', '1/5', '3/10'], 'Penyebut sama, jumlahkan pembilang: 3 + 1 = 4, jadi 4/5.');
str(PC, 'mudah', 'Berapa hasil 2/7 + 3/7?', '5/7', ['5/14', '6/7', '1/7'], 'Penyebut sama, jumlahkan pembilang: 2 + 3 = 5, jadi 5/7.');
str(PC, 'mudah', 'Pecahan manakah yang nilainya paling besar?', '3/4', ['1/2', '2/3', '3/5'], 'Dalam desimal: 3/4 = 0,75; 2/3 ≈ 0,67; 3/5 = 0,6; 1/2 = 0,5. Yang terbesar 3/4.');
str(PC, 'mudah', 'Pecahan manakah yang nilainya paling kecil?', '1/5', ['1/2', '1/3', '1/4'], 'Makin besar penyebut (pembilang sama), makin kecil nilainya. Jadi 1/5 terkecil.');
str(PC, 'sedang', 'Hasil 5/6 − 1/6 dalam bentuk paling sederhana adalah ...', '2/3', ['1/3', '3/4', '5/6'], '5/6 − 1/6 = 4/6. Bagi 2 pembilang dan penyebut: 2/3.');
str(PC, 'sedang', 'Berapa hasil 1/2 + 1/3?', '5/6', ['2/5', '1/5', '2/6'], 'Samakan penyebut jadi 6: 3/6 + 2/6 = 5/6.');
str(PC, 'sedang', 'Berapa hasil 3/4 − 1/2?', '1/4', ['2/2', '1/2', '3/8'], 'Samakan penyebut: 3/4 − 2/4 = 1/4.');
str(PC, 'sedang', 'Pecahan yang senilai dengan 2/3 adalah ...', '4/6', ['3/4', '2/6', '4/9'], 'Kalikan pembilang dan penyebut dengan 2: 2/3 = 4/6.');
str(PC, 'sedang', 'Bentuk paling sederhana dari 6/8 adalah ...', '3/4', ['2/3', '6/4', '1/2'], 'Bagi pembilang dan penyebut dengan 2: 6/8 = 3/4.');
str(PC, 'sedang', 'Berapa hasil 7/8 − 3/8 dalam bentuk paling sederhana?', '1/2', ['1/4', '3/4', '5/8'], '7/8 − 3/8 = 4/8, disederhanakan menjadi 1/2.');
str(PC, 'sedang', 'Pecahan biasa 7/4 jika ditulis sebagai pecahan campuran adalah ...', '1 3/4', ['1 1/4', '2 3/4', '1 1/2'], '7 ÷ 4 = 1 sisa 3, jadi 1 3/4.');
num(PC, 'sedang', 'Berapa 1/4 dari 80?', 80 / 4, '1/4 dari 80 = 80 ÷ 4 = 20.', { s: 5 });
num(PC, 'sedang', 'Berapa 3/5 dari 50?', (3 * 50) / 5, '50 ÷ 5 = 10, lalu 10 × 3 = 30.', { s: 5 });
num(PC, 'sulit', 'Berapa 2/3 dari 24?', (2 * 24) / 3, '24 ÷ 3 = 8, lalu 8 × 2 = 16.', { s: 2 });

// ───────────── 4. Operasi Hitung Campuran (15) ─────────────
num(CP, 'mudah', 'Berapa hasil 5 + 3 × 4?', 5 + 3 * 4, 'Kerjakan perkalian dulu: 3 × 4 = 12, lalu 5 + 12 = 17.', { w: [32, 12, 20] });
num(CP, 'mudah', 'Berapa hasil 20 − 6 ÷ 2?', 20 - 6 / 2, 'Kerjakan pembagian dulu: 6 ÷ 2 = 3, lalu 20 − 3 = 17.', { w: [7, 14, 23] });
num(CP, 'mudah', 'Berapa hasil (8 + 4) × 3?', (8 + 4) * 3, 'Kerjakan yang dalam kurung dulu: 12 × 3 = 36.', { w: [20, 24, 32] });
num(CP, 'sedang', 'Berapa hasil 100 − 4 × 15?', 100 - 4 * 15, 'Perkalian dulu: 4 × 15 = 60, lalu 100 − 60 = 40.', { w: [1440, 90, 160] });
num(CP, 'sedang', 'Berapa hasil 2 + 3 × 4 − 5?', 2 + 3 * 4 - 5, '3 × 4 = 12; 2 + 12 = 14; 14 − 5 = 9.', { w: [15, 7, 11] });
num(CP, 'sedang', 'Berapa hasil 3 × (12 − 7) + 8?', 3 * (12 - 7) + 8, '(12 − 7) = 5; 3 × 5 = 15; 15 + 8 = 23.');
num(CP, 'sedang', 'Berapa hasil 36 ÷ 4 + 5 × 2?', 36 / 4 + 5 * 2, '36 ÷ 4 = 9 dan 5 × 2 = 10, jumlahnya 19.');
num(CP, 'sedang', 'Berapa hasil 18 + 24 ÷ 6 − 7?', 18 + 24 / 6 - 7, '24 ÷ 6 = 4; 18 + 4 = 22; 22 − 7 = 15.');
num(CP, 'sedang', 'Berapa hasil 15 × 4 ÷ 5 + 6?', (15 * 4) / 5 + 6, 'Dari kiri: 15 × 4 = 60; 60 ÷ 5 = 12; 12 + 6 = 18.');
num(CP, 'sedang', 'Berapa hasil (36 + 24) ÷ (2 + 3)?', (36 + 24) / (2 + 3), '(60) ÷ (5) = 12.');
num(CP, 'sulit', 'Berapa hasil 7 × 6 − 12 ÷ 3?', 7 * 6 - 12 / 3, '7 × 6 = 42 dan 12 ÷ 3 = 4, lalu 42 − 4 = 38.');
num(CP, 'sulit', 'Berapa hasil (25 − 5) ÷ 4 + 9?', (25 - 5) / 4 + 9, '(20) ÷ 4 = 5; 5 + 9 = 14.');
num(CP, 'sulit', 'Berapa hasil 50 − 3 × (4 + 6)?', 50 - 3 * (4 + 6), '(4 + 6) = 10; 3 × 10 = 30; 50 − 30 = 20.');
num(CP, 'sulit', 'Berapa hasil 144 ÷ (3 × 4) + 9?', 144 / (3 * 4) + 9, '(3 × 4) = 12; 144 ÷ 12 = 12; 12 + 9 = 21.');
num(CP, 'sulit', 'Berapa hasil 10 × 10 − 7 × 7?', 10 * 10 - 7 * 7, '100 − 49 = 51.');

// ───────────── 5. Bilangan & Nilai Tempat (15) ─────────────
str(NT, 'mudah', 'Pada bilangan 4.768, angka 7 menempati nilai tempat ...', 'Ratusan', ['Puluhan', 'Satuan', 'Ribuan'], 'Dari kanan: 8 satuan, 6 puluhan, 7 ratusan, 4 ribuan.');
num(NT, 'mudah', 'Berapa nilai angka 5 pada bilangan 35.206?', 5000, 'Angka 5 berada di tempat ribuan, nilainya 5.000.', { w: [500, 50, 50000] });
num(NT, 'mudah', 'Bilangan "tiga ribu empat ratus dua puluh lima" ditulis ...', 3425, '3.000 + 400 + 20 + 5 = 3.425.', { w: [3452, 3245, 34025] });
num(NT, 'mudah', 'Berapa hasil 5.000 + 600 + 7?', 5607, '5.000 + 600 + 7 = 5.607.', { w: [5670, 5067, 56007] });
num(NT, 'mudah', 'Angka pada tempat ribuan dalam bilangan 82.540 adalah ...', 2, 'Dari kanan: 0 satuan, 4 puluhan, 5 ratusan, 2 ribuan.', { w: [8, 5, 4] });
num(NT, 'mudah', 'Bilangan yang terdiri dari 6 ribuan, 0 ratusan, 8 puluhan, dan 3 satuan adalah ...', 6083, '6.000 + 0 + 80 + 3 = 6.083.', { w: [6803, 6038, 683] });
num(NT, 'sedang', 'Bilangan 4.768 dibulatkan ke ratusan terdekat menjadi ...', 4800, 'Angka puluhan 6 (≥ 5), jadi ratusan naik: 4.800.', { w: [4700, 4770, 5000] });
num(NT, 'sedang', 'Bilangan 3.456 dibulatkan ke puluhan terdekat menjadi ...', 3460, 'Angka satuan 6 (≥ 5), jadi puluhan naik: 3.460.', { w: [3450, 3400, 3500] });
num(NT, 'sedang', 'Bilangan 12.650 dibulatkan ke ribuan terdekat menjadi ...', 13000, 'Angka ratusan 6 (≥ 5), jadi ribuan naik: 13.000.', { w: [12000, 12700, 12600] });
num(NT, 'sedang', 'Bilangan prima yang lebih dari 20 dan kurang dari 25 adalah ...', 23, 'Di antara 21–24: 21 = 3×7, 22 genap, 24 genap. Hanya 23 yang prima.', { w: [21, 22, 24] });
num(NT, 'sedang', 'Bilangan ganjil terbesar yang terdiri dari 3 angka adalah ...', 999, '999 adalah bilangan 3 angka terbesar dan ganjil.', { w: [998, 997, 991] });
num(NT, 'sulit', 'Bilangan terbesar yang bisa dibuat dari angka 3, 9, 1, 5 (tiap angka sekali) adalah ...', 9531, 'Urutkan angka dari terbesar: 9, 5, 3, 1 → 9.531.', { w: [9135, 9513, 1359] });
num(NT, 'sulit', 'Bilangan 4 angka terkecil dari angka 4, 0, 7, 2 (tiap angka sekali, tidak diawali 0) adalah ...', 2047, 'Angka depan terkecil bukan nol adalah 2, lalu 0, 4, 7 → 2.047.', { w: [2074, 2407, 2470] });
str(NT, 'sulit', 'Pada bilangan 81.240, angka 8 menempati nilai tempat ...', 'Puluh ribuan', ['Ribuan', 'Ratusan', 'Ratus ribuan'], 'Dari kanan: 0 satuan, 4 puluhan, 2 ratusan, 1 ribuan, 8 puluh ribuan.');
str(NT, 'sulit', 'Bilangan manakah yang paling besar?', '5.432', ['5.423', '5.342', '5.243'], 'Bandingkan dari angka paling kiri: ribuan sama (5), ratusan 4 > 3 > 2; lalu puluhan 3 > 2. Jadi 5.432.');

// ───────────── 6. Soal Cerita (15) ─────────────
num(CR, 'mudah', 'Ani punya 45 kelereng. Budi memberinya 28 kelereng lagi. Berapa kelereng Ani sekarang?', 45 + 28, '45 + 28 = 73 kelereng.');
num(CR, 'mudah', 'Sebuah toko punya 120 buku. Sebanyak 75 buku terjual. Berapa buku yang tersisa?', 120 - 75, '120 − 75 = 45 buku.');
num(CR, 'mudah', 'Ada 8 kotak pensil. Setiap kotak berisi 12 pensil. Berapa banyak pensil seluruhnya?', 8 * 12, '8 × 12 = 96 pensil.');
num(CR, 'mudah', 'Ibu membagikan 144 permen sama banyak kepada 12 anak. Berapa permen yang diterima tiap anak?', 144 / 12, '144 ÷ 12 = 12 permen.');
num(CR, 'sedang', 'Ibu membeli 3 kg apel. Harga 1 kg apel Rp18.000. Berapa uang yang harus dibayar Ibu?', 3 * 18000, '3 × 18.000 = Rp54.000.', { f: rp, s: 1000 });
num(CR, 'sedang', 'Rina membawa uang Rp50.000 dan berbelanja Rp37.500. Berapa sisa uang Rina?', 50000 - 37500, '50.000 − 37.500 = Rp12.500.', { f: rp, w: [13500, 12000, 87500] });
num(CR, 'sedang', 'Di dalam bus ada 40 penumpang. Di halte, 15 orang turun dan 22 orang naik. Berapa penumpang sekarang?', 40 - 15 + 22, '40 − 15 = 25; 25 + 22 = 47 penumpang.');
num(CR, 'sedang', 'Doni membaca 25 halaman buku setiap hari selama 5 hari. Berapa halaman yang dibaca Doni?', 5 * 25, '5 × 25 = 125 halaman.');
num(CR, 'sedang', 'Sebuah aula memiliki 240 kursi yang disusun dalam 8 baris sama banyak. Berapa kursi tiap baris?', 240 / 8, '240 ÷ 8 = 30 kursi.');
num(CR, 'sedang', 'Pak Tani memanen 350 mangga pada pagi hari dan 275 mangga pada sore hari. Berapa mangga yang dipanen seluruhnya?', 350 + 275, '350 + 275 = 625 mangga.');
num(CR, 'sedang', 'Sebuah kereta melaju dengan kecepatan 60 km/jam selama 3 jam. Berapa jarak yang ditempuh?', 60 * 3, 'Jarak = kecepatan × waktu = 60 × 3 = 180 km.');
num(CR, 'sedang', 'Harga satu buku tulis Rp4.500. Berapa harga 6 buku tulis?', 6 * 4500, '6 × 4.500 = Rp27.000.', { f: rp, w: [24000, 26500, 28000] });
num(CR, 'sedang', 'Dua lusin pensil dibagikan sama rata kepada 6 anak. Berapa pensil yang diterima tiap anak?', (2 * 12) / 6, '1 lusin = 12, jadi 2 lusin = 24. Lalu 24 ÷ 6 = 4 pensil.');
num(CR, 'sulit', 'Dina membaca 1/4 bagian dari buku setebal 120 halaman. Berapa halaman yang sudah dibaca?', 120 / 4, '1/4 × 120 = 120 ÷ 4 = 30 halaman.', { s: 5 });
num(CR, 'sulit', 'Seutas tali panjangnya 3 meter, lalu dipotong 85 cm. Berapa cm panjang tali yang tersisa?', 300 - 85, '3 meter = 300 cm. Sisa = 300 − 85 = 215 cm.');

// ───────────── Hasil akhir ─────────────
const catOrder = Object.keys(CATEGORIES);
export const QUESTIONS = list.map((q, i) => {
  // Letakkan jawaban benar di posisi yang bervariasi; server tetap mengacak lagi tiap permainan.
  const opts = [...q.options];
  const correctIdx = opts.indexOf(q.answer);
  const target = i % 4;
  [opts[correctIdx], opts[target]] = [opts[target], opts[correctIdx]];
  return {
    id: i + 1,
    category: q.cat,
    difficulty: q.diff,
    text: q.text,
    options: opts,
    correct_index: target,
    explanation: q.explanation,
  };
});
export { catOrder };
