# WebDakwah

Website dakwah berbahasa Indonesia: artikel, audio kajian, video pendek, dan tautan rujukan.
Konten ditulis oleh **Kontributor**, lalu ditinjau dan diterbitkan oleh **Admin**.

> Status: **Fase 43 — Unduh artikel sebagai PDF dan email notifikasi kontributor**. Di atas
> Fase 42 (konten cadangan saat build), Fase 41 (halaman publik statis/ISR dengan CSP dua jalur:
> statis untuk publik, nonce untuk rute privat), Fase 40 (audit UX dan ketahanan), Fase 39
> (bagikan), Fase 38 (halaman informasi), CSP **Report-Only** (Fase 37), dan halaman status
> Fase 36 yang tetap berjalan.

## Teknologi

| Bagian          | Teknologi                                                      |
| --------------- | -------------------------------------------------------------- |
| Monorepo        | pnpm workspaces + Turborepo                                    |
| Frontend        | Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS v4 |
| Backend         | NestJS 12 + Fastify                                            |
| Database & Auth | Supabase (Postgres + Auth), Prisma 7                           |
| Media           | Supabase Storage dengan signed upload URL                      |
| Deploy          | Vercel multi-service (web + API dalam satu proyek)             |

## Struktur Folder

```
webdakwah/
├─ apps/
│  ├─ web/        # Next.js App Router (beranda, halaman baca publik, /masuk, /daftar, dashboard)
│  └─ api/        # NestJS + Fastify, modul auth, contents & health
│     └─ prisma/  # schema.prisma, migrasi SQL, seed admin
├─ packages/
│  └─ shared/     # Tipe, konstanta (role/status), skema Zod, matriks izin
├─ eslint.config.mjs
├─ turbo.json
└─ tsconfig.base.json
```

`packages/shared` adalah satu-satunya sumber kebenaran untuk aturan yang dipakai kedua app
(daftar role, status konten, tipe konten, validasi URL, pagination, dan matriks izin).

## Autentikasi & Hak Akses

- Login memakai **Supabase Auth** (email + kata sandi). Ada dua jalur pembuatan akun:
  - **Pendaftaran mandiri** di `/daftar` untuk kontributor. Email wajib diverifikasi lewat tautan
    yang dikirim Supabase sebelum login berhasil, lalu akun **menunggu persetujuan admin**
    (lihat `profiles.account_status`).
  - **Dibuat admin** lewat `/dashboard/pengguna` (role dan status akses ditentukan admin) atau
    `pnpm --filter api db:seed` untuk admin pertama.
- Role **tidak** disimpan di metadata auth, melainkan di tabel `profiles` (id sama dengan
  `auth.users.id`). Pengguna tidak bisa menaikkan hak aksesnya sendiri; formulir pendaftaran tidak
  mengirim role sama sekali.
- Trigger `on_auth_user_created` membuat profil baru otomatis dengan role `CONTRIBUTOR` (selalu,
  termasuk untuk pendaftaran mandiri).
- **Persetujuan akun (Fase 35)**: `profiles.account_status` bernilai `PENDING` untuk pendaftaran
  mandiri, `APPROVED` untuk akun yang dibuat admin/seed. Akun `PENDING`/`REJECTED` tetap bisa login
  dan membaca dashboard, tetapi API menolak pembuatan konten (`POST /api/contents`) dan pengajuan
  review (`POST /api/contents/:id/submit`) dengan `403`. Admin memutuskan di bagian **Menunggu
  persetujuan** pada `/dashboard/pengguna`; trigger `on_profile_pending_approval` juga membuat
  notifikasi untuk semua admin aktif saat ada pendaftar baru, dan keputusan admin mengirim
  notifikasi ke pemilik akun. Semua profil lama di-backfill `APPROVED` oleh migrasi.
- Kolom `profiles.email_verified_at` diisi trigger `on_auth_user_email_confirmed` saat Supabase
  menandai email terkonfirmasi. Nilainya tampil sebagai penanda di `/dashboard/pengguna` dan
  `/akun`; akun yang belum verifikasi tetap muncul di daftar pengguna tetapi belum bisa login.
- Tautan verifikasi masuk ke `/auth/konfirmasi`, yang mendukung `?token_hash=...&type=signup`
  (template email kustom) maupun `?code=...` (ConfirmationURL bawaan). Setelah sesi terbentuk,
  pengguna diarahkan ke `/masuk`.
- API memverifikasi Bearer token setiap request (JWKS/ES256, atau HS256 untuk proyek lama), lalu
  `RolesGuard` membaca role dan status akun **dari database** dan menolak akun yang dinonaktifkan.
- Matriks izin ada di `packages/shared/src/auth/permissions.ts`
  (`content:create`, `content:update-own`, `content:publish`, `content:delete-any`, `users:manage`,
  `taxonomy:manage`, `broadcast:manage`). Kontributor hanya mendapat dua izin pertama.
- `/dashboard`, `/dashboard/konten`, dan `/dashboard/moderasi` dijaga oleh `proxy.ts` (pengganti
  middleware di Next 16). Proxy hanya lapisan kenyamanan; API tetap memverifikasi token sendiri.
- **Lupa kata sandi**: `/lupa-sandi` meminta tautan ke email; Supabase mengirim tautan ke
  `/auth/pemulihan`, yang menerima `?token_hash=...&type=recovery` maupun `?code=...` seperti
  `/auth/konfirmasi`. Setelah sesi pemulihan terbentuk, pengguna mengetik sandi baru di
  `/atur-sandi` (validasi sama dengan pendaftaran: 8–128 karakter), lalu diminta masuk ulang.
  Permintaan selalu dijawab dengan pesan yang sama ("jika email terdaftar…") agar keberadaan
  akun tidak bocor, dengan batas 5 permintaan/15 menit per IP. Batas itu disimpan di memori
  proses, jadi di serverless hanya berlaku per instance; batas email Supabase tetap lapisan utama.
- **/akun** menampilkan data profil sekaligus form ubah nama (`PATCH /api/me`, hanya `fullName`)
  dan ubah kata sandi lewat sesi Supabase aktif. Tidak ada jalur untuk menaikkan role sendiri.
  Admin juga bisa mengirim tautan pemulihan dari `/dashboard/pengguna` (tombol **Kirim tautan
  reset**), sehingga sandi pengguna tidak perlu diketahui admin.

### Menyiapkan verifikasi email pendaftaran

Pendaftaran mandiri butuh pengaturan di dashboard Supabase (tidak bisa dari kode):

1. **Authentication → Providers → Email**: aktifkan **Confirm email**.
2. **Authentication → URL Configuration**: isi _Site URL_, lalu tambahkan
   `<url-situs>/auth/konfirmasi` dan `<url-situs>/auth/pemulihan` ke _Redirect URLs_ untuk setiap
   lingkungan (lokal, staging, produksi). Tanpa `/auth/pemulihan`, tautan lupa sandi akan mendarat
   di _Site URL_ dan alurnya gagal.
3. **Authentication → Email Templates → Confirm signup** (disarankan): pakai tautan langsung agar
   bisa dibuka dari perangkat lain, mis.
   `{{ .SiteURL }}/auth/konfirmasi?token_hash={{ .TokenHash }}&type=signup`. Bila memakai
   `{{ .ConfirmationURL }}` bawaan, alur `?code=` tetap ditangani.
4. Batas kirim email dan pendaftaran mengikuti rate limit Supabase; tidak ada CAPTCHA tambahan.

Bila pengaturan ini belum dilakukan, pendaftaran tetap mengirim permintaan ke Supabase tetapi
email verifikasi tidak datang dan pengguna tidak bisa login.

## Konten & Alur Review

Status konten: `DRAFT → PENDING_REVIEW → PUBLISHED`, dengan `REJECTED → DRAFT` dan
`PUBLISHED → ARCHIVED`.

- Kontributor menulis artikel, menautkan audio/video/tautan rujukan, dan menyimpannya sebagai draft.
  Draft boleh belum lengkap; kelengkapan diperiksa saat diajukan.
- Konten yang diajukan (`PENDING_REVIEW`) tidak bisa disunting sampai ditarik kembali ke draft.
- Admin meninjau antrean di `/dashboard/moderasi`: **Terbitkan** mengisi `published_at`, atau
  **Tolak** dengan catatan wajib (10–500 karakter). Catatan tampil ke penulis, yang lalu bisa
  memperbaiki dan mengajukan ulang; catatan lama dibersihkan saat diajukan ulang.
- Admin mengelola terbitan di `/dashboard/terbitan`: **Arsipkan** mengubah status ke `ARCHIVED`
  sehingga konten hilang dari seluruh halaman publik, dan **Pulihkan** mengembalikannya ke
  `PUBLISHED` dengan tanggal terbit pertama tetap dipertahankan.
- Penulis hanya bisa membuka, menyunting, dan menghapus kontennya sendiri. Admin bisa membuka
  semua konten dan menyunting yang belum terbit. Kepemilikan dicek di API, bukan hanya UI.
- **Kategori, penceramah, dan tag** dikelola admin di `/dashboard/taksonomi`. Kategori wajib
  dipilih saat mengajukan review; penceramah opsional; tag dibuat otomatis dari formulir konten.
  Setiap baris menampilkan jumlah konten terbit dan total relasi. Nama bisa diubah tanpa
  mengubah slug, sehingga tautan lama tetap berlaku. Dua tag yang mirip bisa **digabungkan**
  (relasi dipindah tanpa duplikasi, tag sumber dihapus) dan tag yang tidak dipakai konten mana
  pun bisa dibersihkan sekaligus. Menghapus kategori/penceramah/tag hanya melepas kaitannya:
  konten tetap ada, dan dialog konfirmasi menyebut berapa konten yang terdampak.
