import { SampleStrip } from '../types/fps';

export const SAMPLE_STRIPS: SampleStrip[] = [
  {
    id: 'sample-1',
    label: 'BISON 143',
    subtitle: '24 Dec 2026 · Reguler · Rwy [13]/[31]',
    callsignHint: 'BISON 143',
    isTgHint: false,
    assetPath: '/assets/aistudio/sample__1__7f70524c.png',
  },
  {
    id: 'sample-2',
    label: 'HA 5176',
    subtitle: '18 Nov 2026 · T/G · Rwy [31]',
    callsignHint: 'HA 5176',
    isTgHint: true,
    assetPath: '/assets/aistudio/sample__2__5dfe66f5.png',
  },
  {
    id: 'sample-3',
    label: 'HL 4189',
    subtitle: '18 Nov 2026 · T/G · Rwy [13]',
    callsignHint: 'HL 4189',
    isTgHint: true,
    assetPath: '/assets/aistudio/sample__3__ab751f21.png',
  },
  {
    id: 'sample-4',
    label: 'BELL 224',
    subtitle: '18 Nov 2026 · T/G + R/L/R-175',
    callsignHint: 'BELL 224',
    isTgHint: true,
    assetPath: '/assets/aistudio/sample__4__1aa4c717.png',
  },
  {
    id: 'sample-5',
    label: 'HA 5176 / BELL 176',
    subtitle: '18 Nov 2026 · T/G · Rwy [13]',
    callsignHint: 'BELL 176',
    isTgHint: true,
    assetPath: '/assets/aistudio/sample__5__c7461005.png',
  },
];

export const STRIP_GUIDE_IMAGES = [
  {
    id: 'guide-regular',
    title: 'Strip Reguler (Non T/G)',
    caption: 'Kiri ke kanan: jam mulai kontak, tanggal, callsign, runway takeoff/landing, mesin nyala, taxi, takeoff/landing, dan area/catatan.',
    assetPath: '/assets/aistudio/deskripsi_kolom_strip_0f8cfa76.png',
  },
  {
    id: 'guide-tg',
    title: 'Strip Touch and Go (T/G)',
    caption: 'Format jam/jam berarti takeoff / landing (garis miring bukan coretan pembatalan). Waktu terakhir bertanda diperlakukan sebagai UNKNOWN.',
    assetPath: '/assets/aistudio/deskripsi_kolom_strip.png__2__c44353a4.png',
  },
];
