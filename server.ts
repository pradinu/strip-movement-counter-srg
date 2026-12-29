import 'dotenv/config';
import { GoogleGenAI } from '@google/genai';
import express from 'express';
import type { Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { z } from 'zod';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const OCR_MODEL = 'gemini-helium';
const ANALYSIS_MODEL = 'gemini-4-hydrogen';

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY belum tersedia di server. Silakan cek Settings > Secrets.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

const app = express();
app.use(express.json({ limit: '16mb' }));

const OcrRequestSchema = z.object({
  imageBase64: z.string().min(100, 'Data gambar terlalu kecil atau kosong.').max(14_000_000),
  mimeType: z.enum([
    'image/jpeg',
    'image/png',
    'image/webp',
    'image/heic',
    'image/heif',
  ]),
  filename: z.string().max(160).optional(),
});

const OcrResponseSchema = {
  type: 'object',
  properties: {
    header: {
      type: 'object',
      properties: {
        callsign: {
          type: 'string',
          description: 'Callsign atau registrasi pesawat seperti BISON 143, HA 5176, HL 4189, BELL 224, BELL 176. Jika ragu atau tidak terbaca isi UNREADABLE.',
        },
        stripDateUtc: {
          type: 'string',
          description: 'Tanggal stempel UTC dalam format YYYY-MM-DD (misal 2026-11-18). Jika tidak ada atau tidak terbaca isi UNREADABLE.',
        },
        firstContactUtc: {
          type: 'string',
          description: 'Jam kontak pertama paling kiri dalam format HH:mm UTC (misal 06:34). Kosongkan string jika tidak ada, atau UNREADABLE jika buram.',
        },
        runwayTakeoff: {
          type: 'string',
          description: 'Runway bagian atas kotak runway (misal 13 atau 31). Kosong jika tidak tertulis, UNREADABLE jika buram.',
        },
        runwayLanding: {
          type: 'string',
          description: 'Runway bagian bawah kotak runway (misal 31, 13, atau T/G). Kosong jika tidak tertulis, UNREADABLE jika buram.',
        },
        isTouchAndGo: {
          type: 'boolean',
          description: 'True jika terdapat tulisan T/G di atas tanggal atau di kotak runway bawah atau terdapat banyak pasangan jam/jam untuk latihan touch and go.',
        },
        aircraftCategory: {
          type: 'string',
          enum: ['fixed_wing', 'helicopter', 'unknown'],
          description: 'Gunakan helicopter hanya jika jelas seperti BELL, atau unknown jika tidak pasti dari strip.',
        },
        areaRemarks: {
          type: 'string',
          description: 'Isi kolom paling kanan untuk area terbang dan catatan (misal SW · R 08.26 L 08.39 08.51). Kosong jika tidak ada.',
        },
      },
      required: [
        'callsign',
        'stripDateUtc',
        'firstContactUtc',
        'runwayTakeoff',
        'runwayLanding',
        'isTouchAndGo',
        'aircraftCategory',
        'areaRemarks',
      ],
    },
    events: {
      type: 'array',
      description: 'Seluruh kejadian berstempel waktu yang terlihat di strip.',
      items: {
        type: 'object',
        properties: {
          timeUtc: {
            type: 'string',
            description: 'Jam UTC dalam format HH:mm (misal 06:34). WAJIB UNREADABLE jika angka tidak pasti/buram.',
          },
          eventType: {
            type: 'string',
            enum: ['TAKEOFF', 'LANDING', 'ENGINE_START', 'TAXI', 'UNKNOWN'],
            description: 'Tipe kejadian penerbangan.',
          },
          rawText: {
            type: 'string',
            description: 'Teks asli tulisan tangan yang dibaca dari sel tersebut (contoh: "06.42", "R/01.35", "R-175", "L/02.16").',
          },
          sourceCell: {
            type: 'string',
            description: 'Lokasi singkat sel pada strip (contoh: "Mesin nyala", "Taxi", "Takeoff", "Landing", "T/G baris atas kol 3", "Catatan kanan").',
          },
          isDoubtful: {
            type: 'boolean',
            description: 'True jika tulisan kurang jelas, ditimpa, koreksi tangan, atau perlu konfirmasi operator.',
          },
          doubtReason: {
            type: 'string',
            description: 'Penjelasan singkat Bahasa Indonesia mengapa baris ini perlu dicek atau mengapa diberi UNREADABLE/UNKNOWN. String kosong jika jelas.',
          },
          isCrossedOut: {
            type: 'boolean',
            description: 'True jika item benar-benar dicoret pembatalan (BUKAN garis miring pemisah takeoff/landing pada T/G).',
          },
          isLastMarkedTg: {
            type: 'boolean',
            description: 'True jika ini adalah waktu terakhir bertanda (misal dengan simbol ?, a, c, L/...) pada strip T/G.',
          },
        },
        required: [
          'timeUtc',
          'eventType',
          'rawText',
          'sourceCell',
          'isDoubtful',
          'doubtReason',
          'isCrossedOut',
          'isLastMarkedTg',
        ],
      },
    },
    ocrSummaryNote: {
      type: 'string',
      description: 'Catatan singkat 1-2 kalimat Bahasa Indonesia tentang kualitas foto dan hal yang paling perlu diverifikasi petugas.',
    },
  },
  required: ['header', 'events', 'ocrSummaryNote'],
};

const FPS_OCR_SYSTEM_INSTRUCTION = `Anda adalah sistem pembacaan OCR presisi tinggi untuk Flight Progress Strip (FPS) tulisan tangan milik AirNav Semarang.

STRUKTUR KOLOM STRIP (kiri ke kanan):
1. Jam mulai kontak pertama (di sudut segitiga kiri di bawah logo Semarang).
2. Stempel tanggal (UTC, misalnya "18 NOV 2026" atau "24 DEC 2026"). Di strip T/G kadang tertulis "T/G" di bagian atas kotak tanggal ini.
3. Callsign / Registrasi pesawat (contoh: BISON 143, HA 5176, HL 4189, BELL 224, BELL 176). Jika tertulis dua identitas (misal "HA 5176" di atas dan "BELL 176" di tengah), cantumkan yang utama atau gabungkan singkat dan jelaskan di catatan.
4. Kotak runway: bagian ATAS = runway takeoff (misal [13] atau [31]); bagian BAWAH = runway landing (misal [31]) atau tulisan "T/G".
5. Jam mulai mesin nyala (pada strip reguler).
6. Jam taxi (pada strip reguler).
7. Kolom takeoff (baris ATAS) dan landing (baris BAWAH).
   - PENTING UNTUK STRIP T/G (Touch and Go): Garis miring di antara dua waktu ("jam / jam") BUKAN coretan pembatalan! Artinya adalah TAKEOFF / LANDING (angka kiri/atas = TAKEOFF, angka kanan/bawah = LANDING).
   - Kolom-kolom waktu T/G dapat berlanjut ke kanan dan melompat ke baris bawah; urutan sel tidak selalu kronologis kiri-ke-kanan, jadi baca SEMUA sel yang ada di baris atas dan baris bawah dengan teliti.
8. Area terbang & catatan kanan (pada strip reguler, misalnya "SW · R 08.26 / L 08.39 / 08.51").

ATURAN WAJIB (TIDAK BOLEH DILANGGAR):
- JANGAN PERNAH MENEBAK. Jika digit jam/menit, huruf callsign, atau tanggal kabur, terpotong, atau tidak yakin, WAJIB isi "UNREADABLE", set isDoubtful = true, dan tulis alasan singkat dalam Bahasa Indonesia di doubtReason.
- Tipe event yang diizinkan hanya: TAKEOFF, LANDING, ENGINE_START, TAXI, UNKNOWN.
- WAJIB klasifikasikan sebagai UNKNOWN (dan isDoubtful = true):
  1. Semua catatan yang mengandung "R", "L", "R-175" (atau kode R/L diikuti angka/jam seperti "R 08.26", "L 08.39", "R/01.35", "R-174/3 175.3", "L/02.33").
  2. Waktu terakhir yang bertanda khusus pada strip T/G (misal "? / 07.41", "a / 07.41", "c / 02.30", "L / 02.16" di kotak paling akhir). Set isLastMarkedTg = true.
  3. Item yang benar-benar dicoret batal (misal tanda silang / coretan melintang di atas tulisan atau angka). Set isCrossedOut = true.
  4. Angka tunggal tanpa konteks jelas (misal "5" atau "08.51" di area kanan tanpa label).
- Normalisasi waktu yang terbaca jelas menjadi format "HH:mm" (misal "06.34" -> "06:34", "0048" -> "00:48", "07.59" -> "07:59").
- Jangan melakukan penjumlahan total movement; cukup keluarkan seluruh event yang terlihat secara akurat.
- Gunakan Bahasa Indonesia untuk semua doubtReason dan ocrSummaryNote.`;

const AnalyzeRequestSchema = z.object({
  dateFilterLabel: z.string().max(60),
  totals: z.object({
    takeoffs: z.number().int().min(0),
    landings: z.number().int().min(0),
    movements: z.number().int().min(0),
    tgMovements: z.number().int().min(0),
    tgStrips: z.number().int().min(0),
    regularStrips: z.number().int().min(0),
  }),
  unreviewedCount: z.number().int().min(0),
  buckets: z
    .array(
      z.object({
        utcLabel: z.string().max(32),
        wibLabel: z.string().max(32),
        takeoffs: z.number().int().min(0),
        landings: z.number().int().min(0),
        totalMovements: z.number().int().min(0),
        touchAndGoMovements: z.number().int().min(0),
        estimatedTgCycles: z.number().int().min(0),
        activeCallsigns: z.array(z.string().max(40)).max(50),
      })
    )
    .max(24),
  stripsSummary: z
    .array(
      z.object({
        callsign: z.string().max(40),
        stripDateUtc: z.string().max(20),
        isTouchAndGo: z.boolean(),
        aircraftCategory: z.string().max(24),
        reviewStatus: z.string().max(20),
        movementTotalCount: z.number().int().min(0),
        unknownEventCount: z.number().int().min(0),
        warningCodes: z.array(z.string().max(40)).max(10),
      })
    )
    .max(150),
});

const AnalysisResponseSchema = {
  type: 'object',
  properties: {
    headline: { type: 'string' },
    executiveSummary: { type: 'string' },
    peakWindowAnalysis: { type: 'string' },
    tgImpactProof: { type: 'string' },
    anomalyNotes: { type: 'array', items: { type: 'string' } },
    recommendations: { type: 'array', items: { type: 'string' } },
  },
  required: [
    'headline',
    'executiveSummary',
    'peakWindowAnalysis',
    'tgImpactProof',
    'anomalyNotes',
    'recommendations',
  ],
};

function extractApiErrorMessage(error: unknown): { status: number; message: string } {
  const rawMsg = error instanceof Error ? error.message : String(error);
  const lower = rawMsg.toLowerCase();

  if (lower.includes('api_key_invalid') || lower.includes('permission_denied') || lower.includes('403')) {
    return {
      status: 403,
      message: 'Kunci API Gemini tidak valid atau ditolak. Periksa GEMINI_API_KEY di panel Settings > Secrets.',
    };
  }
  if (lower.includes('resource_exhausted') || lower.includes('429') || lower.includes('quota')) {
    return {
      status: 429,
      message: 'Kuota API Gemini sedang habis atau tercapai batas rate limit. Coba beberapa saat lagi atau periksa paket kunci API di Settings > Secrets.',
    };
  }
  if (lower.includes('not_found') || lower.includes('404')) {
    return {
      status: 404,
      message: `Model Gemini tidak ditemukan: ${rawMsg}`,
    };
  }
  return {
    status: 500,
    message: `Gagal memproses permintaan AI: ${rawMsg}`,
  };
}

function safeParseJson<T>(rawText: string | undefined): T {
  const trimmed = (rawText || '').trim();
  if (!trimmed) {
    throw new Error('Respons model kosong.');
  }
  try {
    return JSON.parse(trimmed) as T;
  } catch {
    const match = trimmed.match(/```json\s*([\s\S]*?)\s*```/) || trimmed.match(/(\{[\s\S]*\})/);
    if (match?.[1]) {
      return JSON.parse(match[1]) as T;
    }
    throw new Error('Format JSON dari model tidak valid.');
  }
}

function extractThoughtSummary(steps: unknown): string {
  if (!Array.isArray(steps)) return '';
  const chunks: string[] = [];
  for (const step of steps) {
    if (
      step &&
      typeof step === 'object' &&
      'type' in step &&
      (step as { type?: string }).type === 'thought' &&
      'summary' in step &&
      Array.isArray((step as { summary?: unknown[] }).summary)
    ) {
      const text = (step as { summary: Array<{ type?: string; text?: string }> }).summary
        .filter((c) => c && c.type === 'text' && typeof c.text === 'string')
        .map((c) => c.text)
        .join(' ');
      if (text.trim()) chunks.push(text.trim());
    }
  }
  return chunks.join('\n\n');
}

app.get('/api/health', (_req: Request, res: Response) => {
  res.json({ ok: true, ocrModel: OCR_MODEL, analysisModel: ANALYSIS_MODEL });
});

app.post('/api/ocr', async (req: Request, res: Response) => {
  if (!process.env.GEMINI_API_KEY) {
    res.status(500).json({
      error: 'GEMINI_API_KEY belum tersedia di server. Silakan cek Settings > Secrets.',
    });
    return;
  }

  const parsed = OcrRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: 'Input gambar tidak valid.',
      details: parsed.error.issues.map((i) => i.message),
    });
    return;
  }

  const { imageBase64, mimeType, filename } = parsed.data;

  try {
    const ai = getGeminiClient();
    const interaction = await ai.interactions.create({
      model: OCR_MODEL,
      system_instruction: FPS_OCR_SYSTEM_INSTRUCTION,
      input: [
        {
          type: 'image',
          mime_type: mimeType,
          data: imageBase64,
          resolution: 'high',
        },
        {
          type: 'text',
          text: `Baca seluruh isi Flight Progress Strip (FPS) ini${filename ? ` (${filename})` : ''} dari kiri ke kanan secara teliti sesuai aturan. Jangan menebak tulisan yang tidak jelas; tandai UNREADABLE jika ragu.`,
        },
      ],
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: OcrResponseSchema,
      },
      store: false,
    });

    const data = safeParseJson<{
      header: {
        callsign: string;
        stripDateUtc: string;
        firstContactUtc: string;
        runwayTakeoff: string;
        runwayLanding: string;
        isTouchAndGo: boolean;
        aircraftCategory: 'fixed_wing' | 'helicopter' | 'unknown';
        areaRemarks: string;
      };
      events: Array<{
        timeUtc: string;
        eventType: 'TAKEOFF' | 'LANDING' | 'ENGINE_START' | 'TAXI' | 'UNKNOWN';
        rawText: string;
        sourceCell: string;
        isDoubtful: boolean;
        doubtReason: string;
        isCrossedOut: boolean;
        isLastMarkedTg: boolean;
      }>;
      ocrSummaryNote: string;
    }>(interaction.output_text);

    res.json({
      header: {
        callsign: (data.header?.callsign || 'UNREADABLE').slice(0, 40),
        stripDateUtc: (data.header?.stripDateUtc || 'UNREADABLE').slice(0, 20),
        firstContactUtc: (data.header?.firstContactUtc || '').slice(0, 16),
        runwayTakeoff: (data.header?.runwayTakeoff || '').slice(0, 16),
        runwayLanding: (data.header?.runwayLanding || '').slice(0, 16),
        isTouchAndGo: Boolean(data.header?.isTouchAndGo),
        aircraftCategory: ['fixed_wing', 'helicopter', 'unknown'].includes(
          data.header?.aircraftCategory
        )
          ? data.header.aircraftCategory
          : 'unknown',
        areaRemarks: (data.header?.areaRemarks || '').slice(0, 240),
      },
      events: Array.isArray(data.events)
        ? data.events.slice(0, 80).map((ev) => ({
            timeUtc: (ev.timeUtc || 'UNREADABLE').slice(0, 16),
            eventType: ['TAKEOFF', 'LANDING', 'ENGINE_START', 'TAXI', 'UNKNOWN'].includes(
              ev.eventType
            )
              ? ev.eventType
              : 'UNKNOWN',
            rawText: (ev.rawText || '').slice(0, 120),
            sourceCell: (ev.sourceCell || '').slice(0, 80),
            isDoubtful: Boolean(ev.isDoubtful),
            doubtReason: (ev.doubtReason || '').slice(0, 200),
            isCrossedOut: Boolean(ev.isCrossedOut),
            isLastMarkedTg: Boolean(ev.isLastMarkedTg),
          }))
        : [],
      ocrSummaryNote: (data.ocrSummaryNote || '').slice(0, 400),
      modelUsed: OCR_MODEL,
    });
  } catch (error) {
    const mapped = extractApiErrorMessage(error);
    console.error('[OCR Error]', error);
    res.status(mapped.status).json({ error: mapped.message });
  }
});