- Bila belum ada kategori sama sekali, formulir konten menampilkan tautan ke `/dashboard/taksonomi`
  untuk admin, dan pesan "Belum ada kategori, hubungi admin." untuk kontributor.
- Slug dibuat otomatis dari judul dengan sufiks acak, jadi tidak perlu diisi manual.
- Audio, video, dan gambar bisa diunggah dari editor ke Supabase Storage, atau tetap memakai
  tautan http/https. Batas: audio 50 MB (MP3, M4A, AAC, OGG), video 200 MB (MP4, WebM), dan
  gambar 5 MB (JPEG, PNG, WebP, GIF). SVG sengaja tidak diterima untuk gambar isi.
- Konten audio dapat memiliki transkrip teks polos hingga 100.000 karakter. Transkrip hanya
  disimpan untuk jenis AUDIO, tampil dalam accordion di halaman audio, dan terlihat oleh admin
  saat meninjau. Baris baru dipertahankan; teks dirender sebagai teks, bukan HTML.
- Editor mendukung **tabel** (sisip 3×3, tambah/hapus baris dan kolom), tombol **Arab RTL** untuk
  paragraf/judul berbahasa Arab, serta blok **Ayat** dan **Hadis** berisi sumber, teks Arab, dan
  terjemahan. Blok kutipan tampil dengan latar aksen dan font Arab Amiri di halaman publik.
- **Notifikasi review** dibuat otomatis saat konten diajukan (untuk semua admin aktif lain),
  diterbitkan, atau ditolak (untuk penulis). Lonceng di header dashboard menampilkan jumlah yang
  belum dibaca; halaman `/dashboard/notifikasi` memiliki daftar, penanda baru, paginasi, tombol
  **Tandai dibaca**, dan **Tandai semua dibaca**. Setiap pengguna hanya bisa membaca dan menandai
  notifikasinya sendiri. Pembuatan notifikasi bersifat best-effort: kegagalan notifikasi tidak
  membatalkan terbit/tolak yang sudah berhasil.
- **Email notifikasi (Fase 43)**: bila `RESEND_API_KEY` dan `EMAIL_FROM` diisi di env API,
  notifikasi yang sama dikirim lewat email (Resend REST API, tanpa SDK): penulis menerima email
  saat kontennya terbit atau ditolak, dan admin aktif lain menerima email saat ada konten
  diajukan. Tautan email menuju halaman dashboard memakai origin pertama `FRONTEND_ORIGINS`.
  Bila env kosong, email dilewati tanpa error; kegagalan email hanya dicatat dan tidak
  menggagalkan aksi. Aturan ini dites di `apps/api/test/email.service.test.ts`.

### Sanitasi isi konten

Isi konten disanitasi dengan allowlist di API, baik saat disimpan maupun saat dibaca oleh
serializer publik. Data lama yang tersimpan sebelum aturan ini juga dibersihkan ketika dikirim.

- Tag yang diizinkan: `p`, `br`, `h2`–`h4`, `strong`, `em`, `u`, `s`, daftar (`ul`/`ol`/`li`),
  `blockquote`, `div`, `a`, `hr`, `img`, dan tabel.
- Blok Ayat/Hadis hanya memakai `div.quote-block` dengan `data-quote-block` dan `data-kind`
  (`AYAH`/`HADITH`, nilai lain dinormalkan). Kelas paragraf dibatasi ke `quote-source`,
  `quote-arabic`, dan `quote-translation`; `dir` hanya dipertahankan untuk `rtl`. Kelas, atribut
  `data-*` lain, dan event handler di luar itu dibuang.
- Tautan hanya boleh `http://` atau `https://`; `javascript:`, `data:`, dan URL relatif dibuang.
  Setiap tautan aman mendapat `target="_blank"` dan `rel="noopener noreferrer nofollow"`.
- Gambar hanya boleh `src` berprotokol `http://`/`https://` dengan atribut `src`, `alt`, dan
  `title`. Sanitizer menambahkan `loading="lazy"`, `decoding="async"`, dan
  `referrerpolicy="no-referrer"`. Gambar tanpa URL aman dibuang, termasuk `data:`, `javascript:`,
  URL protokol-relatif, dan SVG inline.
- `style`, `script`, `iframe`, dan atribut event seperti `onclick`/`onerror` dibuang.
- Batas isi: 50.000 karakter dan 2.000 elemen HTML.
- Artikel teks polos lama tetap tampil sebagai teks; karakter `<` di-escape dan baris baru menjadi
  `<br>`, bukan dianggap HTML.

Endpoint API (semua butuh Bearer token):

| Metode & path                         | Keterangan                                                    |
| ------------------------------------- | ------------------------------------------------------------- |
| `GET /api/contents/mine`              | Daftar konten sendiri (`?status=`, `?page=`)                  |
| `GET /api/contents/:id`               | Detail untuk pemilik atau admin                               |
| `POST /api/contents`                  | Buat draft baru                                               |
| `PATCH /api/contents/:id`             | Sunting draft/konten ditolak                                  |
| `POST /api/contents/:id/submit`       | Ajukan review (validasi kelengkapan)                          |
| `POST /api/contents/:id/withdraw`     | Tarik kembali ke draft                                        |
| `DELETE /api/contents/:id`            | Hapus draft/konten ditolak                                    |
| `GET /api/contents/review`            | Antrean `PENDING_REVIEW` (admin saja)                         |
| `POST /api/contents/:id/publish`      | Terbitkan konten (admin saja)                                 |
| `POST /api/contents/:id/reject`       | Tolak + catatan wajib (admin saja)                            |
| `GET /api/contents/managed`           | Daftar terbit/arsip (admin saja)                              |
| `POST /api/contents/:id/archive`      | Arsipkan konten terbit (admin saja)                           |
| `POST /api/contents/:id/unarchive`    | Pulihkan konten arsip (admin saja)                            |
| `POST /api/uploads/presign`           | URL PUT sementara ke Supabase Storage (semua pengguna aktif)  |
| `GET /api/broadcast/settings`         | Pengaturan siaran (admin saja)                                |
| `PATCH /api/broadcast/settings`       | Ubah pengaturan siaran (admin saja)                           |
| `DELETE /api/broadcast/settings`      | Hapus channel + pengikut; `?schedules=true` ikut hapus jadwal |
| `GET /api/broadcast/schedules`        | Semua jadwal siaran (admin saja)                              |
| `POST /api/broadcast/schedules`       | Tambah jadwal siaran (admin saja)                             |
| `PATCH /api/broadcast/schedules/:id`  | Ubah jadwal siaran (admin saja)                               |
| `DELETE /api/broadcast/schedules/:id` | Hapus jadwal siaran (admin saja)                              |
| `GET /api/notifications?page=`        | Notifikasi milik pengguna + jumlah belum dibaca               |
| `GET /api/notifications/unread-count` | Jumlah notifikasi belum dibaca                                |
| `POST /api/notifications/:id/read`    | Tandai satu notifikasi milik sendiri                          |
| `POST /api/notifications/read-all`    | Tandai semua notifikasi sendiri sebagai dibaca                |
| `GET /api/categories/manage`          | Kategori + jumlah terbit/total (admin saja)                   |
| `GET /api/speakers/manage`            | Penceramah + jumlah terbit/total (admin saja)                 |
| `GET /api/tags/manage`                | Tag + jumlah terbit/total (admin saja)                        |
| `POST /api/tags/:id/merge`            | Gabungkan tag ke tag tujuan, tanpa duplikasi (admin saja)     |
| `POST /api/tags/cleanup-orphans`      | Hapus tag tanpa relasi konten (admin saja)                    |

Endpoint publik di bawah ini **tidak butuh login** dan hanya mengembalikan konten `PUBLISHED`.
Responsnya memakai skema terpisah (`publicContentSummarySchema`/`publicContentDetailSchema`) yang
tidak memuat email penulis, catatan review, atau status internal.

| Metode & path                           | Keterangan                                         |
| --------------------------------------- | -------------------------------------------------- |
| `GET /api/public/contents?type=&page=`  | Daftar konten terbit (filter jenis opsional)       |
| `GET /api/public/contents/:slug`        | Detail konten terbit berdasarkan slug; lainnya 404 |
| `GET /api/public/highlights`            | Satu terbitan terbaru per jenis untuk beranda      |
| `GET /api/public/search?q=&type=&page=` | Cari judul/ringkasan/isi konten terbit (q 2–100)   |
| `GET /api/public/live`                  | Pengaturan siaran publik, jadwal terdekat, status  |
| `GET /api/categories`                   | Kategori yang punya konten terbit (`name`, `slug`) |
| `GET /api/tags`                         | Tag yang punya konten terbit (`name`, `slug`)      |
| `GET /api/speakers`                     | Penceramah yang punya konten terbit                |

Daftar taksonomi hanya memuat `name` dan `slug` agar id internal tidak bocor. `GET
/api/categories/options`, `GET /api/speakers/options`, dan seluruh rute `manage`, `POST`, `PATCH`,
`DELETE` tetap membutuhkan login (admin untuk perubahan).

