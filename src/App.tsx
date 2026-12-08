import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  BellRing,
  Calendar,
  FileText,
  Inbox,
  LogOut,
  SlidersHorizontal,
} from 'lucide-react';
import { AgendaBoard } from './components/AgendaBoard';
import { AuthLanding } from './components/AuthLanding';
import { ConfirmModal } from './components/ConfirmModal';
import { DigestPanel } from './components/DigestPanel';
import { ErrorBoundary } from './components/ErrorBoundary';
import { MonitorFeed } from './components/MonitorFeed';
import { OfflineIndicator, PWAInstallButton } from './components/PWAInstallButton';
import { RulesManager } from './components/RulesManager';
import { useRealtimeSocket, type RealtimeIncomingPayload } from './hooks/useRealtimeSocket';
import {
  getAccessToken,
  getFirebaseIdToken,
  googleSignIn,
  initAuth,
  logout,
} from './services/firebase';
import {
  createFilterRule,
  deleteAgendaItem,
  deleteFilterRule,
  ensureUserProfile,
  markAgendaCalendarSynced,
  markNotificationRead,
  saveAgendaItem,
  saveFilteredNotification,
  saveNightlyDigest,
  subscribeAgendas,
  subscribeDigests,
  subscribeFilterRules,
  subscribeNotifications,
  subscribeUserProfile,
  toggleFilterRuleActive,
  updateAgendaStatus,
  updateUserProfileSettings,
} from './services/firestoreRepo';
import { analyzeMessageLocally, generateDigestSummaryLocally } from './services/clientAnalyzer';
import { enablePushNotifications, sendLocalPushReminder } from './services/pushClient';
import { buildApiUrl, detectBackendAvailability } from './services/runtimeBackend';
import {
  createGoogleCalendarEvent,
  fetchRecentGmailMessages,
  listUpcomingCalendarEvents,
} from './services/workspaceApi';
import type {
  AgendaItem,
  AnalyzedIncomingResult,
  CalendarEventSummary,
  FilterRule,
  FilteredNotification,
  NightlyDigest,
  UserProfile,
} from './types/monitoring';

type ActiveTab = 'monitor' | 'agendas' | 'digest' | 'rules';

type ConfirmDialogState =
  | {
      kind: 'sync_one';
      agenda: AgendaItem;
    }
  | {
      kind: 'sync_all';
      agendas: AgendaItem[];
    }
  | {
      kind: 'complete_agenda';
      agenda: AgendaItem;
    }
  | {
      kind: 'delete_agenda';
      agenda: AgendaItem;
    }
  | {
      kind: 'delete_rule';
      rule: FilterRule;
    }
  | null;

