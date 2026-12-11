# Musik

Game tidak membawa lagu apa pun dan tidak mengunduhnya. Anda memasukkan sendiri berkas yang Anda punya haknya.

1. Taruh berkas di folder album (`muhammad-al-muqit/`, `ahmed-bukhatir/`, `maher-zain/`).
2. Daftarkan di `playlist.json`, contoh:

```json
{ "id": "maher-zain", "title": "Maher Zain", "folder": "maher-zain",
  "tracks": [ { "title": "Judul lagu", "file": "lagu1.mp3" } ] }
```

`file` hanya nama berkas (tanpa folder / alamat internet). Musik selalu mulai MATI; pemain memilih album lewat menu Suara.