## Unggah Media ke Supabase Storage

- Siapkan bucket publik bernama `media` di Supabase Dashboard → Storage (atau pakai nama lain
  lewat `SUPABASE_STORAGE_BUCKET` dan tandai bucket itu **Public**).
- `POST /api/uploads/presign` menerima `{ contentType, size }` dari pengguna yang sudah login,
  lalu mengembalikan `{ uploadUrl, publicUrl, key, expiresIn }`. URL PUT adalah signed upload
  URL Supabase yang berlaku 2 jam.
- Browser mengunggah berkas **langsung ke Supabase Storage** lewat `PUT` (dengan progres), jadi
  berkas tidak melewati API dan batas body API tetap kecil. Setelah selesai, kolom tautan media
  terisi otomatis dengan `publicUrl`; gambar isi langsung disisipkan ke editor.
- Server memvalidasi ulang jenis dan ukuran (allowlist MIME + batas per jenis); permintaan yang
  tidak sesuai ditolak `400`. Bila `SUPABASE_URL` atau `SUPABASE_SERVICE_ROLE_KEY` belum diisi,
  endpoint mengembalikan `503`. Kunci server memakai **service_role key**, bukan anon key.
- Objek disimpan sebagai `media/<user-id>/<uuid>.<ext>`; `publicUrl` berbentuk
  `<SUPABASE_URL>/storage/v1/object/public/<bucket>/media/<user-id>/<uuid>.<ext>`.
- Batasi jenis MIME dan ukuran berkas pada pengaturan bucket Supabase (mis. gambar 5 MB,
  audio 50 MB, video 200 MB) sebagai lapisan tambahan di sisi penyimpanan.
- Objek media dihapus otomatis lewat Supabase Storage API saat tautan media konten diganti atau
  dikosongkan, dan saat konten dihapus. Objek diarsipkan tidak dihapus. Hanya berkas pada folder
  `media/<penulis-konten>/` milik bucket ini yang disentuh; URL eksternal dibiarkan. Gambar yang
  disisipkan ke dalam isi disisipkan ke editor dan ikut dibersihkan saat konten dihapus/di-purge.

## Halaman Publik

- `/artikel`, `/audio`, `/video`, `/rujukan` — daftar konten terbit per jenis, 12 per halaman.
- `/artikel/[slug]`, `/audio/[slug]`, `/video/[slug]`, `/rujukan/[slug]` — halaman baca dengan
  metadata judul, deskripsi, canonical, dan OpenGraph. URL memakai slug, bukan UUID.
- Beranda menampilkan satu terbitan terbaru per jenis; bila belum ada, tampil ajakan menunggu.
- `/kategori/[slug]`, `/tag/[slug]`, dan `/penceramah/[slug]` menampilkan konten terbit yang
  terkait, 12 per halaman. Slug yang tidak dikenal atau taksonomi tanpa konten terbit → 404.
  Chip kategori/tag di beranda dan tautan kategori pada halaman baca mengarah ke halaman ini.
- `/siaran` menampilkan siaran langsung radio mitra: pemutar memakai audio provider global,
  status siaran, jadwal mingguan WIB, acara khusus, dan tautan Telegram. Bila radio memakai
  alamat http atau mode `EXTERNAL`, tombol membuka tab baru dengan `rel="noopener noreferrer"`.
  API lambat atau mati tidak membuat halaman error; tampil pesan ramah.
- `/cari` mencari judul, ringkasan, dan isi konten terbit, dengan filter jenis dan paginasi.
  Halaman hasil ditandai `noindex` agar tidak membanjiri mesin pencari, dan tautan cari tersedia
  di header.
- Konten berstatus `ARCHIVED` otomatis tidak muncul di daftar, detail, sitemap, highlight,
  maupun hasil pencarian.
- Pencarian memakai `ILIKE` (`contains` + `mode: insensitive`). Untuk data besar, tambahkan
  indeks trigram Postgres pada kolom yang dicari.
- `/sitemap.xml` dan `/robots.txt` dihasilkan otomatis. Dashboard, akun, dan halaman masuk
  dikecualikan dari indeks mesin pencari.
- Data diambil dengan revalidasi 60 detik sebagai cadangan. Setelah konten terbit, diarsipkan,
  atau dipulihkan, API memanggil webhook `POST /api/revalidate` agar cache data publik langsung
  dibersihkan tanpa menunggu 60 detik. Sejak Fase 41 HTML publik disimpan sebagai statis/ISR,
  jadi API tidak dipanggil tiap request dan HTML terakhir tetap disajikan saat API tidur.
- Bila API sedang mati, halaman tetap tampil dengan pesan ramah, bukan error 500.

### Halaman status dan UX server tertidur (Fase 36)

- **404**: `app/not-found.tsx` (umum) dan `not-found.tsx` per jenis konten (`artikel`, `audio`,
  `video`, `rujukan`) memakai satu kerangka `StatusPage`, berbahasa Indonesia, dengan tautan
  beranda dan status HTTP 404 yang benar.
- **Galat**: `app/error.tsx` menampilkan pesan ramah + tombol **Coba lagi** (`reset()`), tanpa
  detail teknis; `app/global-error.tsx` dipakai bila root layout sendiri gagal dan sengaja ditulis
  tanpa CSS aplikasi.
- **Loading**: `loading.tsx` + `PageSkeleton` di daftar/detail artikel, audio, video, rujukan,
  `/cari`, `/akun`, dan seluruh rute `/dashboard/*`. Skeleton dashboard menyertakan teks
  "Menghubungkan ke server, mohon tunggu sebentar…".
- **Batas waktu**: `apiFetch` memakai 10 detik per percobaan dan hingga 2 percobaan ulang untuk
  GET; 4xx tidak pernah diulang, dan 502/503/504 diulang hanya untuk GET/HEAD. Timeout dipetakan
  menjadi `ApiError` bertanda `timedOut`.
- **Login**: `signInWithPassword` dibatasi 12 detik dengan satu percobaan ulang khusus gangguan
  jaringan; setelah 4 detik form menampilkan status menghubungkan, bukan tombol diam. Detail
  teknis tidak pernah ditampilkan ke pengguna.
- Semua aturan retry/timeout diuji sebagai fungsi murni di
  `apps/web/src/lib/http/resilience.test.ts`.

### Halaman informasi dan kebijakan (Fase 38)

- `/tentang`, `/kontak`, `/privasi`, dan `/syarat` adalah halaman statis ringan (Server
  Component, tanpa data dinamis) yang memakai kerangka `InfoPage` dan ikut `sitemap.xml`.
  Semuanya tertaut dari footer (grup **Informasi dan kebijakan**), dan `/daftar` menautkan
  syarat + kebijakan privasi tepat di atas tautan masuk.
- **Satu sumber data pemilik**: `apps/web/src/lib/site.ts` (`SITE_OWNER`) dengan penanda
  **ISI OLEH PEMILIK**. Field yang disediakan: `managerName`, `address`, `contactEmail`,
  `contactWhatsapp` (digit dengan kode negara tanpa `+`), `retentionDays`, dan
  `legalReviewedAt` (`YYYY-MM-DD`).
- Nilai kosong atau tidak sah **tidak pernah dirender**, termasuk di produksi: email harus
  berbentuk wajar, WhatsApp harus diawali kode negara (angka lokal `0…` ditolak), dan alamat
  kosong tidak membuat kartu kontak muncul. Bila belum ada kanal sama sekali, `/kontak`
  menampilkan keterangan bahwa kanal belum diisi — bukan data karangan.
- Selama `legalReviewedAt` kosong, `/privasi` dan `/syarat` menampilkan penanda **Draf** yang
  menyatakan teks belum ditinjau pihak berwenang. Setelah diisi, penanda berganti menjadi
  tanggal tinjauan.
- Isi kebijakan mengikuti perilaku aplikasi saat ini: email/nama/status verifikasi akun
  kontributor, konten dan media yang diunggah, data pengikut siaran, `localStorage`
  (`webdakwah:bookmarks`, `webdakwah:install-dismissed`), cookie sesi Supabase, log teknis
  platform, serta penyedia yang benar-benar dipakai (Supabase, penyimpanan objek, hosting,
  embed video). Tidak ada pelacak iklan/analitik pihak ketiga di kode.
- Tes `apps/web/src/lib/site.test.ts` menjaga penyaringan field kosong/tidak sah, status draf,
  dan teks masa simpan.
- Tanggung jawab pemilik: mengisi `SITE_OWNER`, meninjau teks hukum, lalu mengisi
  `legalReviewedAt` setelah tinjauan selesai.

### Tombol bagikan (Fase 39)

- Halaman `/artikel/[slug]`, `/audio/[slug]`, dan `/video/[slug]` menampilkan tombol bagikan di
  dekat tombol **Simpan**. `/rujukan/[slug]` sengaja tidak punya tombol bagikan karena
  tindakan utamanya membuka sumber eksternal.
- `ShareBar` adalah Server Component yang menyusun judul dan URL kanonik konten dari
  `NEXT_PUBLIC_SITE_URL` + slug, lalu meneruskannya ke komponen klien kecil
  `ShareButtons`. Tidak ada permintaan jaringan tambahan dan tidak ada pustaka pihak ketiga.
