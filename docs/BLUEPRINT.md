# KalQA — Web QA Assistant

Blueprint proyek portofolio GitHub untuk Alyasa Pradipta Haikal (Its-Kal), disusun 27 Desember 2026.

## Konsep

Chrome Extension (Manifest V3) yang membantu QA manual/semi-otomatis menguji website langsung dari tab aktif: membuat dan menjalankan test case positif/negatif, mengisi form, memeriksa responsive layout, merekam sesi, mengambil screenshot, lalu menghasilkan laporan bug/test yang rapi.

Nama repo yang disarankan: `kalqa-web-extension`

## Masalah yang diselesaikan

QA manual sering menghabiskan waktu untuk pekerjaan berulang: mengisi form yang sama, mencoba input valid/invalid, mengganti ukuran layar, mengambil bukti screenshot/video, lalu menyusun laporan. KalQA menggabungkan alur itu dalam satu side panel.

## Fitur inti

### 1. Element Picker & Action Recorder
- Pilih elemen langsung di halaman (button, link, input, select, textarea, checkbox, radio).
- Rekam aksi: click, double click, input, select, check/uncheck, scroll, navigasi, tunggu elemen.
- Simpan selector berlapis: `data-testid`, id, name, aria-label, role + teks, lalu CSS selector sebagai fallback.
- Putar ulang (replay) rangkaian aksi sebagai test case.

### 2. Positive & Negative Form Testing
- Deteksi form dan field secara otomatis.
- Generator data positif: nama, email valid, nomor telepon Indonesia, tanggal, angka dalam range, teks normal.
- Generator data negatif: kosong, spasi saja, email tanpa `@`, format tanggal salah, angka di bawah minimum/di atas maksimum, teks terlalu pendek/panjang, karakter spesial, emoji, input sangat panjang.
- Boundary Value Analysis dari atribut `min`, `max`, `minlength`, `maxlength`, `required`, `pattern`, dan `type`.
- Mode aman: tidak submit otomatis untuk pembayaran, hapus data, logout, atau aksi destruktif; wajib konfirmasi pengguna.
- Password, token, dan data sensitif tidak ditulis ke laporan.

### 3. Assertion / Expected Result
- URL berubah atau mengandung teks tertentu.
- Elemen muncul, hilang, aktif, nonaktif, atau berisi teks tertentu.
- Pesan validasi/error muncul.
- Nilai field sesuai.
- Judul halaman sesuai.
- Status test: Passed, Failed, Blocked, Skipped.

### 4. Responsive Checker
Preset viewport:
- 320×568 — Mobile S
- 375×667 — Mobile M
- 390×844 — iPhone modern
- 425×915 — Mobile L
- 768×1024 — Tablet
- 1024×768 — Laptop kecil
- 1280×800 — Laptop
- 1440×900 — Desktop
- 1920×1080 — Full HD

Pemeriksaan otomatis:
- Horizontal overflow.
- Elemen keluar viewport.
- Teks terpotong.
- Gambar rusak / `naturalWidth = 0`.
- Target sentuh terlalu kecil di mobile.
- Screenshot tiap breakpoint.
- Catatan layout manual per breakpoint.

Implementasi responsive memakai `chrome.debugger` + Chrome DevTools Protocol `Emulation.setDeviceMetricsOverride`, lalu override selalu dibersihkan setelah selesai.

### 5. Quick Page Audit
- Console error/warning.
- Request gagal / status HTTP 4xx–5xx (tahap lanjutan via CDP Network).
- Link kosong (`href="#"`, `javascript:void(0)`).
- Gambar tanpa `alt`.
- Input tanpa label.
- Button/link tanpa nama aksesibel.
- Heading tidak berurutan.
- Meta title/description kosong.
- Elemen interaktif yang tidak terlihat tetapi masih bisa difokuskan (tahap lanjutan).

### 6. Screenshot & Recording
- Screenshot viewport aktif.
- Screenshot elemen terpilih.
- Screenshot tiap breakpoint responsive.
- Rekam tab aktif menjadi WebM memakai `chrome.tabCapture`, offscreen document, dan `MediaRecorder`.
- Timeline aksi tersinkron dengan waktu recording.
- Marker bug saat recording: tekan tombol/shortcut untuk menandai detik kejadian.
- Download video dan screenshot sebagai evidence.

### 7. Test Report & Bug Report
Export:
- HTML report (utama, enak dibagikan).
- Markdown (siap ditempel ke GitHub Issue).
- JSON (data mentah test run).
- CSV (daftar test case/hasil).

