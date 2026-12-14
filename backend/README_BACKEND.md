# Panduan Upgrade Backend Google Apps Script (`Kode.gs` V2)

File `backend/Kode.gs` adalah versi aman terbaru dari backend Google Apps Script untuk **KUIN PARK RANGERS Match Hub**.

## Keunggulan Versi V2
1. **Validasi PIN di Server:** PIN Super Admin & Admin disimpan di `Script Properties` Google Apps Script dan **tidak pernah dikirim** ke browser pada respon publik (`action=state`).
2. **Token Sesi HMAC-SHA256 (12 Jam):** Setiap penyimpanan data (`saveState`) dan perubahan PIN (`updatePins`) diverifikasi token-nya di server.
3. **Pembatasan Hak Akses Server-Side:** Role `admin` hanya diizinkan memperbarui statistik pertandingan (`goals`, `assists`, `saves`, `ownGoals`, `yellowCards`, `redCards`, `played`), sehingga tidak bisa memodifikasi Master Pemain, Tim, atau Kas secara tidak sah.
4. **Kompatibel Penuh:** Jika Anda belum sempat meng-upgrade `Kode.gs`, frontend tetap berjalan normal dengan mode kompatibilitas lama.

## Cara Memasang di Google Sheets Anda
1. Buka Google Spreadsheet yang dipakai KUIN PARK RANGERS.
2. Klik menu **Extensions → Apps Script**.
3. Ganti isi file `Kode.gs` dengan seluruh kode dari `backend/Kode.gs`.
4. Klik **Deploy → Manage deployments → Edit (ikon pensil) → Version: New version → Deploy** (pastikan *Execute as: Me* dan *Who has access: Anyone*).
5. (Opsional) Untuk mengatur PIN awal langsung di server: buka **Project Settings (ikon gerigi) → Script Properties**, lalu atur `KPR_PIN_SUPER_ADMIN` dan `KPR_PIN_ADMIN`. Default-nya adalah `9999` dan `1234`.