- **Web Share API** hanya muncul bila peramban mendukung (`navigator.share`); jika tidak,
  pengguna tetap mendapat tautan **WhatsApp** (`https://wa.me/?text=…`, judul + URL) dan
  **Salin tautan** (`navigator.clipboard`). Bila penyalinan ditolak peramban, URL ditampilkan
  untuk disalin manual. Status penyalinan diumumkan lewat `aria-live`.
- URL yang dibagikan memakai slug yang dienkode dan origin situs; bila `NEXT_PUBLIC_SITE_URL`
  tidak sah, tombol menyalin path relatif daripada alamat setengah jadi. Aturan ini dites di
  `apps/web/src/lib/share.test.ts`.
- **Unduh artikel sebagai PDF (Fase 43)**: halaman `/artikel/[slug]` menampilkan tombol
  **Unduh PDF** di dekat tombol **Simpan** dan **Bagikan**. Tombol membuka dialog cetak
  peramban agar pengguna memilih **Simpan sebagai PDF**; tanpa pustaka PDF tambahan, teks Arab
  dan gambar ikut tercetak. Saat dicetak, header, footer, sidebar, tombol aksi, dan tautan
  kembali disembunyikan, tautan eksternal di isi menampilkan alamatnya, dan baris sumber
  (`NEXT_PUBLIC_SITE_URL` + slug) ditambahkan di akhir artikel.

Email notifikasi untuk kontributor dijelaskan pada bagian **Notifikasi review** di atas.

### Audit UX dan ketahanan (Fase 40)

- **Unggah media** (`media-upload-field.tsx`) punya tombol **Batalkan** saat berjalan dan
  **Coba lagi** setelah gagal/batal. Progres memakai `role="progressbar"` dengan nilai, dan
  unggahan dibatalkan saat halaman ditinggalkan agar tidak menyisakan permintaan menggantung.
  Validasi tipe dan ukuran berkas tetap dilakukan sebelum unggah; validasi server tidak berubah.
- **Aksi sensitif** di `/dashboard/pengguna` meminta konfirmasi yang menjelaskan dampak:
  hapus pengguna, tolak pendaftaran, simpan perubahan akses (termasuk menonaktifkan), dan reset
  kata sandi. Formulir reset kini berlabel, punya bantuan singkat, dan memakai
  `autocomplete="new-password"`. Moderasi konten mengonfirmasi terbit dan tolak.
- **Halaman baca** menampilkan tombol **Coba lagi** dan tautan ke daftar konten saat API gagal,
  bukan pesan galat tanpa jalan keluar. Tautan referensi eksternal diberi ikon dan keterangan
  bahwa tautan membuka website lain.
- **Metadata** (`lib/seo.ts`) memakai URL kanonik absolut dan gambar Open Graph statis per jenis
  konten; berkas audio/video tidak lagi dipakai sebagai gambar pratinjau. JSON-LD memakai URL
  absolut. Aturan ini dites di `lib/seo.test.ts`; bila konten tidak dapat dimuat, halaman
  tetap `noindex`.

### Halaman publik statis/ISR dan CSP dua jalur (Fase 41)

Sebelum fase ini root layout memakai `export const dynamic = 'force-dynamic'` agar nonce CSP
cocok dengan HTML setiap permintaan. Akibatnya **semua** halaman dinamis: `Cache-Control:
private, no-cache, no-store`, tanpa cache CDN, dan render di server pada tiap kunjungan.
Sekarang kebijakan dipisah menurut sifat rute:

| Rute                                                                                        | Rendering                             | CSP                                              | Lokasi pemasangan                           |
| ------------------------------------------------------------------------------------------- | ------------------------------------- | ------------------------------------------------ | ------------------------------------------- |
| Publik (beranda, detail artikel/audio/video/rujukan, halaman info, `/simpanan`, `/offline`) | Statis/ISR                            | Tanpa nonce, `script-src 'self' 'unsafe-inline'` | `next.config.ts` (pola "bukan rute privat") |
| Privat (`/dashboard`, `/masuk`, `/daftar`, `/akun`, `/lupa-sandi`, `/atur-sandi`, `/auth`)  | Dinamis per permintaan                | Nonce + `'strict-dynamic'`                       | `src/proxy.ts`                              |
| Daftar/taksonomi/pencarian (`/artikel`, `/kategori/[slug]`, `/cari`, dst.)                  | Dinamis karena membaca `searchParams` | Sama dengan rute publik                          | `next.config.ts`                            |

- Rute detail memakai `generateStaticParams()` kosong: tidak ada HTML yang dibangun saat build,
  tetapi halaman dibuat saat pertama diminta lalu disimpan sebagai ISR (`revalidate = 60`) dan
  diperbarui lewat webhook revalidasi. Beranda (`revalidate = 60`) dan `/siaran`
  (`revalidate = 30`) dibangun saat build.
- Proxy tidak lagi berjalan untuk halaman publik, sehingga HTML statis tidak bergantung pada
  middleware dan bisa dilayani cache CDN (Vercel). Halaman privat menandai `force-dynamic` sendiri
  agar CSP nonce tetap cocok walaupun Supabase belum dikonfigurasi.
- CSP rute publik dipasang lewat pola negatif (`bukan dashboard|masuk|daftar|akun|auth|\nlupa-sandi|atur-sandi|api`), sehingga halaman 404 di path mana pun ikut mendapat CSP tanpa
  menimpa CSP nonce rute privat (satu header per respons).
- `PRIVATE_ROUTE_PREFIXES` di `lib/security/headers.ts` harus sama dengan daftar rute privat di
  `lib/pwa.ts`; `headers.test.ts` memeriksa kesamaan itu sekaligus memastikan **setiap**
  `page.tsx` di `src/app` terklasifikasi tepat satu kali (publik atau privat, lewat daftar
  `PUBLIC_CSP_SOURCES` sebagai inventaris), agar rute baru tidak lolos tanpa CSP.
- Pengukuran lokal (`next build` + `next start`, API tiruan untuk mengatur latensi):

| Skenario                                                                                        | Sebelum (Fase 37–40)                              | Sesudah (Fase 41)                             |
| ----------------------------------------------------------------------------------------------- | ------------------------------------------------- | --------------------------------------------- |
| TTFB beranda, API normal                                                                        | 56–106 ms, tanpa cache                            | 2–20 ms, `x-nextjs-cache: HIT`, `s-maxage=60` |
| TTFB `/artikel/[slug]`                                                                          | 32–72 ms                                          | 2–18 ms, `s-maxage=60`                        |
| API lambat 5 detik, cache kosong                                                                | beranda TTFB 5,42 s                               | halaman tersaji dari cache dalam 2–65 ms      |
| API mati (503)                                                                                  | beranda 1,23 s dengan tampilan "belum ada konten" | HTML terakhir tetap tampil (~5–32 ms)         | - Risiko yang tersisa dan perlu diketahui: (1) build statis memanggil API, jadi deploy saat API |
| mati menghasilkan beranda kosong sampai revalidasi pertama — ditutup oleh cadangan build di     |
| bagian _Konten cadangan saat build_ di bawah; (2) bila revalidasi ISR berjalan ketika API mati, |
| halaman kosong bisa menggantikan HTML yang baik untuk satu siklus (60 detik);                   |
| (3) CSP publik kehilangan nonce, sehingga `script-src` memakai `'unsafe-inline'` — masih        |
| **Report-Only**, dan keputusan penegakan menunggu pemilik.                                      |

### Konten cadangan saat build (Fase 42)

Build statis memanggil API. Bila API mati saat `next build` (misalnya Render sedang tertidur),
halaman yang diprerender dibangun dalam keadaan kosong dan HTML kosong itu yang disajikan
sampai revalidasi berikutnya. Cadangan menutup celah itu:

- `pnpm snapshot:public` merekam jawaban API publik ke
  `apps/web/src/data/public-snapshot.json` (berkas ini di-commit). Yang direkam: highlight,
  konten terbaru beranda, informasi siaran, kategori/tag/penceramah, dan halaman daftar yang
  dipakai sitemap. Skrip menulis atomik: bila satu permintaan gagal, berkas lama tidak diubah
  dan exit code `1`.
- Saat build, `fetchParsed` memakai jawaban cadangan bila permintaan gagal (jaringan mati atau
  5xx) dan bentuknya lolos skema yang sama. Bila tidak ada cadangan, perilaku kembali seperti
  sebelumnya (tampilan kosong yang ramah).
- Jawaban **4xx tidak pernah** diganti cadangan: konten yang sudah dihapus atau diarsipkan tetap
  hilang. Cadangan juga **tidak dipakai saat runtime** (hanya `NEXT_PHASE=phase-production-build`),
  jadi konten arsip tidak muncul lagi hanya karena API gagal sesaat; di runtime cache ISR tetap
  menyajikan HTML terakhir. Untuk pengujian manual, `PUBLIC_SNAPSHOT_FALLBACK=always` (atau `off`)
  bisa dipakai.
- Perbarui cadangan sebelum deploy penting (atau berkala):

  ```bash
  pnpm snapshot:public -- --api=https://<domain-api>
  # tanpa --api memakai API_URL/NEXT_PUBLIC_API_URL, lalu http://localhost:3001
  ```

- Batasannya: cadangan hanya berisi apa yang terekam saat skrip dijalankan, bukan cache hidup.
  Slug yang terbit setelah cadangan dibuat tidak ada di dalamnya, tetapi halaman detail memang
  tidak diprerender saat build (`generateStaticParams()` kosong), sehingga dibangun saat pertama
  diminta. Selama `generatedAt` masih `null`, cadangan tidak berpengaruh sama sekali.

