# Jadwalin — 24/7 Email & Telegram Real-Time Agenda Monitor

**Jadwalin** adalah aplikasi web full-stack mobile-first (PWA) untuk memantau notifikasi **Gmail** dan **Telegram** secara 24/7, memfilter pesan penting secara real-time, merangkum agenda **meeting, interview kerja, dan tes online** secara otomatis setiap pukul **21:00**, mengekspor catatan ke **PDF**, mengirimkan **Push Notification**, serta melakukan sinkronisasi langsung ke **Google Calendar**.

---

## Arsitektur & Struktur Modul

```text
├── server.ts                      # Entry point Express + WebSocket + Vite middleware
├── server/
│   ├── authMiddleware.ts          # Verifikasi Firebase ID token pada API terlindungi
│   ├── geminiService.ts           # Klasifikasi pesan & ekstraksi jadwal terstruktur (Gemini API)
│   ├── pushService.ts             # Pengiriman pengingat real-time via WebSocket & Bot Telegram (tanpa VAPID)
│   ├── realtimeHub.ts             # Server WebSocket (/ws) terautentikasi per pengguna
│   ├── scheduler.ts               # Penjadwal 24/7 untuk pemicu catatan otomatis pukul 21:00
│   └── telegramService.ts         # Telegram Bot polling 24/7, webhook langsung & ingest terautentikasi
├── src/
│   ├── App.tsx                    # Orkestrasi dashboard, autentikasi, real-time stream & modal konfirmasi
│   ├── index.css                  # Konfigurasi Tailwind CSS v4, tipografi, & gaya Google Sign-In
│   ├── types/
│   │   └── monitoring.ts          # Kontrak tipe TypeScript sinkron dengan firebase-blueprint.json
│   ├── services/
│   │   ├── firebase.ts            # Inisialisasi Firebase Auth (Workspace OAuth), Firestore & error handler
│   │   ├── firestoreRepo.ts       # Operasi CRUD tervalidasi & real-time listener terikat (limit)
│   │   ├── workspaceApi.ts        # Integrasi REST API Gmail (readonly) & Google Calendar (events)
│   │   ├── pushClient.ts          # Registrasi Service Worker PushManager & pengingat lokal
│   │   └── pdfExport.ts           # Generator PDF terstruktur (jsPDF) untuk catatan jadwal 21:00
│   ├── hooks/
│   │   ├── usePWAInstall.ts       # Deteksi instalasi PWA (Chromium & panduan iOS Safari)
│   │   ├── useOnlineStatus.ts     # Pemantauan status konektivitas offline/online
│   │   └── useRealtimeSocket.ts   # Koneksi WebSocket dengan auto-reconnect
│   └── components/
│       ├── AuthLanding.tsx        # Halaman masuk dengan tombol resmi Sign in with Google
│       ├── MonitorFeed.tsx        # Stream notifikasi Gmail & Telegram real-time + pencarian & filter
│       ├── AgendaBoard.tsx        # Daftar agenda terekstrak + sinkronisasi Google Calendar berkonfirmasi
│       ├── DigestPanel.tsx        # Pratinjau catatan jadwal otomatis 21:00 & unduh PDF
│       ├── RulesManager.tsx       # Manajemen aturan kata kunci, push notification, & pesan Telegram
│       ├── ConfirmModal.tsx       # Dialog konfirmasi eksplisit sebelum mutasi Google Calendar/hapus data
│       ├── PWAInstallButton.tsx   # Tombol pasang aplikasi & indikator offline
│       └── ErrorBoundary.tsx      # Penanganan error React & Firestore terstruktur
├── firebase-blueprint.json        # Skema entitas & jalur koleksi Firestore
├── firestore.rules                # Aturan keamanan Firestore (owner-only & validasi skema ketat)
└── public/                        # Aset ikon SVG & PNG untuk instalasi PWA mobile/desktop
```

---

## Fitur Utama

1. **Login Google Workspace & Integrasi Gmail / Calendar**
   - Masuk menggunakan akun Google melalui Firebase Authentication (`signInWithPopup`).
   - Meminta izin minimal (`gmail.readonly` dan `calendar.events`) dengan token akses disimpan hanya di memori sesi (tidak di `localStorage`).
2. **Pemantauan Real-Time 24/7 (Email + Telegram Tanpa Verifikasi Rumit)**
   - Pemindaian Gmail berkala dan pemantauan **Telegram Bot** (`getUpdates` 24/7 otomatis atau webhook langsung `/api/webhooks/telegram` tanpa challenge verifikasi Meta).
   - Pengiriman event instan dari server ke dashboard mobile melalui WebSocket (`/ws`).
3. **Filter Cerdas & Ekstraksi Jadwal Pelamar Kerja**
   - Aturan kata kunci kustom (`interview`, `psikotes`, `online test`, `hackerrank`, `zoom`, dll.).
   - Ekstraksi otomatis judul acara, perusahaan/host, waktu mulai & selesai, serta tautan pertemuan/tes.
4. **Catatan Otomatis Pukul 21:00 & Ekspor PDF Rapi**
   - Penjadwal server (`server/scheduler.ts`) memicu pembuatan rekap harian setiap jam 21:00 sesuai zona waktu pengguna.
   - Ekspor PDF A4 bersih dan mudah dibaca menggunakan `jsPDF` (`src/services/pdfExport.ts`).
5. **Sinkronisasi Google Calendar & Pengingat Push (Tanpa VAPID)**
   - Sinkronisasi satu atau seluruh agenda ke kalender utama Google (dengan dialog konfirmasi eksplisit).
   - Notifikasi real-time menggunakan WebSocket + Service Worker Notification API (tanpa perlu konfigurasi kunci VAPID) serta pengingat langsung ke Telegram Bot jika `TELEGRAM_BOT_TOKEN` dan Chat ID diisi.

