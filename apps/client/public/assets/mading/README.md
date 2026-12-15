# Mading (iklan / pengumuman)

Ada 10 slot foto. Cara mengisi:

1. Taruh foto Anda (jpg, png, webp, gif, atau avif) di folder ini.
2. Buka `mading.json`, lalu di slot yang Anda mau isi `"file"` dengan nama berkas (hanya nama berkas, tanpa folder atau alamat internet),
   dan opsional `"title"` (judul) serta `"caption"` (keterangan). Urutan = nomor slot 1–10.

```json
{ "file": "promo-ramadhan.jpg", "title": "Promo Ramadhan", "caption": "Diskon 20% sampai akhir bulan", "link": "https://contoh.com/promo" }
```

`"link"` (opsional) adalah alamat tujuan. Di Demo Mading, foto yang punya link menampilkan tombol **▶ Putar · namasitus.com**;
ditekan (atau fotonya diketuk) akan membuka link itu di tab baru. Hanya alamat `https://` atau `http://` yang diterima; kosongkan bila tidak ada.

Slot yang `"file"`-nya kosong menampilkan tulisan "Foto belum diisi". Gunakan foto yang Anda berhak menayangkannya.
Saran ukuran: lebar 1280 px atau kurang, di bawah 500 KB per foto, supaya cepat dimuat di HP.