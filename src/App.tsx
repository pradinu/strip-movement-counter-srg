import { useEffect, useState } from 'react';
import { onAuthStateChanged, signOut, User } from 'firebase/auth';
import {
  BarChart3,
  CheckSquare,
  History,
  LogOut,
  PlaneTakeoff,
  ScanLine,
} from 'lucide-react';
import { auth, testFirestoreConnection } from './lib/firebase';
import {
  deleteFlightStripWithEvents,
  fetchStripEvents,
  saveFlightStripWithEvents,
  subscribeTeamStrips,
} from './lib/stripsRepo';
import { deleteLocalStripImage, getLocalStripImage } from './lib/imageStore';
import {
  DraftReviewSession,
  ReviewStatus,
  SavedFlightStrip,
  WarningCode,
} from './types/fps';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AuthGate } from './components/AuthGate';
import { CaptureView } from './components/CaptureView';
import { ConfirmView } from './components/ConfirmView';
import { HistoryView } from './components/HistoryView';
import { ReportView } from './components/ReportView';
import { StripGuideSheet } from './components/StripGuideSheet';

type AppTab = 'capture' | 'confirm' | 'history' | 'report';

function FpsAppShell() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [activeTab, setActiveTab] = useState<AppTab>('capture');
  const [guideOpen, setGuideOpen] = useState(false);

  const [strips, setStrips] = useState<SavedFlightStrip[]>([]);
  const [stripsLoading, setStripsLoading] = useState(false);
  const [stripsError, setStripsError] = useState<string | null>(null);

  const [draft, setDraft] = useState<DraftReviewSession | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    void testFirestoreConnection();
    const unsub = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);
    });
    return unsub;
  }, []);

  useEffect(() => {
    if (!authReady || !user) {
      setStrips([]);
      setStripsLoading(false);
      return;
    }
    setStripsLoading(true);
    setStripsError(null);
    const unsubscribe = subscribeTeamStrips(
      (data) => {
        setStrips(data);
        setStripsLoading(false);
      },
      (err) => {
        setStripsError(err.message);
        setStripsLoading(false);
      }
    );
    return unsubscribe;
  }, [authReady, user]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 3200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const showToast = (msg: string) => setToast(msg);

  const handleExtracted = (newDraft: DraftReviewSession) => {
    setDraft(newDraft);
    setActiveTab('confirm');
    showToast('OCR selesai. Periksa hasil di samping foto strip.');
  };

  const handleOpenSavedStrip = async (strip: SavedFlightStrip) => {
    try {
      const events = await fetchStripEvents(strip.id);
      const localImage = strip.sampleAssetPath
        ? strip.sampleAssetPath
        : await getLocalStripImage(strip.imageFingerprint);

      setDraft({
        stripId: strip.id,
        header: {
          callsign: strip.callsign,
          stripDateUtc: strip.stripDateUtc,
          firstContactUtc: strip.firstContactUtc,
          runwayTakeoff: strip.runwayTakeoff,
          runwayLanding: strip.runwayLanding,
          isTouchAndGo: strip.isTouchAndGo,
          aircraftCategory: strip.aircraftCategory,
          areaRemarks: strip.areaRemarks,
        },
        events,
        imageUrl: localImage,
        imageFingerprint: strip.imageFingerprint,
        sampleAssetPath: strip.sampleAssetPath,
        ocrSummaryNote: '',
        reviewStatus: strip.reviewStatus,
        createdByUid: strip.createdByUid,
      });
      setActiveTab('confirm');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal membuka strip.');
    }
  };

  const handleSaveDraft = async (
    reviewStatus: ReviewStatus,
    warningCodes: WarningCode[]
  ) => {
    if (!draft || !user) return;
    setIsSaving(true);
    try {
      await saveFlightStripWithEvents({
        existingStripId: draft.stripId,
        header: draft.header,
        events: draft.events,
        imageFingerprint: draft.imageFingerprint,
        sampleAssetPath: draft.sampleAssetPath,
        reviewStatus,
        warningCodes,
        userUid: user.uid,
        userDisplayName: user.displayName || user.email?.split('@')[0] || 'Operator',
        existingCreatedByUid: draft.createdByUid,
      });
      setDraft(null);
      setActiveTab(reviewStatus === 'confirmed' ? 'report' : 'history');
      showToast(
        reviewStatus === 'confirmed'
          ? 'Strip dikonfirmasi dan masuk hitungan laporan resmi.'
          : 'Strip disimpan sebagai Perlu Tinjauan.'
      );
    } catch (err) {
      showToast(
        err instanceof Error ? `Gagal menyimpan strip: ${err.message}` : 'Gagal menyimpan strip.'
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteStrip = async (strip: SavedFlightStrip) => {
    try {
      await deleteFlightStripWithEvents(strip.id);
      if (!strip.sampleAssetPath && strip.imageFingerprint) {
        await deleteLocalStripImage(strip.imageFingerprint);
      }
      if (draft?.stripId === strip.id) {
        setDraft(null);
      }
      showToast(`Strip ${strip.callsign} dihapus.`);
    } catch (err) {
      showToast(
        err instanceof Error ? `Gagal menghapus: ${err.message}` : 'Gagal menghapus strip.'
      );
    }
  };

  const handleLogout = async () => {
    await signOut(auth);
    setDraft(null);
    setActiveTab('capture');
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <p className="text-sm font-medium text-slate-600">Memuat sesi akun…</p>
      </div>
    );
  }

  if (!user) {
    return <AuthGate />;
  }

  const navItems: Array<{ key: AppTab; label: string; icon: typeof ScanLine }> = [
    { key: 'capture', label: 'Pindai', icon: ScanLine },
    { key: 'confirm', label: 'Konfirmasi', icon: CheckSquare },
    { key: 'history', label: 'Riwayat', icon: History },
    { key: 'report', label: 'Laporan', icon: BarChart3 },
  ];

  const unreviewedTotal = strips.filter((s) => s.reviewStatus === 'unreviewed').length;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      {/* Compact single-row Top Bar (<=56px on mobile; 3-zone contract on desktop) */}
      <header className="sticky top-0 z-30 h-14 bg-white/95 backdrop-blur-md border-b border-slate-200">
        <div className="max-w-7xl mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={() => setActiveTab('capture')}
            className="flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span className="w-7 h-7 rounded-lg bg-sky-700 text-white flex items-center justify-center shrink-0">
              <PlaneTakeoff className="w-4 h-4" />
            </span>
            <span className="font-display font-bold text-sm sm:text-base tracking-tight text-slate-900 whitespace-nowrap shrink-0">
              FPS Movement Counter
            </span>
          </button>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
            {navItems.map((item) => {
              const isActive = activeTab === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setActiveTab(item.key)}
                  className={`py-1 whitespace-nowrap shrink-0 border-b-2 transition-colors cursor-pointer ${
                    isActive
                      ? 'border-sky-700 text-slate-900 font-semibold'
                      : 'border-transparent hover:text-slate-900'
                  }`}
                >
                  {item.label}
                  {item.key === 'report' && unreviewedTotal > 0 ? ` (${unreviewedTotal})` : ''}
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <span className="hidden lg:inline text-xs text-slate-600 truncate max-w-[140px]">
              {user.displayName || user.email}
            </span>
            <button
              type="button"
              onClick={handleLogout}
              aria-label="Keluar akun Google"
              className="min-h-[38px] px-3 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Keluar</span>
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 py-5 sm:py-7 pb-24 md:pb-10">
        {stripsError && (
          <div
            role="alert"
            className="mb-5 p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800 break-words"
          >
            Gagal memuat log tim Firestore: {stripsError}
          </div>
        )}

        {activeTab === 'capture' && (
          <CaptureView
            onOpenGuide={() => setGuideOpen(true)}
            onExtracted={handleExtracted}
          />
        )}

        {activeTab === 'confirm' && (
          <ConfirmView
            draft={draft}
            existingStrips={strips}
            isSaving={isSaving}
            onUpdateDraft={setDraft}
            onSave={handleSaveDraft}
            onDiscard={() => {
              setDraft(null);
              setActiveTab('capture');
            }}
            onGoCapture={() => setActiveTab('capture')}
            onOpenGuide={() => setGuideOpen(true)}
          />
        )}

        {activeTab === 'history' && (
          <HistoryView
            strips={strips}
            loading={stripsLoading}
            currentUserUid={user.uid}
            onOpenStrip={handleOpenSavedStrip}
            onDeleteStrip={handleDeleteStrip}
            onGoCapture={() => setActiveTab('capture')}
          />
        )}

        {activeTab === 'report' && (
          <ReportView
            strips={strips}
            loading={stripsLoading}
            onOpenStrip={handleOpenSavedStrip}
            onNotify={showToast}
          />
        )}
      </main>

      {/* Fixed bottom navigation bar on mobile only (height 60px + header 56px = 116px <= 15% of 844px) */}
      <nav
        aria-label="Navigasi utama"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200 pb-safe"
      >
        <div className="grid grid-cols-4 h-[58px]">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setActiveTab(item.key)}
                className={`flex flex-col items-center justify-center gap-0.5 min-h-[44px] transition-colors cursor-pointer ${
                  isActive ? 'text-sky-700' : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                <Icon className="w-5 h-5" />
                <span className="text-[10px] font-semibold tracking-tight whitespace-nowrap">
                  {item.label}
                  {item.key === 'report' && unreviewedTotal > 0 ? ` (${unreviewedTotal})` : ''}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      <StripGuideSheet open={guideOpen} onClose={() => setGuideOpen(false)} />

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-20 md:bottom-6 left-1/2 -translate-x-1/2 z-50 max-w-[90vw] px-4 py-2.5 rounded-xl bg-slate-900 text-white text-xs font-medium shadow-lg"
        >
          {toast}
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <FpsAppShell />
    </ErrorBoundary>
  );
}
