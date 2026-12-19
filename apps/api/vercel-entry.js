// Entry point Vercel: impor hasil `nest build` (JavaScript biasa yang sudah
// memuat metadata dekorator), bukan sumber TypeScript berdekorator.
// Lihat vercel/vercel#17712: tracing ke file .ts berdekorator melewatkan
// impor, sehingga symlink node_modules hilang dan fungsi gagal saat start.
import './dist/main.js';