### Revalidasi cache (`apps/web/src/app/api/revalidate/route.ts`)

- `POST /api/revalidate` dengan header `x-revalidate-secret: <REVALIDATE_SECRET>`.
- `200` bila berhasil, `401` bila rahasia salah, `503` bila `REVALIDATE_SECRET` belum diisi.
- Tag cache `public-content` dipakai semua fetch konten publik (daftar, detail, highlight,
  sitemap), sehingga satu panggilan menyegarkan seluruh halaman.
- Isi `FRONTEND_REVALIDATE_URL` (lokal: `http://localhost:3000/api/revalidate`; Vercel:
  `https://<domain-produksi>/api/revalidate`) dan `REVALIDATE_SECRET` (minimal 16 karakter).
  Tanpa URL/secret, konten baru muncul paling lama 60 detik kemudian dan aksi admin tetap
  berhasil (webhook bersifat best-effort).

## Notifikasi Review (Fase 21)

Tabel `notifications` menyimpan satu baris per penerima dengan `type`
(`CONTENT_SUBMITTED`, `CONTENT_PUBLISHED`, `CONTENT_REJECTED`), judul, pesan, tautan dashboard,
`content_id`, dan status baca. RLS membatasi `SELECT`/`UPDATE` ke `auth.uid() = user_id`; API
tetap menambahkan filter `user_id` pada setiap query.

- **Diajukan** → semua profil `ADMIN` yang aktif selain pengaju mendapat notifikasi menuju
  `/dashboard/moderasi/<id>`.
- **Diterbitkan / ditolak** → penulis mendapat notifikasi menuju `/dashboard/konten/<id>`;
  penolakan menyertakan catatan admin (dipotong hingga batas kolom). Admin yang menerbitkan
  kontennya sendiri tidak mengirim notifikasi ke diri sendiri.
- Judul dan pesan disalin saat notifikasi dibuat, jadi riwayat tetap terbaca bila konten berubah.
  Menghapus konten ikut menghapus notifikasi terkait melalui `ON DELETE CASCADE`.
- Notifikasi dibuat setelah transisi konten berhasil dan dibungkus best-effort: kegagalan menulis
  notifikasi dicatat sebagai peringatan, bukan menggagalkan aksi utama.

## Siaran Langsung (Fase 19, diperbarui Fase 28)

Server radio **tidak** dibuat di proyek ini. Radio mitra memberi akses siaran kepada penyiarnya,
dan website hanya menyimpan **alamat dengar publik** serta jadwal. Kredensial panel radio atau
akun siaran tidak pernah ditulis di kode, database, `.env.example`, README, atau log.

Model:

- `LiveStream` — satu baris pengaturan: `title`, `description`, `streamUrl`, `playMode`
  (`EMBED`/`EXTERNAL`), `statusUrl`, `telegramUrl`, `isEnabled`, `updatedAt`.
- `BroadcastSchedule` — `title`, `speakerId` (opsional), `dayOfWeek` (0–6) **atau** `date`
  (salah satu wajib, ditegakkan juga oleh constraint database), `startTime` (`HH:mm` WIB),
  `durationMin`, `notes`, `isActive`.
- `BroadcastWatching` — `profileId`, `channelId`, `createdAt`; satu baris unik per pasangan
  profil–channel. Dipakai sebagai penghitung pengikut publik dan daftar admin.

Aturan validasi (di `packages/shared`):

- `streamUrl` boleh dikosongkan selama siaran belum aktif; bila diisi wajib `http`/`https` dan
  tanpa kredensial tertanam (`user:pass@`). Mengaktifkan siaran mewajibkan alamat dengar.
- Alamat `https` boleh `EMBED`. Alamat `http` selalu dipaksa `EXTERNAL` karena browser memblokir
  audio http di halaman https (mixed content). Form admin menampilkan peringatan ini.
- `telegramUrl` hanya boleh `https`; `statusUrl` boleh `http` **atau** `https` tanpa kredensial,
  karena diperiksa dari server API (bukan browser) sehingga tidak ada mixed content.
- Pemeriksaan status dijalankan di server: tanpa redirect, timeout 3 detik, respons maksimal
  32 KB, cache ±30 detik. Port nonstandar diizinkan (server radio sering memakai 8000–9999),
  tetapi port 0 ditolak. Nama host/IP privat, loopback, link-local, dan alamat hasil DNS yang
  mengarah ke jaringan privat ditolak (proteksi SSRF).
- Format status dipilih dari **struktur respons**, bukan dari URL: JSON sederhana
  (`live`/`isLive`/`online`/…), statistik Shoutcast (`streamstatus`), dan `status-json.xsl`
  Icecast (keberadaan `icestats.source`). Teks `live`/`offline` juga terbaca. Format tak
  dikenal, gagal, atau timeout menghasilkan `UNKNOWN`, bukan error.
- `GET /api/public/live` hanya mengembalikan `id` channel (untuk tombol ikuti), `isEnabled`,
  `title`, `description`, `streamUrl`, `playMode`, `telegramUrl`, jadwal aktif terdekat, dan
  `liveStatus`; `statusUrl` serta data internal tidak pernah ikut. Endpoint memakai throttle
  sendiri dan cache pendek.
- Pengikut siaran: `GET /api/broadcast/public/:channelId/watching-count` (jumlah saja, tanpa
  login), `GET/POST/DELETE /api/broadcast/watch/:channelId` (status dan aksi untuk pengguna
  login), serta `GET /api/broadcast/manage/watchers/:channelId` (daftar nama/email, khusus
  `broadcast:manage`). Ikuti/berhenti bersifat idempoten, hanya channel aktif yang bisa diikuti,
  dan baris ikut terhapus saat profil atau channel dihapus (`ON DELETE CASCADE`).
- Halaman `/siaran` memakai revalidasi 30 detik, memutar audio lewat provider global yang sudah
  ada (`preload`/tanpa autoplay), dan tetap tampil dengan pesan ramah bila API lambat atau mati.
- Tampilan `/siaran` mobile-first: hero bergradien berpola dengan status mengudara, kartu pemutar
  yang menimpa hero, sorotan jadwal terdekat ("Hari ini"/"Besok"/"N hari lagi"), penanda hari ini
  pada jadwal mingguan, dan kartu acara khusus dengan lencana tanggal. Semua dekorasi berupa CSS
  (gradien, pola, cincin), tanpa berkas gambar tambahan.
- Trek siaran ditandai `isLive`: mini-player menampilkan lencana **LANGSUNG**, menyembunyikan
  progres/durasi/seek, dan tautannya menuju `/siaran` (bukan `/audio/siaran-langsung`). Saat
  dilanjutkan setelah jeda, stream dimuat ulang agar kembali ke siaran saat ini. Durasi tak
  hingga/NaN tidak pernah ditampilkan; galat memakai pesan "Siaran sedang tidak mengudara…".
- Saat `liveStatus` `UNKNOWN`, halaman menampilkan **Sesuai jadwal** beserta jadwal berikutnya
  (WIB), atau "Seharusnya sedang berlangsung" bila jam sekarang masih dalam rentang jadwal.
  Penghitungnya murni dan dites (pergantian hari, Minggu, acara khusus, jadwal nonaktif).
- Halaman `/siaran` menampilkan tombol **Ikuti siaran** (masuk dulu bila belum login) beserta
  jumlah pengikut; jumlah tetap tampil walau pengunjung belum masuk.
- Dashboard `/dashboard/siaran` (admin saja, izin `broadcast:manage`) berisi form pengaturan,
  CRUD jadwal, dan daftar pengikut (nama, email, waktu bergabung) dengan paginasi. Form
  menjelaskan perbedaan alamat dengar publik vs data koneksi penyiar, dan menyediakan tombol
  **Tes dengar** yang memutar alamat sebentar di browser admin tanpa menyimpan apa pun.
- Tombol **Hapus siaran** di bagian pengaturan menghapus channel siaran beserta pengikutnya
  (`DELETE /api/broadcast/settings`, konfirmasi di UI). Ada opsi centang **Hapus juga semua jadwal
  siaran** (`?schedules=true`) yang menghapus jadwal dalam transaksi yang sama; tanpa centang,
  jadwal tetap tersimpan untuk channel baru. Setelah dihapus halaman kembali ke keadaan "belum ada
  channel".

Panduan untuk penyiar non-teknis (Winamp Shoutcast DSP, BUTT, uji siaran, dan siaran manual ke
Telegram lewat OBS) ada di [`docs/siaran-radio.md`](docs/siaran-radio.md). Dokumen itu memakai
placeholder `<diisi dari pengelola radio>` dan tidak memuat kredensial.

## PWA & Akses Offline (Fase 27)

- `apps/web/src/app/manifest.ts` menyajikan `/manifest.webmanifest` (`display: standalone`,
  warna tema `#173b32`) dengan ikon 192/512, ikon maskable, dan ikon Apple 180.
- `apps/web/public/sw.js` mendaftarkan service worker hanya saat produksi (`next start`), agar
  hot reload saat `next dev` tidak terganggu.
- Strategi cache:
  - Halaman publik: **network-first** dengan batas tunggu 6 detik, lalu salinan cache, lalu
    `/offline` bila tidak ada salinan.
  - `/_next/static`, ikon, gambar, dan font: **cache-first** (maksimal 300 entri aset).
  - `/dashboard`, `/masuk`, `/daftar`, `/akun`, `/auth`, dan `/api`: tidak pernah disimpan, selalu
    jaringan.