Isi laporan:
- Nama proyek, URL, tanggal/waktu, browser, OS, viewport.
- Ringkasan Passed/Failed/Blocked/Skipped.
- Test case: ID, judul, tipe Positive/Negative/Responsive/Regression, pre-condition, steps, test data, expected result, actual result, status.
- Bug: judul, severity (Critical/High/Medium/Low), priority, steps to reproduce, expected vs actual, screenshot/video timestamp, console/network error.
- Riwayat test run untuk regression testing.

## Arsitektur

- Manifest V3.
- Side Panel UI: React + TypeScript + Vite, atau vanilla TypeScript agar ringan. Rekomendasi portofolio: React + TypeScript + Tailwind CSS.
- Content script: element picker, DOM scan, action recorder, form filler, assertion, responsive DOM checks.
- Service worker: koordinasi tab, screenshot, debugger/CDP, download, storage.
- Offscreen document: `MediaRecorder` untuk recording tab.
- Storage: `chrome.storage.local` untuk test case, test run, dan pengaturan; IndexedDB untuk screenshot/video besar.
- Testing proyek: Vitest untuk unit test generator/assertion, Playwright untuk E2E extension dan demo page.
- Demo page lokal berisi form login/register/checkout sederhana dengan bug yang sengaja dibuat agar fitur KalQA mudah didemokan.

## Permission yang dibutuhkan

- `activeTab` — akses tab saat pengguna mengaktifkan extension.
- `scripting` — inject content script.
- `sidePanel` — UI utama.
- `storage` — simpan test case dan hasil.
- `downloads` — unduh laporan/video/screenshot.
- `tabCapture` — recording tab.
- `offscreen` — menjalankan MediaRecorder di MV3.
- `debugger` — emulasi viewport, screenshot CDP, console/network tahap lanjutan.
- Host permission diminta seperlunya/opsional agar tidak terasa invasif.

Catatan: permission `debugger` dan `tabCapture` sensitif. README harus menjelaskan alasan tiap permission dan menegaskan data diproses lokal, tidak dikirim ke server.

## Roadmap

### MVP v0.1 — layak portofolio
1. Side panel KalQA.
2. Scan form/field di halaman aktif.
3. Isi data positif dan negatif.
4. Klik elemen terpilih / tombol submit setelah konfirmasi.
5. Assertion dasar: teks, URL, elemen terlihat, pesan error.
6. Responsive preset + screenshot + deteksi horizontal overflow.
7. Screenshot manual.
8. Recording tab WebM.
9. Simpan test case dan hasil run.
10. Export laporan HTML, Markdown, dan JSON.
11. Demo page + README + screenshot/GIF demo.

### v0.2
- Action recorder dan replay penuh.
- Console/network log.
- Quick audit accessibility/SEO/link/gambar.
- Template test case login, register, search, checkout, CRUD.
- Import/export test suite JSON.

### v1.0
- Visual comparison antar-screenshot.
- Integrasi GitHub Issues.
- Export Playwright test code dari rekaman aksi.
- Firefox compatibility bila API memungkinkan.
- Publish Chrome Web Store (opsional).

## Struktur repo

```text
kalqa-web-extension/
├── public/
│   └── icons/
├── src/
│   ├── background/
│   ├── content/
│   ├── sidepanel/
│   ├── offscreen/
│   ├── lib/
│   │   ├── assertions/
│   │   ├── generators/
│   │   ├── report/
│   │   ├── responsive/
│   │   └── storage/
│   └── types/
├── demo/
├── tests/
├── docs/
│   ├── ARCHITECTURE.md
│   ├── PERMISSIONS.md
│   └── TESTING_GUIDE.md
├── manifest.json
├── README.md
└── package.json
```

## Nilai portofolio

Proyek ini menunjukkan gabungan skill yang relevan dengan profil Alyasa:
- Web development: TypeScript, React, DOM, browser API.
- QA/testing: test case design, positive/negative testing, BVA, regression, bug report.
- IT support/troubleshooting: evidence, environment, langkah reproduksi.
- Automation: action replay, generator data, export laporan.
- Security awareness: safe mode, masking data sensitif, permission minimal.

## Batasan jujur

- Extension tidak bisa menguji halaman internal Chrome (`chrome://`) dan sebagian halaman Chrome Web Store.
- CAPTCHA, OTP, pembayaran nyata, dan login pihak ketiga tidak boleh dibypass.
- Iframe lintas origin dan shadow DOM tertutup bisa membatasi picker/assertion.
- Responsive emulation bukan pengganti pengujian perangkat fisik.
- Recording hanya tab yang diaktifkan pengguna dan harus selalu atas izin pengguna.
