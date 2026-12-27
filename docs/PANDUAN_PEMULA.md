# Panduan Pemula KalQA

KalQA adalah asisten QA yang tampil di panel samping browser, di samping website yang sedang kamu uji. KalQA membantu:

- menemukan kolom form, tombol, dan link di halaman;
- mengisi form dengan data benar, data salah, dan data batas;
- mengklik tombol dengan pengaman;
- memeriksa hasil secara otomatis;
- mengecek tampilan ukuran HP, tablet, dan desktop;
- mengambil screenshot dan merekam video bukti;
- membuat laporan bug/test yang bisa dibagikan.

Kamu **tidak perlu coding**, Node.js, npm, Git, atau terminal untuk memakai KalQA.

## Install tanpa coding

1. Download `kalqa-v0.1.4.zip` dari [GitHub Release terbaru](https://github.com/Its-Kal/kalqa-web-extension/releases/latest).
2. Extract/unzip file itu sampai ada folder yang langsung berisi `manifest.json`.
3. Buka halaman ekstensi:
   - Chrome: `chrome://extensions`
   - Brave: `brave://extensions`
   - Edge: `edge://extensions`
4. Nyalakan **Developer mode** / **Mode developer**.
5. Klik **Load unpacked** / **Muat yang belum dibuka**.
6. Pilih folder hasil extract yang langsung berisi `manifest.json`.
7. Pin ikon KalQA dari menu ekstensi/puzzle di toolbar browser.

Jangan hapus atau pindahkan folder hasil extract, karena browser memuat KalQA dari folder itu.

## Alur pengujian step by step

### 1. Buka website yang mau diuji

Buka website seperti biasa. Pastikan tab website itu aktif, lalu klik ikon **KalQA** di toolbar. Panel KalQA akan terbuka di samping.

Tab **Panduan** adalah halaman awal. Baca langkahnya, atau langsung klik **Mulai: Scan halaman ini**.

### 2. Klik Scan page

**Scan page** artinya KalQA membaca halaman yang sedang terbuka. Hasilnya contoh:

```text
5 fields · 51 actions · 15 audit issues · viewport 1155×900
```

Artinya:

- **5 fields**: ada 5 kolom isian/form yang terdeteksi.
- **51 actions**: ada 51 tombol/link yang bisa diklik.
- **15 audit issues**: ada 15 dugaan masalah cepat yang perlu diperiksa, misalnya gambar rusak, link kosong, atau tombol tanpa nama yang jelas.
- **viewport 1155×900**: ukuran area website yang sedang terlihat di browser kamu.

Audit issue adalah *dugaan awal*, bukan vonis final. Tetap lihat konteksnya sebelum melaporkan sebagai bug.

### 3. Uji form di tab Test

Kalau halaman punya form, KalQA menampilkan field yang terlihat. Ada tiga tombol utama:

- **Positive**: mengisi data yang benar. Contoh email valid, nomor HP valid, umur dalam batas. Tujuannya memastikan alur normal berhasil.
- **Negative**: mengisi data yang salah. Contoh email tanpa `@`, password terlalu pendek, kolom wajib dikosongkan. Tujuannya memastikan website menolak dengan pesan validasi yang jelas dan tidak error/crash.
- **Boundary**: mengisi nilai batas. Contoh umur minimum/maksimum atau teks tepat di batas panjang. Tujuannya mencari bug di tepi aturan.

Urutan yang disarankan:

1. Klik **Negative**, lalu coba submit. Website seharusnya menolak dan memberi pesan yang jelas.
2. Klik **Positive**, lalu submit. Alur seharusnya berhasil.
3. Klik **Boundary** untuk mengecek batas aturan.

Kalau hasil scan menunjukkan field ada tetapi tidak terlihat, field itu mungkin berada di bagian bawah halaman, footer, atau popup/modal. Scroll ke form-nya atau buka popup-nya, lalu klik **Scan page** lagi.

### 4. Klik tombol dengan Safe Mode

Di bagian **Click actions & element picker**, kamu bisa:

- memilih tombol/link dari daftar lalu mengkliknya lewat KalQA;
- klik **Pick element**, lalu klik elemen apa pun di website untuk memilihnya secara visual.

**Safe Mode** adalah pengaman. Sebelum submit atau tombol berbahaya seperti hapus, bayar, checkout, transfer, dan logout, KalQA akan meminta konfirmasi dulu. Biarkan Safe Mode menyala, terutama di website produksi.

### 5. Jalankan Flow test otomatis

Daftar tombol/link bisa sangat banyak. KalQA mengelompokkannya menjadi Navigasi header, Konten & CTA, Kartu berulang, Carousel, Form & modal, dan Footer.

Di bagian **Flow test otomatis**, KalQA juga membuat test case flow dari hasil scan, misalnya:

- **Flow Navigasi Header**: klik menu utama satu per satu.
- **Flow CTA & Konten**: klik tombol ajakan utama; link eksternal/WhatsApp dilewati.
- **Flow Carousel**: Next, Next, Previous.
- **Flow Form / Modal**: buka form, scan, isi Negative, lalu Positive tanpa submit.
- **Flow Footer**: klik link footer; placeholder/eksternal dilewati.

Klik **Run flow** sekali, KalQA menjalankan langkahnya berurutan, scan ulang tiap langkah, lalu menyimpan hasilnya sebagai test case di tab Report.

### 6. Periksa hasil dengan Assertion

**Assertion** adalah pemeriksaan otomatis: kamu menentukan hasil yang diharapkan, KalQA mengecek apakah hasil itu benar-benar terjadi.

Contoh assertion:

- pesan validasi muncul;
- teks tertentu ada di halaman;
- URL mengandung kata tertentu;
- elemen terlihat/tersembunyi;
- nilai field sama dengan yang diharapkan.

Hasil assertion masuk ke laporan sebagai test case Passed/Failed beserta expected vs actual.

### 7. Rekam urutan aksi untuk regression

**Record actions** merekam klik dan ketikanmu di halaman. **Replay** memutar ulang urutan yang sama.

Fungsinya untuk regression testing: setelah bug diperbaiki developer, kamu bisa mengulang langkah yang sama untuk memastikan bug benar-benar hilang dan alur lain tidak rusak.

Password disamarkan dalam rekaman aksi dan tidak diputar ulang sebagai kredensial asli.

### 8. Cek tampilan HP/desktop di tab Responsive

Tab **Responsive** mensimulasikan ukuran layar, misalnya:

- Mobile S 320×568
- iPhone 390×844
- Tablet 768×1024
- Laptop 1280×800
- Full HD 1920×1080

Pilih ukuran yang mau dicek, lalu klik **Run responsive checks**. KalQA akan:

- mengubah ukuran viewport website;
- mengecek apakah konten melebar keluar layar (horizontal overflow);
- mencari gambar rusak;
- mencari tombol/link yang terlalu kecil untuk disentuh;
- mengambil screenshot tiap ukuran.

Hasil **Failed** berarti ada masalah pada ukuran itu. Buka detailnya untuk melihat penyebab dan screenshot-nya. Contoh: `0 passed, 4 failed` berarti 4 ukuran layar yang dipilih semuanya punya masalah yang perlu diperiksa.

### 9. Simpan bukti di tab Evidence

Tab **Evidence** adalah tempat bukti pengujian:

- **Screenshot**: foto tampilan website saat ini.
- **Screenshot element**: foto satu elemen yang dipilih.
- **Record tab**: rekam tab website sebagai video WebM.
- **Bug marker**: tandai waktu saat bug muncul di dalam rekaman.

Alur yang disarankan saat menemukan bug:

1. Klik **Record tab**.
2. Ulangi langkah sampai bug muncul.
3. Klik **Bug marker**.
4. Klik **Stop & save**.
5. Download WebM sebagai bukti untuk developer.

Recording hanya merekam tab aktif setelah kamu menekan Record, dan videonya tersimpan lokal di browser sampai kamu download.

### 10. Buat laporan di tab Report

Setelah pengujian selesai, buka tab **Report** dan export:

- **HTML**: laporan visual yang enak dibagikan/dibuka di browser.
- **Markdown**: siap ditempel ke GitHub Issue.
- **JSON**: data lengkap untuk diolah lagi.
- **CSV**: tabel test case untuk spreadsheet.

Laporan berisi ringkasan, test case, langkah, data uji yang disamarkan, expected vs actual, hasil responsive, audit issues, timeline, bug marker, dan metadata bukti.

## Contoh membaca hasil

Misalnya KalQA menampilkan:

```text
5 fields · 51 actions · 15 audit issues
Responsive check complete: 0 passed, 4 failed.
No visible fields yet.
```

Cara membacanya:

1. Halaman berhasil di-scan: ada form, banyak tombol/link, dan 15 dugaan masalah audit.
2. Empat ukuran layar responsive gagal; buka tab Responsive untuk melihat screenshot dan penyebab tiap ukuran.
3. Field belum terlihat di layar saat ini; scroll ke bagian form atau buka modalnya, lalu Scan page lagi sebelum memakai Positive/Negative.

## Keamanan

- Data halaman diproses lokal di browser; KalQA tidak mengirim data uji, screenshot, atau rekaman ke server.
- Password, token, OTP, CVV, dan nilai sensitif sejenis disamarkan di laporan.
- KalQA tidak membypass CAPTCHA, OTP, pembayaran, atau login pihak ketiga.
- Tetap hati-hati saat menguji website produksi: jangan submit data asli, jangan klik tombol hapus/bayar/transfer tanpa izin, dan biarkan Safe Mode menyala.