- Halaman `/offline` menampilkan tautan ke `/simpanan` dan beranda, ditandai `noindex`.
- Tombol **Simpan** menyimpan ringkasan konten ke `localStorage`, lalu meminta service worker
  menyimpan halaman detail beserta asetnya. Membuka `/simpanan` menyegarkan cache semua halaman
  tersimpan (maksimal 24 halaman, 40 aset per halaman).
- Banner "Anda sedang offline" dan kartu **Pasang aplikasi** muncul dari
  `apps/web/src/components/public/pwa-client.tsx`; penolakan kartu diingat lewat
  `localStorage` (`webdakwah:install-dismissed`).
- `next.config.ts` memberi `Cache-Control: no-cache` + `Service-Worker-Allowed: /` untuk `/sw.js`
  dan cache immutable 7 hari untuk `/icons/*`.

Menguji secara lokal (service worker tidak aktif di `next dev`):

```bash
pnpm --filter web build
pnpm --filter web start
# buka http://localhost:3000, simpan satu konten, lalu matikan koneksi dan buka /simpanan
```

Ikon PNG dibuat tanpa dependensi tambahan:

```bash
node scripts/generate-pwa-icons.mjs
```

## Menjalankan Secara Lokal

Prasyarat: Node.js 24 (lihat `.nvmrc`), pnpm 12, dan satu project Supabase (gratis).

```bash
# 1. Install dependensi (sekaligus generate Prisma Client)
pnpm install

# 2. Siapkan environment
cp apps/api/.env.example apps/api/.env
cp apps/web/.env.example apps/web/.env.local

# 3. Isi kredensial Supabase di kedua file env:
#    - API: DATABASE_URL, DIRECT_URL, SUPABASE_URL
#    - Web: NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY
#    Nilai didapat dari Supabase Dashboard → Project Settings → Database / API.

# 4. Terapkan skema database
pnpm --filter api db:migrate

# 5. Isi kategori bawaan; akun admin pertama ikut dibuat bila SEED_ADMIN_* dan
#    SUPABASE_SERVICE_ROLE_KEY diisi (tanpa itu langkah admin dilewati)
pnpm --filter api db:seed

# 6. Jalankan keduanya (web :3000, api :3001)
pnpm dev
```

Jalankan salah satu saja bila perlu:

```bash
pnpm --filter web dev
pnpm --filter api dev
```

Cek API: <http://localhost:3001/health> → `{"status":"ok", ...}`
Endpoint bisnis berada di prefiks `/api`, mis. `GET /api/me` dan `PATCH /api/me` (ubah nama sendiri).
Admin dapat memicu `POST /api/users/:id/reset-link` untuk mengirim tautan pemulihan sandi ke email
pengguna; `POST /api/users/:id/reset-password` tetap ada sebagai cadangan bila email tidak masuk.
Login: <http://localhost:3000/masuk>
Daftar kontributor: <http://localhost:3000/daftar>
Editor konten: <http://localhost:3000/dashboard/konten>
Halaman publik: <http://localhost:3000/artikel>, `/audio`, `/video`, `/rujukan`, `/cari`

Tanpa kredensial Supabase, aplikasi tetap bisa di-build dan beranda/health tetap jalan;
halaman login akan menampilkan pesan bahwa autentikasi belum dikonfigurasi.

## Perintah Penting

```bash
pnpm build         # build semua package (turbo, urut dependensi)
pnpm typecheck     # TypeScript tanpa emit untuk semua package
pnpm lint          # ESLint untuk seluruh repo
pnpm test          # tes unit aturan akses (Vitest)
pnpm format        # Prettier --write
pnpm format:check  # cek format
pnpm smoke         # uji asap penerbitan (API + web, konten publik, taksonomi, siaran, sitemap, admin 401)
node scripts/generate-pwa-icons.mjs  # buat ulang ikon PWA di apps/web/public/icons
```

Prisma (dijalankan dari root):

```bash
pnpm --filter api db:generate   # generate Prisma Client ke src/generated/prisma
pnpm --filter api db:migrate    # prisma migrate deploy (produksi/CI)
pnpm --filter api db:migrate:dev# buat migrasi baru saat mengubah schema
pnpm --filter api db:seed       # kategori bawaan + akun admin (bila SEED_ADMIN_* diisi)
pnpm --filter api db:studio     # Prisma Studio
```

## Environment Variables

Salin dari file `.env.example` di masing-masing app. Tidak ada nilai rahasia yang disimpan di repo.

### API (`apps/api/.env`)

| Variabel                      | Wajib               | Default                 | Keterangan                                                                     |
| ----------------------------- | ------------------- | ----------------------- | ------------------------------------------------------------------------------ |
| `NODE_ENV`                    | tidak               | `development`           | `development` \| `test` \| `production`                                        |
| `PORT`                        | tidak               | `3001`                  | Port HTTP                                                                      |
| `HOST`                        | tidak               | `0.0.0.0`               | Bind address (Render butuh `0.0.0.0`)                                          |
| `LOG_LEVEL`                   | tidak               | `info`                  | Level logger Fastify/Pino                                                      |
| `FRONTEND_ORIGINS`            | tidak               | `http://localhost:3000` | Origin CORS, dipisah koma                                                      |
| `DATABASE_URL`                | ya (Fase 2)         | —                       | Postgres via pooler Supabase (port 6543)                                       |
| `DIRECT_URL`                  | ya (Fase 2)         | —                       | Koneksi langsung untuk Prisma CLI/migrasi                                      |
| `SUPABASE_URL`                | ya (Fase 2)         | —                       | Base URL project; juga dipakai membentuk JWKS                                  |
| `SUPABASE_JWKS_URL`           | tidak               | `<SUPABASE_URL>/...`    | Override endpoint JWKS                                                         |
| `SUPABASE_JWT_SECRET`         | tidak               | —                       | Hanya untuk proyek lama dengan token HS256                                     |
| `SUPABASE_SERVICE_ROLE_KEY`   | untuk media & admin | —                       | Kunci server (service_role key, bukan anon key); jangan dipakai di runtime web |
| `SUPABASE_STORAGE_BUCKET`     | tidak               | `media`                 | Nama bucket Supabase Storage untuk media                                       |
| `SEED_ADMIN_EMAIL`            | opsional            | —                       | Email admin pertama (seed)                                                     |
| `SEED_ADMIN_PASSWORD`         | opsional            | —                       | Minimal 8 karakter (seed)                                                      |
| `WEB_URL`                     | opsional            | —                       | Cadangan URL web bila `FRONTEND_REVALIDATE_URL` kosong                         |
| `FRONTEND_REVALIDATE_URL`     | untuk revalidasi    | —                       | URL lengkap webhook (`https://<domain>/api/revalidate`)                        |
| `REVALIDATE_SECRET`           | opsional            | —                       | Rahasia webhook revalidasi (min. 16 karakter)                                  |
| `THROTTLE_GLOBAL_PER_MIN`     | tidak               | `600`                   | Batas laju publik per IP (permintaan/menit)                                    |
| `THROTTLE_UPLOAD_PER_MIN`     | tidak               | `10`                    | Batas laju presign per pengguna                                                |
| `THROTTLE_SEARCH_PER_MIN`     | tidak               | `600`                   | Batas laju pencarian publik per IP                                             |
| `THROTTLE_SESSION_PER_MIN`    | tidak               | `60`                    | Batas laju `GET /api/me` per pengguna                                          |
| `THROTTLE_LIVE_PER_MIN`       | tidak               | `120`                   | Batas laju `GET /api/public/live` per IP                                       |
| `UPLOAD_QUOTA_PER_HOUR`       | tidak               | `20`                    | Kuota presign per pengguna per jam                                             |
| `UPLOAD_QUOTA_PER_DAY`        | tidak               | `60`                    | Kuota presign per pengguna per hari                                            |
| `UPLOAD_QUOTA_ADMIN_PER_HOUR` | tidak               | `100`                   | Kuota presign admin per jam (bebas harian)                                     |

### Web (`apps/web/.env.local`)

| Variabel                        | Wajib       | Default                 | Keterangan                                                                                                     |
| ------------------------------- | ----------- | ----------------------- | -------------------------------------------------------------------------------------------------------------- |
| `NEXT_PUBLIC_API_URL`           | lokal       | `http://localhost:3001` | Cadangan server & browser lokal; di Vercel server memakai binding `API_URL` dan browser memakai `/api` relatif |
| `NEXT_PUBLIC_SITE_URL`          | ya          | `http://localhost:3000` | URL publik untuk metadata, canonical, sitemap                                                                  |
| `NEXT_PUBLIC_SUPABASE_URL`      | ya (Fase 2) | —                       | URL Supabase                                                                                                   |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | ya (Fase 2) | —                       | Anon key (aman di browser)                                                                                     |
| `REVALIDATE_SECRET`             | opsional    | —                       | Secret route revalidasi (sama dengan API)                                                                      |
| `CSP_REPORT_URI`                | opsional    | —                       | Endpoint laporan pelanggaran CSP                                                                               |

## Header Keamanan (Fase 37)

