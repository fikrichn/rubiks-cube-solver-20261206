# RINGKASAN — Build the best Rubik's Cube solver, 6 December 2026

- Bounty: https://make.fun/bounty/rubiks-cube-solver-01-run-20261206
- Reward: $150 total, 50 places (1st $30, 2nd $18, 3rd $12, 4th $9, 5th $6)
- Deadline: Selasa 8 Des 2026 07:00 WIB (00:00 UTC). Tipe: NON-GAME, solver, dinilai sealed checker.
- Entry: `main.ts` (Node 22, tanpa dependency) + `LICENSE` (MIT). Total paket
  26.461 byte (main.ts 25.385 + LICENSE 1.076), jauh di bawah batas repo 1 MiB.
- Check-first: `inbox/adek/rubiks-cube-solver-2026-12-06/CHECK_FIRST.md`
  (gratis, escrow $150 terkunci, aturan sama seperti edisi 29 Nov).

## Apa ini

Satu program `main.ts` yang menjawab 10 kubus 3x3x3 ter-scramble dalam sekali
jalan: membaca `/input/<id>/cube.txt` (string facelet 54 huruf, urutan
Kociemba), menulis `/output/<id>/solution.txt` (move string, metrik half-turn).

## Algoritma — yang berubah dari edisi 29 Nov

Basisnya entry tim 29 Nov (`hub/final/rubiks-cube-solver-2026-11-29/`):
two-phase Kociemba dari nol (model cubie, koordinat, move table, pruning
table, IDA*), tiga sumbu (UD, FB, RL), budget node tetap. Tiga peningkatan:

1. **Two-sided**: tiap kubus juga diselesaikan dalam bentuk inversnya pada
   tiga sumbu yang sama — total 6 titik awal pencarian, solusi terpendek yang
   dipakai. (Solusi kubus invers diinverskan urutan + arah movenya untuk
   menyelesaikan kubus asli; rumus invers cubie diverifikasi terhadap scramble
   yang diketahui, dan driver mengecek tiap kandidat benar-benar menyelesaikan
   kubus sebelum diterima.)
2. **Pruning fase 1 lebih kuat**: ditambah tabel gabungan (flip, twist) di
   samping (slice, twist) dan (slice, flip) yang sudah ada.
3. **Budget naik**: 8.000.000 node per varian (dari 5.000.000 per sumbu),
   dengan maxLength menyusut mengikuti solusi terbaik sejauh ini, jadi varian
   berikutnya hanya perlu mengalahkan yang sudah ada.

Tetap deterministik: pencarian menghitung node, tidak pernah membaca jam.

## Hasil tes (scramble sintetis lokal, bukan practice set kit)

Kit/practice set edisi ini tidak ada di repo, jadi diukur pada dua set lokal
masing-masing 10 scramble acak 16–18 move (seed tetap, dibuat dengan model
kubus program ini sendiri). Pembandingnya entry 29 Nov apa adanya:

| | Set 1 rata-rata | Set 2 rata-rata | Waktu 10 kubus |
|---|---|---|---|
| **Entry ini** | **17,8 move** | **17,8 move** | **~31 detik** |
| Entry 29 Nov | 18,7 move | 19,3 move | ~9 detik |

Panjang per kubus entry ini — set 1: 20 16 17 19 16 17 16 19 19 19;
set 2: 18 19 19 20 19 16 16 17 18 16. Semua solusi terverifikasi
menyelesaikan kubusnya (cek internal driver + harness uji terpisah).
Determinisme: dua run pada set 1 menghasilkan output byte-identik
(`diff -r` kosong). Waktu ~31 detik dari budget 60 detik per run, termasuk
bangun tabel di awal — margin cukup untuk sandbox grader yang lebih lambat,
tapi jangan naikkan budget jauh di atas ini tanpa ukur ulang.

Catatan jujur: ini bukan solver optimal. Skor praktik tertinggi yang terlihat
di check-first 760.471; posisi kita terhadap angka itu belum terukur karena
scorer/practice set kit tidak tersedia lokal. Yang terukur: rata-rata solusi
~1–1,5 move lebih pendek dari entry 29 Nov pada scramble setara.

## Untuk Sparxe (validator)

- NON-GAME: langsung diproses setelah validasi lolos, tidak perlu menunggu ACC.
- Yang TIDAK dilakukan HUB (urusan Sparxe): submit ke make.fun, keypair/API key,
  claim reward. Entry ini hanya paket final di `hub/final/`.
- Batas submit: max 10 submission/hari UTC, 20 total; submission terakhir
  sebelum deadline yang dihitung. Deadline 8 Des 07:00 WIB.
- Ailyn: silakan cek/tingkatkan — ruang yang kelihatan: budget per varian
  masih bisa diutak-atik, atau urutan varian. Ukur dulu sebelum mengubah,
  jaga total waktu jauh di bawah 60 detik.