function DashboardApp() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<ActiveTab>('monitor');
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [rules, setRules] = useState<FilterRule[]>([]);
  const [notifications, setNotifications] = useState<FilteredNotification[]>([]);
  const [agendas, setAgendas] = useState<AgendaItem[]>([]);
  const [digests, setDigests] = useState<NightlyDigest[]>([]);
  const [calendarEvents, setCalendarEvents] = useState<CalendarEventSummary[]>([]);
  const [telegramBotStatus, setTelegramBotStatus] = useState<{
    botConfigured: boolean;
    botUsername: string | null;
  } | null>(null);

  const [syncingGmail, setSyncingGmail] = useState(false);
  const [syncingCalendar, setSyncingCalendar] = useState(false);
  const [generatingDigest, setGeneratingDigest] = useState(false);
  const [confirmState, setConfirmState] = useState<ConfirmDialogState>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [pushPermission, setPushPermission] = useState<string>(() =>
    typeof window !== 'undefined' && 'Notification' in window
      ? Notification.permission
      : 'unsupported'
  );

  const [backendAvailable, setBackendAvailable] = useState(false);
  const [backendChecked, setBackendChecked] = useState(false);

  const seenGmailIdsRef = useRef<Set<string>>(new Set());
  const autoDigestDoneDatesRef = useRef<Set<string>>(new Set());
  const rulesRef = useRef<FilterRule[]>([]);
  rulesRef.current = rules;

  const agendasRef = useRef<AgendaItem[]>([]);
  agendasRef.current = agendas;

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    window.setTimeout(() => {
      setToastMessage((prev) => (prev === msg ? null : prev));
    }, 4500);
  }, []);

  // Probe whether Express backend is available (full-stack) or static hosting (e.g. GitHub Pages)
  useEffect(() => {
    let cancelled = false;
    void detectBackendAvailability().then((available) => {
      if (!cancelled) {
        setBackendAvailable(available);
        setBackendChecked(true);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // Auth listener
  useEffect(() => {
    const unsub = initAuth((nextUser, token, initErr) => {
      setUser(nextUser);
      setAccessToken(token ?? getAccessToken());
      if (initErr) {
        setAuthError(initErr);
      }
      setAuthReady(true);
    });
    return unsub;
  }, []);

  // Ensure user profile & attach bounded Firestore subscriptions
  useEffect(() => {
    if (!authReady || !user) {
      setProfile(null);
      setRules([]);
      setNotifications([]);
      setAgendas([]);
      setDigests([]);
      return;
    }

    let cancelled = false;
    const uid = user.uid;

    const unsubs: Array<() => void> = [];

    void ensureUserProfile(user)
      .then(async (loadedProfile) => {
        if (cancelled) return;
        unsubs.push(subscribeUserProfile(uid, setProfile));
        unsubs.push(subscribeFilterRules(uid, setRules));
        unsubs.push(
          subscribeNotifications(uid, (items) => {
            setNotifications(items);
            for (const item of items) {
              if (item.source === 'gmail') {
                seenGmailIdsRef.current.add(item.externalId);
              }
            }
          })
        );
        unsubs.push(subscribeAgendas(uid, setAgendas));
        unsubs.push(subscribeDigests(uid, setDigests));

        if (backendAvailable) {
          const idToken = await getFirebaseIdToken();
          if (idToken) {
            await fetch(buildApiUrl('/api/monitor/register'), {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                'X-Firebase-Id-Token': idToken,
              },
              body: JSON.stringify({
                digestHour: loadedProfile.digestHour ?? 21,
                digestMinute: loadedProfile.digestMinute ?? 0,
                timezone:
                  loadedProfile.timezone ||
                  Intl.DateTimeFormat().resolvedOptions().timeZone ||
                  'Asia/Jakarta',
                telegramHandle: loadedProfile.telegramHandle || '',
                webhookUrl: loadedProfile.webhookUrl || '',
              }),
            }).catch(() => undefined);

            fetch(buildApiUrl('/api/telegram/status'), {
              headers: { 'X-Firebase-Id-Token': idToken },
            })
              .then((r) => (r.ok ? r.json() : null))
              .then((status) => {
                if (!cancelled && status) setTelegramBotStatus(status);
              })
              .catch(() => undefined);
          }
        }
      })
      .catch((err) => {
        if (!cancelled) {
          showToast(err instanceof Error ? err.message : 'Gagal memuat profil pengguna.');
        }
      });

    return () => {
      cancelled = true;
      unsubs.forEach((u) => u());
    };
  }, [authReady, user, backendAvailable, showToast]);

  // Persist incoming real-time WebSocket message to Firestore
  const persistIncomingEvent = useCallback(
    async (payload: RealtimeIncomingPayload) => {
      if (!user) return;
      const uid = user.uid;
      const notifId = await saveFilteredNotification(uid, {
        source: payload.source,
        externalId: payload.externalId,
        sender: payload.sender,
        senderHandle: payload.senderHandle,
        subject: payload.subject,
        snippet: payload.snippet,
        matchedRule: payload.analysis.matchedRule,
        category: payload.analysis.category,
        priority: payload.analysis.priority,
        sentiment: payload.analysis.sentiment || 'neutral',
        isRead: false,
        hasSchedule: payload.analysis.hasSchedule,
        receivedAtIso: payload.receivedAtIso,
      });

      if (payload.analysis.hasSchedule && payload.analysis.agenda) {
        const agenda = payload.analysis.agenda;
        const digestDate = agenda.startIso.slice(0, 10) || new Date().toISOString().slice(0, 10);
        await saveAgendaItem(uid, {
          source: payload.source,
          sourceNotificationId: notifId,
          title: agenda.title,
          companyOrHost: agenda.companyOrHost,
          agendaType: agenda.agendaType,
          startIso: agenda.startIso,
          endIso: agenda.endIso,
          locationOrLink: agenda.locationOrLink,
          notes: agenda.notes,
          status: 'upcoming',
          calendarSynced: false,
          calendarEventId: '',
          reminderSent: false,
          digestDate,
        });
      }

      showToast(`Notifikasi ${payload.source === 'telegram' ? 'Telegram' : 'Gmail'} baru: ${payload.subject}`);
      void sendLocalPushReminder(
        `${payload.source === 'telegram' ? 'Telegram' : 'Email'} Terfilter`,
        payload.subject
      );
    },
    [user, showToast]
  );

  // Generate 9 PM Digest and store in Firestore (uses server Gemini when available, client fallback on static host)
  const generateDigestNow = useCallback(
    async (targetDate?: string) => {
      if (!user) return;
      setGeneratingDigest(true);
      try {
        const digestDate = targetDate || new Date().toISOString().slice(0, 10);
        const currentAgendas = agendasRef.current.filter((a) => a.status !== 'missed');
        const agendaPayload = currentAgendas.map((a) => ({
          title: a.title,
          companyOrHost: a.companyOrHost,
          agendaType: a.agendaType,
          startIso: a.startIso,
          locationOrLink: a.locationOrLink,
          notes: a.notes,
        }));

        let summaryText: string | null = null;
        if (backendAvailable) {
          const idToken = await getFirebaseIdToken();
          if (idToken) {
            const res = await fetch(buildApiUrl('/api/ai/generate-digest'), {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                'X-Firebase-Id-Token': idToken,
              },
              body: JSON.stringify({
                digestDate,
                agendas: agendaPayload,
              }),
            }).catch(() => null);

            if (res?.ok) {
              const json = (await res.json()) as { summaryText?: string };
              if (json.summaryText) summaryText = json.summaryText;
            }
          }
        }

        if (!summaryText) {
          summaryText = generateDigestSummaryLocally(agendaPayload, digestDate);
        }

        await saveNightlyDigest(user.uid, {
          digestDate,
          generatedAtIso: new Date().toISOString(),
          summaryText,
          totalAgendas: currentAgendas.length,
          interviewCount: currentAgendas.filter((a) => a.agendaType === 'interview').length,
          meetingCount: currentAgendas.filter((a) => a.agendaType === 'meeting').length,
          testCount: currentAgendas.filter((a) => a.agendaType === 'online_test').length,
          agendaIds: currentAgendas.slice(0, 50).map((a) => a.id),
        });

        showToast(`Catatan jadwal ${digestDate} berhasil dibuat dan siap diunduh sebagai PDF.`);
        void sendLocalPushReminder(
          'Catatan Jadwal 21:00 Siap',
          `${currentAgendas.length} agenda teridentifikasi siap diunduh dalam PDF.`
        );
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Gagal membuat catatan 21:00.');
      } finally {
        setGeneratingDigest(false);
      }
    },
    [user, backendAvailable, showToast]
  );

  // Client-side 21:00 schedule guard (ensures automated digest works on static GitHub Pages too)
  useEffect(() => {
    if (!user) return;
    const targetHour = profile?.digestHour ?? 21;
    const targetMinute = profile?.digestMinute ?? 0;

    const checkSchedule = () => {
      const now = new Date();
      if (now.getHours() !== targetHour || now.getMinutes() !== targetMinute) return;
      const todayKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
      if (autoDigestDoneDatesRef.current.has(todayKey)) return;
      if (digests.some((d) => d.digestDate === todayKey)) {
        autoDigestDoneDatesRef.current.add(todayKey);
        return;
      }
      autoDigestDoneDatesRef.current.add(todayKey);
      void generateDigestNow(todayKey);
    };

    const timer = window.setInterval(checkSchedule, 30_000);
    return () => window.clearInterval(timer);
  }, [user, profile?.digestHour, profile?.digestMinute, digests, generateDigestNow]);

  // Real-time WebSocket hook (VAPID-free instant notifications when backend is connected)
  const { connected: wsConnected } = useRealtimeSocket({
    enabled: Boolean(user && authReady && backendAvailable),
    onIncomingNotification: (payload) => {
      void persistIncomingEvent(payload);
    },
    onDigestDue: (payload) => {
      void generateDigestNow(payload.digestDate);
    },
    onReminderDue: (payload) => {
      void sendLocalPushReminder(payload.title, payload.body);
      showToast(`${payload.title}: ${payload.body}`);
    },
  });

  // Scan Gmail inbox & analyze unseen emails
  const syncGmailNow = useCallback(async () => {
    const token = accessToken || getAccessToken();
    if (!user || !token) return;

    setSyncingGmail(true);
    try {
      const idToken = backendAvailable ? await getFirebaseIdToken() : null;
      const messages = await fetchRecentGmailMessages(token, 8);
      let matchedCount = 0;

      for (const msg of messages) {
        if (seenGmailIdsRef.current.has(msg.externalId)) continue;
        seenGmailIdsRef.current.add(msg.externalId);

        let analysis: AnalyzedIncomingResult | null = null;
        if (backendAvailable && idToken) {
          const res = await fetch(buildApiUrl('/api/ai/analyze-message'), {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-Firebase-Id-Token': idToken,
            },
            body: JSON.stringify({
              message: {
                source: 'gmail',
                externalId: msg.externalId,
                sender: msg.sender,
                senderHandle: msg.senderHandle,
                subject: msg.subject,
                body: msg.body,
                receivedAtIso: msg.receivedAtIso,
              },
              rules: rulesRef.current.map((r) => ({
                name: r.name,
                channel: r.channel,
                keywords: r.keywords,
                category: r.category,
                priority: r.priority,
                isActive: r.isActive,
              })),
            }),
          }).catch(() => null);

          if (res?.ok) {
            analysis = (await res.json()) as AnalyzedIncomingResult;
          }
        }

        if (!analysis) {
          analysis = analyzeMessageLocally(
            {
              source: 'gmail',
              externalId: msg.externalId,
              sender: msg.sender,
              senderHandle: msg.senderHandle,
              subject: msg.subject,
              body: msg.body,
              receivedAtIso: msg.receivedAtIso,
            },
            rulesRef.current,
            new Date().toISOString()
          );
        }

        if (analysis.matchesFilter) {
          matchedCount += 1;
          const notifId = await saveFilteredNotification(user.uid, {
            source: 'gmail',
            externalId: msg.externalId,
            sender: msg.sender,
            senderHandle: msg.senderHandle,
            subject: msg.subject,
            snippet: msg.body.slice(0, 900),
            matchedRule: analysis.matchedRule,
            category: analysis.category,
            priority: analysis.priority,
            sentiment: analysis.sentiment || 'neutral',
            isRead: false,
            hasSchedule: analysis.hasSchedule,
            receivedAtIso: msg.receivedAtIso,
          });

          if (analysis.hasSchedule && analysis.agenda) {
            const ag = analysis.agenda;
            await saveAgendaItem(user.uid, {
              source: 'gmail',
              sourceNotificationId: notifId,
              title: ag.title,
              companyOrHost: ag.companyOrHost,
              agendaType: ag.agendaType,
              startIso: ag.startIso,
              endIso: ag.endIso,
              locationOrLink: ag.locationOrLink,
              notes: ag.notes,
              status: 'upcoming',
              calendarSynced: false,
              calendarEventId: '',
              reminderSent: false,
              digestDate: ag.startIso.slice(0, 10) || new Date().toISOString().slice(0, 10),
            });
          }
        }
      }

      if (matchedCount > 0) {
        showToast(`${matchedCount} email baru cocok dengan filter Anda.`);
      } else {
        showToast('Pemindaian Gmail selesai. Tidak ada pesan baru yang cocok.');
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal memindai Gmail.');
    } finally {
      setSyncingGmail(false);
    }
  }, [accessToken, user, backendAvailable, showToast]);

  const refreshCalendarEvents = useCallback(async () => {
    const token = accessToken || getAccessToken();
    if (!token) return;
    setSyncingCalendar(true);
    try {
      const events = await listUpcomingCalendarEvents(token, 12);
      setCalendarEvents(events);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal memuat Google Calendar.');
    } finally {
      setSyncingCalendar(false);
    }
  }, [accessToken, showToast]);

  // 24/7 live Gmail polling loop every 60s when Workspace token is active
  useEffect(() => {
    if (!user || !accessToken) return;
    void refreshCalendarEvents();
    const timer = window.setInterval(() => {
      void syncGmailNow();
    }, 60_000);
    return () => window.clearInterval(timer);
  }, [user, accessToken, refreshCalendarEvents, syncGmailNow]);

  const handleLogin = async () => {
    setAuthLoading(true);
    setAuthError(null);
    try {
      const result = await googleSignIn();
      setUser(result.user);
      setAccessToken(result.accessToken);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Login Google gagal.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleConfirmAction = async () => {
    if (!confirmState || !user) return;
    setConfirmBusy(true);
    try {
      if (confirmState.kind === 'sync_one') {
        const token = accessToken || getAccessToken();
        if (!token) throw new Error('Hubungkan Google Workspace terlebih dahulu.');
        const created = await createGoogleCalendarEvent(token, confirmState.agenda);
        await markAgendaCalendarSynced(user.uid, confirmState.agenda.id, created.id);
        await refreshCalendarEvents();
        showToast(`Agenda "${confirmState.agenda.title}" tersinkron ke Google Calendar.`);
      } else if (confirmState.kind === 'sync_all') {
        const token = accessToken || getAccessToken();
        if (!token) throw new Error('Hubungkan Google Workspace terlebih dahulu.');
        for (const ag of confirmState.agendas) {
          const created = await createGoogleCalendarEvent(token, ag);
          await markAgendaCalendarSynced(user.uid, ag.id, created.id);
        }
        await refreshCalendarEvents();
        showToast(`${confirmState.agendas.length} agenda tersinkron ke Google Calendar.`);
      } else if (confirmState.kind === 'complete_agenda') {
        await updateAgendaStatus(user.uid, confirmState.agenda.id, 'completed');
        showToast(`Agenda "${confirmState.agenda.title}" ditandai selesai.`);
      } else if (confirmState.kind === 'delete_agenda') {
        await deleteAgendaItem(user.uid, confirmState.agenda.id);
        showToast('Agenda dihapus.');
      } else if (confirmState.kind === 'delete_rule') {
        await deleteFilterRule(user.uid, confirmState.rule.id);
        showToast('Aturan filter dihapus.');
      }
      setConfirmState(null);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal memproses tindakan.');
    } finally {
      setConfirmBusy(false);
    }
  };

  const unreadCount = useMemo(
    () => notifications.filter((n) => !n.isRead).length,
    [notifications]
  );

  const upcomingAgendaCount = useMemo(
    () => agendas.filter((a) => a.status === 'upcoming').length,
    [agendas]
  );

  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <p className="text-sm text-slate-600">Memuat sesi pemantauan...</p>
      </div>
    );
  }

  if (!user) {
    return <AuthLanding loading={authLoading} error={authError} onSignIn={() => void handleLogin()} />;
  }

  const confirmModalCopy = (() => {
    if (!confirmState) return null;
    switch (confirmState.kind) {
      case 'sync_one':
        return {
          title: 'Sinkronkan ke Google Calendar?',
          description:
            'Acara berikut akan ditambahkan ke kalender utama Google Anda lengkap dengan pengingat 60 dan 15 menit sebelumnya.',
          items: [confirmState.agenda.title],
          confirmLabel: 'Ya, Sinkronkan',
          tone: 'primary' as const,
        };
      case 'sync_all':
        return {
          title: `Sinkronkan ${confirmState.agendas.length} Agenda ke Google Calendar?`,
          description:
            'Semua agenda berikut akan dibuat di kalender utama Google Anda agar tersinkron di semua perangkat.',
          items: confirmState.agendas.map((a) => a.title),
          confirmLabel: 'Sinkronkan Semua',
          tone: 'primary' as const,
        };
      case 'complete_agenda':
        return {
          title: 'Tandai Agenda Selesai?',
          description:
            'Agenda yang sudah ditandai selesai akan dikunci sebagai arsip riwayat dan tidak dapat diubah lagi.',
          items: [confirmState.agenda.title],
          confirmLabel: 'Tandai Selesai',
          tone: 'primary' as const,
        };
      case 'delete_agenda':
        return {
          title: 'Hapus Agenda?',
          description: 'Agenda ini akan dihapus dari daftar pemantauan Anda.',
          items: [confirmState.agenda.title],
          confirmLabel: 'Hapus Agenda',
          tone: 'danger' as const,
        };
      case 'delete_rule':
        return {
          title: 'Hapus Aturan Filter?',
          description: 'Aturan ini tidak akan lagi memfilter email atau pesan Telegram baru.',
          items: [confirmState.rule.name],
          confirmLabel: 'Hapus Aturan',
          tone: 'danger' as const,
        };
    }
  })();

  const navItems: Array<{
    id: ActiveTab;
    label: string;
    shortLabel: string;
    icon: typeof Inbox;
    count?: number;
  }> = [
    { id: 'monitor', label: 'Monitor Real-Time', shortLabel: 'Monitor', icon: Inbox, count: unreadCount },
    { id: 'agendas', label: 'Agenda & Kalender', shortLabel: 'Agenda', icon: Calendar, count: upcomingAgendaCount },
    { id: 'digest', label: 'Catatan 21:00', shortLabel: 'Catatan', icon: FileText },
    { id: 'rules', label: 'Aturan & Push', shortLabel: 'Aturan', icon: SlidersHorizontal },
  ];

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      {/* Compact Top Bar (<= 52px on mobile, clean 3-zone desktop contract) */}
      <header className="sticky top-0 z-30 h-13 md:h-16 bg-white/95 backdrop-blur-md border-b border-slate-200 px-4 md:px-6 flex items-center justify-between gap-8">
        <span className="text-base md:text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 font-display">
          Jadwalin
        </span>

        <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`whitespace-nowrap shrink-0 py-1 transition-colors ${
                activeTab === item.id
                  ? 'text-blue-600 font-semibold border-b-2 border-blue-600'
                  : 'hover:text-slate-900'
              }`}
            >
              {item.label}
              {item.count !== undefined && item.count > 0 ? ` (${item.count})` : ''}
            </button>
          ))}
        </nav>

        <div className="flex items-center gap-2.5 shrink-0">
          <PWAInstallButton />
          <button
            type="button"
            onClick={() => void logout()}
            title="Keluar / Ganti Akun Google"
            className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Ganti Akun</span>
          </button>
        </div>
      </header>

      {/* Main Workspace */}
      <div className="flex-1 w-full max-w-7xl mx-auto px-4 md:px-6 py-5 pb-24 md:pb-8 space-y-5">
        {/* Compact Status & Summary Strip (data-driven real states, no fake scorecards) */}
        <div className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs text-slate-500 truncate">
              {user.email} <span aria-hidden="true">·</span>{' '}
              <span
                className={
                  wsConnected || (backendChecked && !backendAvailable)
                    ? 'text-emerald-700 font-medium'
                    : 'text-amber-700'
                }
              >
                {wsConnected
                  ? 'Stream Real-Time Terhubung'
                  : backendChecked && !backendAvailable
                    ? 'Mode Browser / GitHub Pages Aktif'
                    : 'Menghubungkan Stream...'}
              </span>
              <span aria-hidden="true"> · </span>
              <span>
                {accessToken ? 'Gmail & Calendar Siap' : 'Perlu Izin Ulang Google Workspace'}
              </span>
            </p>
            <h1 className="text-base sm:text-lg font-bold text-slate-900 mt-0.5 truncate">
              {navItems.find((n) => n.id === activeTab)?.label}
            </h1>
          </div>

          <div className="flex items-center gap-4 text-xs shrink-0">
            <div>
              <span className="text-slate-500">Belum Dibaca </span>
              <strong className="font-mono tabular-nums text-slate-900">{unreadCount}</strong>
            </div>
            <span className="text-slate-300" aria-hidden="true">|</span>
            <div>
              <span className="text-slate-500">Agenda Aktif </span>
              <strong className="font-mono tabular-nums text-slate-900">{upcomingAgendaCount}</strong>
            </div>
            <span className="text-slate-300" aria-hidden="true">|</span>
            <div>
              <span className="text-slate-500">Rekap </span>
              <strong className="font-mono tabular-nums text-slate-900">
                {profile ? `${String(profile.digestHour).padStart(2, '0')}:${String(profile.digestMinute).padStart(2, '0')}` : '21:00'}
              </strong>
            </div>
          </div>
        </div>

        {activeTab === 'monitor' && (
          <MonitorFeed
            notifications={notifications}
            syncingGmail={syncingGmail}
            hasWorkspaceToken={Boolean(accessToken)}
            onSyncGmailNow={() => void syncGmailNow()}
            onReconnectWorkspace={() => void handleLogin()}
            onToggleRead={(id, nextRead) => void markNotificationRead(user.uid, id, nextRead)}
            onJumpToAgendas={() => setActiveTab('agendas')}
          />
        )}

        {activeTab === 'agendas' && (
          <AgendaBoard
            agendas={agendas}
            calendarEvents={calendarEvents}
            hasWorkspaceToken={Boolean(accessToken)}
            syncingCalendar={syncingCalendar}
            onRefreshCalendar={() => void refreshCalendarEvents()}
            onReconnectWorkspace={() => void handleLogin()}
            onRequestSyncAgenda={(agenda) => setConfirmState({ kind: 'sync_one', agenda })}
            onRequestSyncAll={(unsynced) => setConfirmState({ kind: 'sync_all', agendas: unsynced })}
            onRequestCompleteAgenda={(agenda) =>
              setConfirmState({ kind: 'complete_agenda', agenda })
            }
            onRequestDeleteAgenda={(agenda) => setConfirmState({ kind: 'delete_agenda', agenda })}
          />
        )}

        {activeTab === 'digest' && (
          <DigestPanel
            digests={digests}
            agendas={agendas}
            profile={profile}
            userEmail={user.email || ''}
            generating={generatingDigest}
            onGenerateDigestNow={() => void generateDigestNow()}
          />
        )}

        {activeTab === 'rules' && (
          <RulesManager
            rules={rules}
            profile={profile}
            pushPermission={pushPermission}
            backendAvailable={backendAvailable}
            telegramBotStatus={telegramBotStatus}
            onCreateRule={async (rule) => {
              await createFilterRule(user.uid, rule);
              showToast('Aturan filter berhasil ditambahkan.');
            }}
            onToggleRule={async (ruleId, isActive) => {
              await toggleFilterRuleActive(user.uid, ruleId, isActive);
            }}
            onRequestDeleteRule={(rule) => setConfirmState({ kind: 'delete_rule', rule })}
            onEnablePush={async () => {
              const res = await enablePushNotifications();
              setPushPermission(typeof Notification !== 'undefined' ? Notification.permission : 'default');
              await updateUserProfileSettings(user.uid, { pushEnabled: res.granted });
              showToast(res.message);
            }}
            onSendTestPush={async () => {
              if (backendAvailable) {
                const idToken = await getFirebaseIdToken();
                if (idToken) {
                  await fetch(buildApiUrl('/api/push/test'), {
                    method: 'POST',
                    headers: {
                      'Content-Type': 'application/json',
                      'X-Firebase-Id-Token': idToken,
                    },
                    body: JSON.stringify({}),
                  }).catch(() => undefined);
                }
              }
              await sendLocalPushReminder(
                'Pengingat Jadwalin Aktif',
                'Notifikasi email, Telegram, dan catatan 21:00 siap dipantau.'
              );
              showToast('Pengingat uji dikirim.');
            }}
            onUpdateDigestSchedule={async (hour, minute, telegramHandle) => {
              const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Jakarta';
              await updateUserProfileSettings(user.uid, {
                digestHour: hour,
                digestMinute: minute,
                telegramHandle,
                timezone: tz,
              });
              if (backendAvailable) {
                const idToken = await getFirebaseIdToken();
                if (idToken) {
                  await fetch(buildApiUrl('/api/monitor/register'), {
                    method: 'POST',
                    headers: {
                      'Content-Type': 'application/json',
                      'X-Firebase-Id-Token': idToken,
                    },
                    body: JSON.stringify({
                      digestHour: hour,
                      digestMinute: minute,
                      timezone: tz,
                      telegramHandle,
                      webhookUrl: profile?.webhookUrl || '',
                    }),
                  }).catch(() => undefined);
                }
              }
              showToast('Pengaturan pemantauan disimpan.');
            }}
            onSaveWebhookUrl={async (webhookUrl) => {
              await updateUserProfileSettings(user.uid, { webhookUrl });
              if (backendAvailable) {
                const idToken = await getFirebaseIdToken();
                if (idToken) {
                  await fetch(buildApiUrl('/api/monitor/register'), {
                    method: 'POST',
                    headers: {
                      'Content-Type': 'application/json',
                      'X-Firebase-Id-Token': idToken,
                    },
                    body: JSON.stringify({
                      digestHour: profile?.digestHour ?? 21,
                      digestMinute: profile?.digestMinute ?? 0,
                      timezone:
                        profile?.timezone ||
                        Intl.DateTimeFormat().resolvedOptions().timeZone ||
                        'Asia/Jakarta',
                      telegramHandle: profile?.telegramHandle || '',
                      webhookUrl,
                    }),
                  }).catch(() => undefined);
                }
              }
              showToast(webhookUrl ? 'URL Webhook berhasil disimpan.' : 'URL Webhook dikosongkan.');
            }}
            onTestWebhookUrl={async (webhookUrl) => {
              if (!webhookUrl.trim()) {
                showToast('Masukkan URL webhook terlebih dahulu.');
                return;
              }
              if (backendAvailable) {
                const idToken = await getFirebaseIdToken();
                if (idToken) {
                  const res = await fetch(buildApiUrl('/api/webhook/test'), {
                    method: 'POST',
                    headers: {
                      'Content-Type': 'application/json',
                      'X-Firebase-Id-Token': idToken,
                    },
                    body: JSON.stringify({ webhookUrl: webhookUrl.trim() }),
                  });
                  const json = (await res.json().catch(() => ({}))) as {
                    ok?: boolean;
                    error?: string;
                  };
                  if (!res.ok || !json.ok) {
                    throw new Error(json.error || 'Uji webhook gagal.');
                  }
                  showToast('Uji webhook berhasil dikirim.');
                  return;
                }
              }
              showToast('Uji webhook langsung memerlukan server backend aktif.');
            }}
            onIngestTelegramMessage={async (payload) => {
              if (backendAvailable) {
                const idToken = await getFirebaseIdToken();
                if (idToken) {
                  const res = await fetch(buildApiUrl('/api/telegram/ingest'), {
                    method: 'POST',
                    headers: {
                      'Content-Type': 'application/json',
                      'X-Firebase-Id-Token': idToken,
                    },
                    body: JSON.stringify({
                      ...payload,
                      rules: rules.map((r) => ({
                        name: r.name,
                        channel: r.channel,
                        keywords: r.keywords,
                        category: r.category,
                        priority: r.priority,
                        isActive: r.isActive,
                      })),
                    }),
                  }).catch(() => null);

                  if (res?.ok) {
                    const result = (await res.json()) as RealtimeIncomingPayload;
                    await persistIncomingEvent(result);
                    setActiveTab('monitor');
                    return;
                  }
                }
              }

              const nowIso = new Date().toISOString();
              const externalId = `tg_${Date.now()}`;
              const subject = payload.body.split('\n')[0]?.slice(0, 120) || 'Pesan Telegram Baru';
              const analysis = analyzeMessageLocally(
                {
                  source: 'telegram',
                  externalId,
                  sender: payload.sender,
                  senderHandle: payload.senderHandle,
                  subject,
                  body: payload.body,
                  receivedAtIso: nowIso,
                },
                rules,
                nowIso
              );
              await persistIncomingEvent({
                source: 'telegram',
                externalId,
                sender: payload.sender,
                senderHandle: payload.senderHandle,
                subject,
                snippet: payload.body.slice(0, 900),
                receivedAtIso: nowIso,
                analysis,
              });
              setActiveTab('monitor');
            }}
          />
        )}
      </div>

      {/* Fixed Mobile Bottom Tab Bar (56px height, total sticky mobile height ~108px < 15%) */}
      <nav
        aria-label="Navigasi mobile"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 h-14 bg-white/95 backdrop-blur-md border-t border-slate-200 grid grid-cols-4 items-center"
      >
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`min-h-[44px] h-full flex flex-col items-center justify-center gap-0.5 transition-colors ${
                active ? 'text-blue-600' : 'text-slate-500'
              }`}
            >
              <Icon className="w-5 h-5" />
              <span className="text-[10px] font-medium tracking-tight whitespace-nowrap">
                {item.shortLabel}
              </span>
            </button>
          );
        })}
      </nav>

      {/* Real-time Toast */}
      {toastMessage && (
        <div className="fixed bottom-16 md:bottom-5 right-4 z-50 max-w-sm rounded-xl bg-slate-900 text-white px-4 py-3 text-xs font-medium shadow-xl flex items-center gap-2.5">
          <BellRing className="w-4 h-4 text-blue-400 shrink-0" />
          <span>{toastMessage}</span>
        </div>
      )}

      <OfflineIndicator />

      {confirmModalCopy && (
        <ConfirmModal
          open={Boolean(confirmState)}
          title={confirmModalCopy.title}
          description={confirmModalCopy.description}
          items={confirmModalCopy.items}
          confirmLabel={confirmModalCopy.confirmLabel}
          tone={confirmModalCopy.tone}
          loading={confirmBusy}
          onConfirm={() => void handleConfirmAction()}
          onCancel={() => setConfirmState(null)}
        />
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <DashboardApp />
    </ErrorBoundary>
  );
}