Header statis dipasang `next.config.ts` untuk semua rute. Sejak Fase 41 CSP punya dua jalur:
statis untuk rute publik (`PUBLIC_CSP_SOURCES` di `next.config.ts`) dan per permintaan dengan
nonce untuk rute privat (`apps/web/src/proxy.ts`). Aturan dan tesnya ada di
`apps/web/src/lib/security/headers.ts` dan `headers.test.ts`.

- `Strict-Transport-Security: max-age=63072000; includeSubDomains` (tanpa `preload`),
  `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`,
  `X-Frame-Options: DENY`, `Cross-Origin-Opener-Policy: same-origin`.
- `Permissions-Policy` mematikan kamera, mikrofon, geolokasi, pembayaran, USB, dan
  `interest-cohort`.
- `Content-Security-Policy-Report-Only` dikirim ke browser pada kedua jalur. Karena masih
  Report-Only, pelanggaran **dicatat dan dilaporkan, belum memblokir** apa pun.
- **Rute privat** memakai `nonce-<acak>` per permintaan dan `'strict-dynamic'`; `script-src`
  tidak memuat `'unsafe-inline'`. Header permintaan internal tetap `Content-Security-Policy` agar
  Next.js menemukan nonce lalu menempelkannya ke framework script, chunk halaman, dan script
  inline yang ia hasilkan.
- **Rute publik** statis/ISR tidak bisa memuat nonce karena HTML dibuat saat build, jadi
  `script-src` memakai `'self' 'unsafe-inline'` (script inline Next `self.__next_f`). Kelemahan
  ini diterima sementara kebijakan masih Report-Only dan tertutup oleh `object-src 'none'`,
  `base-uri 'self'`, serta `frame-ancestors 'none'`.
- **Beralih ke penegakan** hanya setelah laporan pelanggaran bersih di staging/produksi dan
  pemilik menyetujui: ubah `CONTENT_SECURITY_POLICY_HEADER` menjadi `'Content-Security-Policy'`
  di `apps/web/src/lib/security/headers.ts`. Tes menjaga nilai ini supaya perubahan tidak
  terjadi tanpa sengaja.
- `default-src 'self'`, `object-src 'none'`, `frame-ancestors 'none'`, `base-uri 'self'`,
  `form-action 'self'`; `connect-src` memuat `'self'`, `*.supabase.co` (https/wss), dan origin
  `NEXT_PUBLIC_API_URL` bila diisi (lokal/API eksternal). Di Vercel browser memanggil `/api` di
  origin yang sama sehingga `'self'` sudah cukup; gambar dan media boleh `https:` karena konten
  tersanitasi dapat memuat sumber eksternal.
- `style-src` sengaja tetap `'self' 'unsafe-inline'`: komponen memakai atribut `style` untuk
  progres pemutar audio dan tinggi kartu, yang akan hilang bila inline style diblokir.
- `'unsafe-eval'` hanya ditambahkan saat `NODE_ENV=development` untuk React Refresh.
- `CSP_REPORT_URI` (opsional) menambahkan `report-uri` ke kebijakan; tanpa itu laporan hanya
  muncul di konsol browser. Server tidak menyimpan laporan sendiri.

Konsekuensi yang perlu diketahui:

- Nonce hanya bisa ditanam pada halaman yang dirender saat permintaan, jadi hanya rute privat
  yang memakainya. Root layout tidak lagi `force-dynamic`; halaman publik kembali statis/ISR dan
  bisa di-cache CDN, sedangkan `/dashboard`, halaman masuk/daftar/akun/sandi, dan `/auth`
  menandai `force-dynamic` sendiri.
- Proxy hanya mencocokkan rute privat di atas. Aset `/_next/static`, `/_next/image`, ikon,
  `sw.js`, `manifest.webmanifest`, `robots.txt`, `sitemap.xml`, rute `/api`, dan seluruh halaman
  publik tidak diberi CSP oleh proxy (CSP publik dipasang `next.config.ts`). Permintaan prefetch
  `next/link` ke `/dashboard` juga dilewati.
- `_not-found` publik dilayani sebagai halaman statis dengan CSP tanpa nonce; `global-error`
  hanya muncul bila root layout sendiri gagal, dan pada kondisi itu hidrasi bisa tidak berjalan,
  tetapi teks dan tombolnya tetap tampil.

## Batas Laju & Kuota Unggahan (Fase 10)

- Batas laju memakai `@nestjs/throttler`; endpoint terautentikasi dihitung per **id pengguna**
  (bukan IP bersama server Next.js/Vercel), endpoint publik per IP.
- Default: publik 600/menit per IP, pencarian publik 600/menit per IP (penghitung sendiri),
  presign 10/menit per pengguna, `GET /api/me` 60/menit per pengguna, health dikecualikan.
- Kuota presign: 20/jam dan 60/hari per pengguna, disimpan di tabel `upload_requests`
  (`user_id`, `created_at`) sehingga tahan restart Render. Admin bebas kuota harian dengan batas
  jam 100 (dapat diatur lewat env).
- Semua angka dibaca dari env (`THROTTLE_*`, `UPLOAD_QUOTA_*`) dengan default di atas.
- Pelanggaran batas laju mengembalikan `429` dengan pesan Indonesia; pelanggaran kuota juga
  `429`.

## Deploy

**Vercel multi-service**

Repo ini dideploy sebagai **satu proyek Vercel** dengan dua service yang didefinisikan di
`vercel.json` di akar repo:

| Service | Root       | Framework | Akses publik                       |
| ------- | ---------- | --------- | ---------------------------------- |
| `api`   | `apps/api` | NestJS    | `/api/*` dan `/health`             |
| `web`   | `apps/web` | Next.js   | `/` (catch-all), `/api/revalidate` |

1. Import repo di Vercel dan biarkan **Root Directory** di akar repo agar `vercel.json`
   terbaca. Jangan membuat proyek terpisah untuk API dan web.