---

## Prasyarat & Variabel Lingkungan

Salin `.env.example` menjadi `.env` saat menjalankan secara lokal:

| Variabel | Wajib | Keterangan |
| :--- | :--- | :--- |
| `GEMINI_API_KEY` | Ya | Kunci API Gemini untuk klasifikasi pesan & ringkasan catatan 21:00 (hanya di server). |
| `APP_URL` | Opsional | URL publik aplikasi saat di-deploy. |
| `TELEGRAM_BOT_TOKEN` | Opsional | Token Bot Telegram dari `@BotFather` untuk polling pesan 24/7 dan pengiriman pengingat. |

Pastikan file `firebase-applet-config.json` tersedia di root proyek dengan konfigurasi Firebase Web & `firestoreDatabaseId` milik proyek Anda.

---

## Menjalankan Secara Lokal

1. **Instal dependensi**:
   ```bash
   npm install
   ```
2. **Jalankan server pengembangan (Express + WebSocket + Vite pada port 3000)**:
   ```bash
   npm run dev
   ```
3. **Pemeriksaan tipe TypeScript & build produksi**:
   ```bash
   npm run lint
   npm run build
   ```
4. **Menjalankan mode produksi**:
   ```bash
   NODE_ENV=production npm start
   ```

---

## Menghubungkan Bot Telegram (Tanpa Verifikasi Webhook)

1. Buat bot di Telegram melalui `@BotFather` (`/newbot`) dan salin token bot ke variabel server `TELEGRAM_BOT_TOKEN`.
2. Server Jadwalin otomatis menjalankan polling 24/7 (`getUpdates`), jadi Anda tidak memerlukan verifikasi bisnis atau callback challenge apa pun.
3. Jika memilih mode webhook setelah deploy publik, atur webhook Telegram dengan:
   ```bash
   curl "https://api.telegram.org/bot<TOKEN>/setWebhook?url=https://<domain-anda>/api/webhooks/telegram"
   ```
4. Anda juga dapat mengirim atau menguji pesan Telegram langsung melalui form di tab **Aturan & Push**.

---

## Keamanan & Login Publik Semua Akun Google

- Seluruh jalur di `firestore.rules` menerapkan prinsip *deny-by-default* dan mengisolasi data per akun (`request.auth.uid == userId && request.auth.token.email_verified == true`), sehingga siapa pun yang masuk dengan akun Google hanya dapat mengakses ruang kerjanya sendiri.
- Pembaruan Telegram Bot dirutekan per pengguna berdasarkan Chat ID / `@username` Telegram yang terdaftar, tidak pernah disiarkan ke pengguna lain.
- Tidak ada Google / Gemini API key yang disimpan di kode sumber GitHub (`firebase-applet-config.json` dan `.env` masuk `.gitignore`, sementara `GEMINI_API_KEY` dan `TELEGRAM_BOT_TOKEN` hanya berada di `process.env` server).
- Agar **semua akun Google publik** bisa login dengan aman:
  1. Di **Google Cloud Console -> APIs & Services -> OAuth consent screen**, pastikan status publikasi diset ke **In Production** (tipe **External**) agar tidak terbatas pada daftar *Test users*.
  2. Di **Google Cloud Console -> APIs & Services -> Credentials**, batasi browser API Key Firebase menggunakan **HTTP referrers** (misalnya `https://<username>.github.io/*` dan `http://localhost:3000/*`).
  3. Di **Firebase Console -> Authentication -> Settings -> Authorized domains**, tambahkan domain aplikasi Anda (`<username>.github.io` atau domain kustom).
- Validasi aturan dapat diuji dengan ESLint:
  ```bash
  npx eslint firestore.rules
  ```

---

## Deploy ke GitHub Pages

Proyek ini sudah dilengkapi workflow `.github/workflows/static.yml` yang otomatis membangun bundle Vite (`dist/`) dengan base path repositori GitHub Pages:

1. Push kode ke branch `main` di GitHub, lalu buka **Settings -> Pages -> Source: GitHub Actions**.
2. Konfigurasikan variabel Firebase melalui **Settings -> Secrets and variables -> Actions** (`VITE_FIREBASE_API_KEY` di Secrets, serta `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_APP_ID`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_DATABASE_ID` di Variables), **atau** jalankan server backend Express (`VITE_API_BASE_URL`) agar klien mengambil konfigurasi publik secara otomatis.
3. Pada mode GitHub Pages (tanpa server Node.js), pemindaian Gmail, filter aturan, ekstraksi agenda, catatan 21:00, ekspor PDF, Push Notification browser, dan sinkronisasi Google Calendar berjalan langsung di browser.
4. *(Opsional Full-Stack)* Jika ingin mengaktifkan polling Bot Telegram 24/7 dan analisis Gemini server-side, deploy `server.ts` ke layanan Node.js (Cloud Run/Render/Railway) lalu isi variabel GitHub Actions `VITE_API_BASE_URL` dengan URL backend tersebut.

---

## Panduan Kolaborasi GitHub

1. Fork atau buat branch baru dari `main`:
   ```bash
   git checkout -b feat/nama-fitur
   ```
2. Pastikan perubahan mematuhi skema di `firebase-blueprint.json` dan lolos `npm run lint` serta `npm run build`.
3. Jangan pernah melakukan commit file `.env` atau kredensial rahasia ke repositori.
4. Ajukan Pull Request dengan deskripsi ringkas perubahan dan langkah verifikasi.

