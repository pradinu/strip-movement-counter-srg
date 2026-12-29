import { X } from 'lucide-react';
import { STRIP_GUIDE_IMAGES } from '../data/samples';

interface Props {
  open: boolean;
  onClose: () => void;
}

export function StripGuideSheet({ open, onClose }: Props) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end lg:items-center justify-center bg-slate-900/50 backdrop-blur-xs"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Panduan kolom Flight Progress Strip"
    >
      <div
        className="w-full lg:max-w-3xl max-h-[88vh] bg-white rounded-t-3xl lg:rounded-2xl border border-slate-200 flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="w-10 h-1.5 bg-slate-300 rounded-full mx-auto mt-3 lg:hidden" />

        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Panduan Kolom Strip &amp; Aturan Pembacaan
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Referensi tata letak strip AirNav Semarang
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup panduan"
            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-6">
          <div className="grid sm:grid-cols-2 gap-4 text-xs text-slate-700 leading-relaxed bg-slate-50 border border-slate-200 rounded-xl p-4">
            <div>
              <p className="font-semibold text-slate-900 mb-1.5">Urutan Kolom Kiri ke Kanan</p>
              <ol className="list-decimal list-inside space-y-1">
                <li>Jam mulai kontak pertama</li>
                <li>Stempel tanggal (UTC) / penanda T/G</li>
                <li>Callsign atau registrasi pesawat</li>
                <li>Kotak runway (atas: takeoff, bawah: landing / T/G)</li>
                <li>Jam mulai mesin nyala</li>
                <li>Jam taxi</li>
                <li>Takeoff (atas) / Landing (bawah)</li>
                <li>Area terbang dan catatan</li>
              </ol>
            </div>
            <div>
              <p className="font-semibold text-slate-900 mb-1.5">Aturan Wajib Validasi</p>
              <ul className="list-disc list-inside space-y-1">
                <li>
                  Pada strip T/G, format <span className="font-mono">jam / jam</span> berarti{' '}
                  <strong>takeoff / landing</strong> (bukan coretan).
                </li>
                <li>Tulisan buram wajib menjadi <span className="font-mono">UNREADABLE</span>.</li>
                <li>Urutan waktu diurutkan kronologis; jika menit sama, <strong>LANDING dahulu</strong>.</li>
                <li>
                  Penanda <span className="font-mono">R</span>, <span className="font-mono">L</span>,{' '}
                  <span className="font-mono">R-175</span>, waktu terakhir bertanda pada T/G, dan
                  item tercoret berstatus <strong>UNKNOWN</strong>.
                </li>
                <li>Hitungan resmi: <strong>Takeoff = 1</strong>, <strong>Landing = 1</strong>.</li>
              </ul>
            </div>
          </div>

          {STRIP_GUIDE_IMAGES.map((item) => (
            <figure key={item.id} className="space-y-2">
              <figcaption>
                <p className="text-sm font-semibold text-slate-900">{item.title}</p>
                <p className="text-xs text-slate-600">{item.caption}</p>
              </figcaption>
              <div className="border border-slate-200 rounded-xl bg-slate-100 overflow-x-auto p-2">
                <img
                  src={item.assetPath}
                  alt={item.title}
                  referrerPolicy="no-referrer"
                  className="w-full h-auto min-w-[540px] rounded-lg object-contain"
                />
              </div>
            </figure>
          ))}
        </div>

        <div className="px-5 py-3.5 border-t border-slate-200 bg-white pb-safe">
          <button
            type="button"
            onClick={onClose}
            className="w-full min-h-[44px] rounded-xl bg-sky-700 hover:bg-sky-800 text-white text-sm font-semibold transition-colors cursor-pointer"
          >
            Mengerti, Tutup Panduan
          </button>
        </div>
      </div>
    </div>
  );
}
