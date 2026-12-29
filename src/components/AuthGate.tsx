import { useState } from 'react';
import { signInWithPopup } from 'firebase/auth';
import { PlaneTakeoff, ScanLine, FileSpreadsheet, ShieldCheck } from 'lucide-react';
import { auth, googleProvider } from '../lib/firebase';

export function AuthGate() {
  const [signingIn, setSigningIn] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleGoogleLogin = async () => {
    setSigningIn(true);
    setErrorMsg(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('popup-closed-by-user')) {
        setErrorMsg('Jendela masuk Google ditutup sebelum selesai.');
      } else if (msg.includes('popup-blocked')) {
        setErrorMsg('Popup login diblokir browser. Izinkan popup untuk situs ini lalu coba lagi.');
      } else {
        setErrorMsg(`Gagal masuk dengan Google: ${msg}`);
      }
    } finally {
      setSigningIn(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-between">
      <header className="px-6 py-4 border-b border-slate-200 bg-white">
        <div className="max-w-5xl mx-auto flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-sky-700 text-white flex items-center justify-center shrink-0">
              <PlaneTakeoff className="w-4 h-4" />
            </div>
            <span className="font-display font-bold text-base tracking-tight text-slate-900 whitespace-nowrap">
              FPS Movement Counter
            </span>
          </div>
          <span className="text-xs font-medium text-slate-500 whitespace-nowrap">
            AirNav Semarang
          </span>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-6 py-10">
        <div className="w-full max-w-4xl grid lg:grid-cols-12 gap-8 items-stretch">
          <section className="lg:col-span-7 flex flex-col justify-center">
            <p className="text-xs font-semibold text-sky-700 mb-3">
              Operasional Menara Kontrol · UTC &amp; WIB
            </p>
            <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 leading-tight mb-4">
              Pencatat Pergerakan Flight Progress Strip Berbasis OCR
            </h1>
            <p className="text-base text-slate-600 leading-relaxed max-w-xl mb-8">
              Pindai foto strip tulisan tangan, tinjau jam takeoff dan landing berdampingan dengan
              foto yang dapat diperbesar, lalu rekam pergerakan Touch &amp; Go secara akurat dalam
              satu log tim bersama.
            </p>

            <div className="grid sm:grid-cols-3 gap-5 border-t border-slate-200 pt-6">
              <div>
                <ScanLine className="w-4 h-4 text-sky-700 mb-2" />
                <p className="text-sm font-semibold text-slate-900 mb-1">OCR Resolusi Tinggi</p>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Membaca pasangan T/G, tidak menebak teks kabur, dan menandai item UNKNOWN.
                </p>
              </div>
              <div>
                <ShieldCheck className="w-4 h-4 text-sky-700 mb-2" />
                <p className="text-sm font-semibold text-slate-900 mb-1">Konfirmasi Berlapis</p>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Peringatan otomatis untuk urutan tak berselang dan potensi duplikasi strip.
                </p>
              </div>
              <div>
                <FileSpreadsheet className="w-4 h-4 text-sky-700 mb-2" />
                <p className="text-sm font-semibold text-slate-900 mb-1">Laporan Per Jam</p>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Rekap UTC/WIB, grafik kepadatan trafik, ekspor CSV Excel, dan analisis mendalam.
                </p>
              </div>
            </div>
          </section>

          <section className="lg:col-span-5 flex flex-col justify-center">
            <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-7">
              <h2 className="text-lg font-bold text-slate-900 mb-2">
                Masuk ke Log Tim Bersama
              </h2>
              <p className="text-sm text-slate-600 leading-relaxed mb-6">
                Gunakan akun Google Anda untuk memindai strip, mengonfirmasi data, dan mengakses
                laporan pergerakan tim AirNav Semarang.
              </p>

              <button
                type="button"
                onClick={handleGoogleLogin}
                disabled={signingIn}
                className="w-full min-h-[48px] px-4 rounded-xl bg-sky-700 hover:bg-sky-800 disabled:bg-slate-300 text-white text-sm font-semibold flex items-center justify-center gap-3 transition-colors cursor-pointer"
              >
                <span className="w-5 h-5 rounded-full bg-white text-slate-900 flex items-center justify-center font-bold text-xs">
                  G
                </span>
                <span>{signingIn ? 'Membuka Google Sign-In…' : 'Masuk dengan Google'}</span>
              </button>

              {errorMsg && (
                <div
                  role="alert"
                  className="mt-4 p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800 leading-relaxed"
                >
                  {errorMsg}
                </div>
              )}

              <div className="mt-6 pt-5 border-t border-slate-100 text-xs text-slate-500 leading-relaxed">
                Kunci API pemrosesan AI dikelola sepenuhnya di sisi server. Seluruh data hitungan
                movement diverifikasi oleh petugas sebelum masuk ke laporan resmi.
              </div>
            </div>
          </section>
        </div>
      </main>

      <footer className="px-6 py-4 border-t border-slate-200 bg-white text-center text-xs text-slate-500">
        FPS Movement Counter · AirNav Semarang · Waktu standar UTC dan WIB (UTC+7)
      </footer>
    </div>
  );
}