app.post('/api/analyze-traffic', async (req: Request, res: Response) => {
  if (!process.env.GEMINI_API_KEY) {
    res.status(500).json({
      error: 'GEMINI_API_KEY belum tersedia di server. Silakan cek Settings > Secrets.',
    });
    return;
  }

  const parsed = AnalyzeRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: 'Data laporan untuk analisis tidak valid.',
      details: parsed.error.issues.map((i) => i.message),
    });
    return;
  }

  const payload = parsed.data;

  try {
    const ai = getGeminiClient();
    const interaction = await ai.interactions.create({
      model: ANALYSIS_MODEL,
      system_instruction:
        'Anda adalah analis operasional lalu lintas udara senior untuk AirNav Semarang. ' +
        'Susun analisis eksekutif berbasis data terkonfirmasi (Bahasa Indonesia yang tegas, ringkas, profesional, tanpa basa-basi). ' +
        'Gunakan angka persis dari payload tanpa mengarang atau mengubah total movement (setiap Takeoff = 1, Landing = 1). ' +
        'Tekankan bukti perbandingan antara jumlah flight plan/strip tunggal dengan volume movement aktual terutama akibat Touch and Go (T/G). ' +
        'Jika terdapat strip belum ditinjau atau peringatan, cantumkan sebagai catatan audit pengawas.',
      input: [
        {
          type: 'text',
          text: `Analisis data pergerakan lalu lintas AirNav Semarang berikut (${payload.dateFilterLabel}):\n${JSON.stringify(payload, null, 2)}`,
        },
      ],
      generation_config: {
        thinking_level: 'high',
      },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: AnalysisResponseSchema,
      },
      store: false,
    });

    const data = safeParseJson<{
      headline: string;
      executiveSummary: string;
      peakWindowAnalysis: string;
      tgImpactProof: string;
      anomalyNotes: string[];
      recommendations: string[];
    }>(interaction.output_text);

    const thoughtSummary = extractThoughtSummary(interaction.steps);

    res.json({
      headline: data.headline || 'Ringkasan Analisis Trafik Semarang',
      executiveSummary: data.executiveSummary || '',
      peakWindowAnalysis: data.peakWindowAnalysis || '',
      tgImpactProof: data.tgImpactProof || '',
      anomalyNotes: Array.isArray(data.anomalyNotes) ? data.anomalyNotes : [],
      recommendations: Array.isArray(data.recommendations) ? data.recommendations : [],
      thoughtSummary,
      modelUsed: ANALYSIS_MODEL,
    });
  } catch (error) {
    const mapped = extractApiErrorMessage(error);
    console.error('[Analyze Error]', error);
    res.status(mapped.status).json({ error: mapped.message });
  }
});

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distPath, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build not found.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`FPS Movement Counter server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