2. Vercel membangun tiap service dengan `installCommand`/`buildCommand` di `vercel.json`.
   `packages/shared` dibangun lebih dulu untuk API dan web. `apps/web/vercel.json` lama sudah
   dihapus; jangan menambahkan konfigurasi build di level atas karena tidak berlaku di mode
   services.
   Service `api` memakai `entrypoint: "vercel-entry.js"` dan `outputDirectory: "."`. File kecil
   itu mengimpor `dist/main.js` hasil `nest build`, sehingga Vercel menelusuri JavaScript biasa
   yang sudah memuat metadata dekorator, bukan sumber `.ts` berdekorator. `outputDirectory: "."`
   mencegah Vercel mengambil `dist/main.js` dan meletakkannya di `/var/task/main.js` tanpa
   `package.json` `"type": "module"` di sebelahnya; Vercel lalu membundel `vercel-entry.js` di
   jalur repo aslinya (`apps/api/vercel-entry.js`). Tanpa itu, proyek ESM dalam pnpm workspace
   (seperti repo ini) gagal memuat modul atau kehilangan symlink `node_modules` di Vercel
   Functions (lihat vercel/vercel#17651 dan #17712).
3. Isi environment variable proyek (Production dan Preview). Binding **tidak perlu diisi
   manual**: Vercel menyuntikkan `API_URL` ke service `web` (target: `api`) saat runtime.
   Binding `api` ke `web` sengaja tidak dipasang karena Vercel menolak binding dua arah
   (`api -> web -> api`); API memakai `FRONTEND_REVALIDATE_URL` untuk webhook.

   | Nama                                                                           | Nilai                                                      |
   | ------------------------------------------------------------------------------ | ---------------------------------------------------------- |
   | `NEXT_PUBLIC_SITE_URL`                                                         | `https://<domain-produksi>` (untuk canonical, sitemap, OG) |
   | `NEXT_PUBLIC_SUPABASE_URL`                                                     | project Supabase                                           |
   | `NEXT_PUBLIC_SUPABASE_ANON_KEY`                                                | anon key                                                   |
   | `REVALIDATE_SECRET`                                                            | sama di kedua service (minimal 16 karakter)                |
   | `FRONTEND_REVALIDATE_URL`                                                      | `https://<domain-produksi>/api/revalidate`                 |
   | `DATABASE_URL`, `DIRECT_URL`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, ... | lihat tabel API di bawah                                   |
   | `CSP_REPORT_URI`                                                               | opsional, endpoint laporan CSP                             |

   `NEXT_PUBLIC_API_URL` **tidak wajib** di Vercel. Server memakai binding `API_URL`, sedangkan
   browser memanggil `/api/...` di origin yang sama. Untuk pengembangan lokal, isi
   `NEXT_PUBLIC_API_URL` seperti di `.env.example`.

4. Jalankan `vercel dev` untuk menguji kedua service sekaligus secara lokal. Binding
   disuntikkan otomatis dengan nama yang sama seperti di produksi.
5. Build statis web memanggil API. Binding tidak tersedia saat build, jadi bila API belum hidup
   build memakai cadangan `apps/web/src/data/public-snapshot.json`. Perbarui cadangan dengan
   `pnpm snapshot:public -- --api=https://<domain>` lalu commit berkasnya sebelum deploy.
   **Build memanggil API**: `/`, `/siaran`, dan halaman info di-prerender saat build; tanpa
   cadangan build tetap sukses tetapi beranda kosong sampai revalidasi pertama.
6. Revalidasi cache berjalan lewat `FRONTEND_REVALIDATE_URL`: service `api` memanggil
   `POST /api/revalidate` di domain produksi. `REVALIDATE_SECRET` harus sama di kedua service.
7. Verifikasi setelah deploy (halaman publik harus dari cache CDN, rute privat ber-nonce):

   ```bash
   curl -s -D - -o /dev/null https://<domain>/ | grep -iE '^(x-vercel-cache|cache-control)'
   # harapan: x-vercel-cache: HIT/MISS/STALE, cache-control: s-maxage=60, stale-while-revalidate=...
   curl -s -D - -o /dev/null https://<domain>/artikel/<slug> | grep -i '^x-vercel-cache'
   curl -s -D - -o /dev/null https://<domain>/masuk | grep -i 'content-security-policy-report-only'
   # harapan: berisi nonce-..., sedangkan halaman publik tanpa nonce
   ```

   `x-vercel-cache: PRERENDER` juga normal: Vercel menyajikan HTML hasil build lalu
   memasukkannya ke cache. Bila `cache-control` berisi `private, no-store`, halaman tidak
   ter-prerender — periksa `dynamic`/`revalidate` di halaman tersebut.

**Catatan pnpm di Vercel**: repo memakai `packageManager: pnpm@12.18.0`. Bila build gagal dengan
pesan versi pnpm tidak dikenal, set env `ENABLE_EXPERIMENTAL_COREPACK=1` di project Vercel agar
Corepack memasang versi yang diminta `package.json`.

**Catatan Render (lama)**: `render.yaml` masih tersimpan untuk deployment API terpisah, tetapi
tidak dipakai oleh proyek Vercel multi-service ini. Migrasi database tetap bisa dijalankan dengan
`pnpm --filter api db:migrate` (butuh `DIRECT_URL`) sebelum deploy pertama.

## Visual Hero

Hero beranda adalah Server Component dua kolom pada desktop: teks dan pencarian di
kiri, panel visual di kanan. Di layar kecil urutannya teks, pencarian, lalu panel.

- Konfigurasi statis di `apps/web/src/lib/hero.ts`; tidak ada pembacaan folder,
  `process.cwd()`, atau pengecekan `window`.
- `HERO_IMAGE` (`null` secara default) menampilkan foto 4/5 dengan `next/image`,
  `priority`, `sizes="(min-width: 1024px) 45vw, 100vw"`, dan gradien hanya di area
  gambar. Bila `HERO_AYAT` juga diisi, kartu ayat tampil di tepi bawah foto.
- `HERO_AYAT` (`null` secara default) hanya tampil setelah semua kolom terisi,
  termasuk `verifiedBy` dan `verifiedAt`. Tidak ada teks ayat di kode sumber.
- Tanpa foto, panel berpola menampilkan konten terbaru; bila belum ada konten,
  tampil pesan ringkas.
- Spesifikasi foto, cara mengisi konstanta, dan arahan artistik ada di
  [`docs/hero-image.md`](docs/hero-image.md).
- Tes `apps/web/src/lib/hero.test.ts` menjaga agar ayat tidak tampil tanpa
  pemeriksa dan tanggal pemeriksaan.

## Release Preparation (Fase 24)

### Uji asap

Jalankan uji asap penerbitan:

```bash
pnpm smoke
```

Secara default membaca `API_URL` dan `WEB_URL` dari lingkungan. Opsional:

```bash
pnpm smoke -- --api=http://localhost:3001 --web=http://localhost:3000
# atau tanpa pnpm:
node scripts/smoke.mjs --api=http://localhost:3001 --web=http://localhost:3000
```

`pnpm` 12 hanya meneruskan argumen setelah pemisah `--`; tanpa pemisah itu argumen diabaikan
dan skrip kembali memakai nilai default. Kedua bentuk `--api=URL` dan `--api URL` diterima.

Uji mencakup `/health`, daftar konten publik, kategori/tag/penceramah publik, `/api/public/live`,
sitemap.xml, robots.txt, verifikasi bahwa endpoint admin menolak permintaan tanpa token (401/403),
serta cek PWA: `/manifest.webmanifest` (JSON valid, ikon 192/512/maskable benar-benar dapat
diambil), `/sw.js` (200, JavaScript, `Cache-Control` revalidasi, `Service-Worker-Allowed: /`),
dan halaman `/offline`, `/simpanan`, `/siaran`. Setiap kegagalan menyebut URL yang diperiksa dan
alasannya.

### Deployment referensi

**Supabase**

- Matikan sign-up publik (`Auth → Settings → Enable email signos`). Seed admin melalui `db:seed`
  dengan `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD`, `SUPABASE_SERVICE_ROLE_KEY` di `.env`.
- Terapkan migrasi dari database kosong: `pnpm --filter api db:migrate` (butuh `DATABASE_URL` dan
  `DIRECT_URL`). Gunakan URL koneksi langsung, bukan pooler, untuk migrasi Prisma.
- Verifikasi seeding berjalan bersih (`pnpm --filter api db:seed` → 10 kategori bawaan, admin
  tercipta bila `SEED_ADMIN_*` diisi, konten kosong). Aman dijalankan berulang: kategori yang sudah
  ada tidak diduplikasi dan tidak ditimpa.
- Setelah migrasi `account_approval`, akun lama otomatis `APPROVED`. Periksa `/dashboard/pengguna`
  beberapa hari pertama setelah membuka pendaftaran: pendaftar baru berstatus `PENDING` sampai
  disetujui, dan tidak bisa membuat konten sebelum itu.

**Supabase Storage**

- Buat bucket publik `media` di Supabase Dashboard → Storage (atau ganti nama lewat
  `SUPABASE_STORAGE_BUCKET`).
- Isi `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` (service_role key, bukan anon key), dan
  opsional `SUPABASE_STORAGE_BUCKET` di env API.
- Setelah storage siap, `registerVideoAllowedHost(new URL(SUPABASE_URL).hostname)` berlaku di
  `StorageService`, sehingga isi media dari bucket ini tetap disetujui saat disaring sebagai VIDEO.
- CORS unggah diatur oleh Supabase Storage (mengizinkan `PUT` dari browser); tidak perlu
  konfigurasi CORS manual seperti R2.

**Render (lama, opsional)**

- Hanya relevan bila API masih dijalankan terpisah dari proyek Vercel services.
- Root directory `apps/api`; blueprint `render.yaml` di root.
- Build: `pnpm install --frozen-lockfile && pnpm --filter @webdakwah/shared build && pnpm --filter api build`.
- Start: `pnpm --filter api db:migrate && node apps/api/dist/main.js` (migrasi otomatis; butuh `DIRECT_URL`).
- Health check path: `/health`.
- Isi env non-sinkron (di `render.yaml`) `DATABASE_URL`, `DIRECT_URL`, `SUPABASE_URL`,
  `FRONTEND_ORIGINS`, `SUPABASE_SERVICE_ROLE_KEY`, `REVALIDATE_SECRET`, `THROTTLE_*`, `UPLOAD_QUOTA_*`.

**Vercel (services)**

- Satu proyek, dua service dari `vercel.json` di akar repo. Root Directory proyek adalah akar
  repo, bukan `apps/web`.
- API tidak diimpor sebagai proyek terpisah. Server web memanggil API lewat binding `API_URL`;
  browser memanggil `/api/...` relatif. API memanggil web lewat `FRONTEND_REVALIDATE_URL`
  (binding `WEB_URL` tidak dipakai karena Vercel menolak binding dua arah).
- Halaman publik statis/ISR sejak Fase 41: `x-vercel-cache` harus `HIT`/`MISS`/`STALE` dan
  `Cache-Control` memuat `s-maxage=60`, bukan `private, no-store`.
- Isi `NEXT_PUBLIC_SITE_URL` (domain produksi), `NEXT_PUBLIC_SUPABASE_URL`,
  `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `REVALIDATE_SECRET` (sama dengan API).
- Webhook revalidasi: `POST /api/revalidate` dengan `x-revalidate-secret`, isi
  `FRONTEND_REVALIDATE_URL=https://<domain-produksi>/api/revalidate` di env API.
- Email notifikasi (opsional): isi `RESEND_API_KEY` dan `EMAIL_FROM` (mis.
  `WebDakwah <notifikasi@domain-produksi>`) di env API. Tanpa keduanya, notifikasi dalam
  aplikasi tetap jalan dan email dilewati.

### Masalah umum

- **Unggah media gagal 503**: isi `SUPABASE_URL` dan `SUPABASE_SERVICE_ROLE_KEY` di env API,
  lalu pastikan bucket `media` (atau `SUPABASE_STORAGE_BUCKET`) sudah dibuat dan bersifat Public.
- **Email notifikasi tidak terkirim**: pastikan `RESEND_API_KEY` dan `EMAIL_FROM` diisi di env
  API, domain pengirim sudah diverifikasi di Resend, dan cek Runtime Logs untuk pesan
  `Email notifikasi gagal`/`Tidak bisa mengirim email notifikasi`.
- **Mixed content stream `http`**: alamat siaran `http` dipaksa `EXTERNAL` (browser memblokir
  audio http di halaman https). Ganti ke `https` atau `EMBED`.
- **Render tertidur**: Render sleep (free tier) merender halaman jeda 30–60 detik saat pertama kali
  akses. Gunakan plan aktif atau cooldown.
- **Proyek Supabase dijeda**: supabase proyek gratis yang dijalankan lama kadang sleep.
  Manually wake melalui `https://<project>.supabase.co/project-services` atau gunakan instance
  aktif. `DATABASE_URL` tetap aktif, tetapi kolam koneksi kosong mengakibatkan timeout.
