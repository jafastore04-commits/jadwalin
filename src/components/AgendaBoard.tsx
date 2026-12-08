import React, { useMemo, useState } from 'react';
import {
  CalendarCheck,
  CalendarPlus,
  CheckCircle2,
  Eye,
  EyeOff,
  ExternalLink,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { AgendaItem, AgendaType, CalendarEventSummary } from '../types/monitoring';

interface AgendaBoardProps {
  agendas: AgendaItem[];
  calendarEvents: CalendarEventSummary[];
  hasWorkspaceToken: boolean;
  syncingCalendar: boolean;
  onRefreshCalendar: () => void;
  onReconnectWorkspace: () => void;
  onRequestSyncAgenda: (agenda: AgendaItem) => void;
  onRequestSyncAll: (unsynced: AgendaItem[]) => void;
  onRequestCompleteAgenda: (agenda: AgendaItem) => void;
  onRequestDeleteAgenda: (agenda: AgendaItem) => void;
}

interface DailyAgendaStat {
  dateKey: string;
  label: string;
  interview: number;
  meeting: number;
  online_test: number;
  total: number;
}

function formatAgendaWindow(startIso: string, endIso: string): string {
  try {
    const start = new Date(startIso);
    const end = new Date(endIso);
    const dateFmt = new Intl.DateTimeFormat('id-ID', {
      weekday: 'short',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    }).format(start);
    const timeFmt = new Intl.DateTimeFormat('id-ID', {
      hour: '2-digit',
      minute: '2-digit',
    });
    return `${dateFmt}, ${timeFmt.format(start)}–${timeFmt.format(end)}`;
  } catch {
    return `${startIso} - ${endIso}`;
  }
}

function isSafeHttpUrl(raw: string): boolean {
  try {
    const u = new URL(raw);
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false;
  }
}

function getAgendaTypeLabel(type: AgendaType): string {
  if (type === 'interview') return 'Interview';
  if (type === 'online_test') return 'Tes Online';
  return 'Meeting';
}

function getTodayStartTimestamp(): number {
  const now = new Date();
  now.setHours(0, 0, 0, 0);
  return now.getTime();
}

function toLocalDateKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function extractAgendaDateKey(agenda: AgendaItem): string {
  const parsed = new Date(agenda.startIso);
  if (!Number.isNaN(parsed.getTime())) {
    return toLocalDateKey(parsed);
  }
  return agenda.digestDate?.slice(0, 10) || '';
}

function isDateStringExpired(startIso: string, endIso?: string, todayStartMs = getTodayStartTimestamp()): boolean {
  const targetMs = Date.parse(endIso || startIso);
  if (Number.isNaN(targetMs)) {
    const startMs = Date.parse(startIso);
    if (Number.isNaN(startMs)) return false;
    return startMs < todayStartMs;
  }
  return targetMs < todayStartMs;
}

export const AgendaBoard: React.FC<AgendaBoardProps> = ({
  agendas,
  calendarEvents,
  hasWorkspaceToken,
  syncingCalendar,
  onRefreshCalendar,
  onReconnectWorkspace,
  onRequestSyncAgenda,
  onRequestSyncAll,
  onRequestCompleteAgenda,
  onRequestDeleteAgenda,
}) => {
  const [typeFilter, setTypeFilter] = useState<'all' | AgendaType>('all');
  const [hideExpired, setHideExpired] = useState<boolean>(true);

  const todayStartMs = useMemo(() => getTodayStartTimestamp(), []);

  const weeklyStats = useMemo<DailyAgendaStat[]>(() => {
    const dayBuckets: DailyAgendaStat[] = [];
    const bucketMap = new Map<string, DailyAgendaStat>();
    const labelFmt = new Intl.DateTimeFormat('id-ID', {
      weekday: 'short',
      day: '2-digit',
    });

    for (let offset = 6; offset >= 0; offset--) {
      const d = new Date(todayStartMs - offset * 24 * 60 * 60 * 1000);
      const dateKey = toLocalDateKey(d);
      const bucket: DailyAgendaStat = {
        dateKey,
        label: labelFmt.format(d),
        interview: 0,
        meeting: 0,
        online_test: 0,
        total: 0,
      };
      dayBuckets.push(bucket);
      bucketMap.set(dateKey, bucket);
    }

    for (const agenda of agendas) {
      const key = extractAgendaDateKey(agenda);
      const bucket = bucketMap.get(key);
      if (!bucket) continue;
      if (agenda.agendaType === 'interview') bucket.interview += 1;
      else if (agenda.agendaType === 'online_test') bucket.online_test += 1;
      else bucket.meeting += 1;
      bucket.total += 1;
    }

    return dayBuckets;
  }, [agendas, todayStartMs]);

  const weeklyTotals = useMemo(() => {
    return weeklyStats.reduce(
      (acc, d) => ({
        interview: acc.interview + d.interview,
        meeting: acc.meeting + d.meeting,
        online_test: acc.online_test + d.online_test,
        total: acc.total + d.total,
      }),
      { interview: 0, meeting: 0, online_test: 0, total: 0 }
    );
  }, [weeklyStats]);

  const unsyncedAgendas = useMemo(
    () =>
      agendas.filter(
        (a) =>
          !a.calendarSynced &&
          a.status === 'upcoming' &&
          (!hideExpired || !isDateStringExpired(a.startIso, a.endIso, todayStartMs))
      ),
    [agendas, hideExpired, todayStartMs]
  );

  const expiredAgendaCount = useMemo(() => {
    return agendas
      .filter((a) => (typeFilter === 'all' ? true : a.agendaType === typeFilter))
      .filter((a) => isDateStringExpired(a.startIso, a.endIso, todayStartMs)).length;
  }, [agendas, typeFilter, todayStartMs]);

  const visibleAgendas = useMemo(() => {
    return agendas
      .filter((a) => (typeFilter === 'all' ? true : a.agendaType === typeFilter))
      .filter((a) => (!hideExpired ? true : !isDateStringExpired(a.startIso, a.endIso, todayStartMs)))
      .sort((a, b) => new Date(a.startIso).getTime() - new Date(b.startIso).getTime());
  }, [agendas, typeFilter, hideExpired, todayStartMs]);

  const visibleCalendarEvents = useMemo(() => {
    if (!hideExpired) return calendarEvents;
    return calendarEvents.filter(
      (ev) => !isDateStringExpired(ev.startIso, ev.endIso, todayStartMs)
    );
  }, [calendarEvents, hideExpired, todayStartMs]);

  return (
    <section className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Agenda Meeting, Interview & Tes Online
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Jadwal otomatis terekstrak dari Email dan Telegram, siap disinkronkan ke Google Calendar
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {hasWorkspaceToken ? (
              <>
                <button
                  type="button"
                  onClick={onRefreshCalendar}
                  disabled={syncingCalendar}
                  className="min-h-[44px] inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60 transition-colors whitespace-nowrap"
                >
                  <RefreshCw className={`w-4 h-4 ${syncingCalendar ? 'animate-spin' : ''}`} />
                  <span>Muat Kalender</span>
                </button>
                {unsyncedAgendas.length > 0 && (
                  <button
                    type="button"
                    onClick={() => onRequestSyncAll(unsyncedAgendas)}
                    disabled={syncingCalendar}
                    className="min-h-[44px] inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-60 transition-colors whitespace-nowrap"
                  >
                    <CalendarPlus className="w-4 h-4" />
                    <span>Sinkronkan Semua ({unsyncedAgendas.length})</span>
                  </button>
                )}
              </>
            ) : (
              <button
                type="button"
                onClick={onReconnectWorkspace}
                className="min-h-[44px] inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700 transition-colors whitespace-nowrap"
              >
                <CalendarPlus className="w-4 h-4" />
                <span>Hubungkan Google Calendar</span>
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl w-full sm:w-fit overflow-x-auto">
            {(
              [
                { id: 'all', label: 'Semua' },
                { id: 'interview', label: 'Interview' },
                { id: 'online_test', label: 'Tes Online' },
                { id: 'meeting', label: 'Meeting' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setTypeFilter(tab.id)}
                className={`min-h-[38px] px-3.5 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                  typeFilter === tab.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setHideExpired((prev) => !prev)}
            className={`min-h-[40px] inline-flex items-center justify-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              hideExpired
                ? 'border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            {hideExpired ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            <span>
              {hideExpired
                ? `Sembunyikan Kadaluarsa${expiredAgendaCount > 0 ? ` (${expiredAgendaCount})` : ''}`
                : 'Menampilkan Semua Tanggal'}
            </span>
          </button>
        </div>
      </div>

      {/* 7-Day Agenda Breakdown Chart (Recharts) */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Statistik Tipe Agenda (7 Hari Terakhir)
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Perbandingan harian jumlah agenda interview, meeting, dan tes online selama seminggu terakhir
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-600 font-mono tabular-nums shrink-0">
            <span>
              Interview <strong className="text-blue-600">{weeklyTotals.interview}</strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              Meeting <strong className="text-slate-900">{weeklyTotals.meeting}</strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              Tes Online <strong className="text-teal-600">{weeklyTotals.online_test}</strong>
            </span>
          </div>
        </div>

        <div className="w-full h-56 sm:h-64">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={weeklyStats} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
              <XAxis
                dataKey="label"
                tick={{ fontSize: 11, fill: '#64748B' }}
                axisLine={{ stroke: '#E2E8F0' }}
                tickLine={false}
              />
              <YAxis
                allowDecimals={false}
                tick={{ fontSize: 11, fill: '#64748B' }}
                axisLine={false}
                tickLine={false}
              />
              <Tooltip
                cursor={{ fill: '#F8FAFC' }}
                contentStyle={{
                  borderRadius: '12px',
                  borderColor: '#E2E8F0',
                  fontSize: '12px',
                  boxShadow: 'none',
                }}
              />
              <Legend
                wrapperStyle={{ fontSize: '12px', paddingTop: '8px' }}
                iconType="circle"
                iconSize={8}
              />
              <Bar
                dataKey="interview"
                name="Interview"
                fill="#2563EB"
                radius={[4, 4, 0, 0]}
                maxBarSize={28}
              />
              <Bar
                dataKey="meeting"
                name="Meeting"
                fill="#0F172A"
                radius={[4, 4, 0, 0]}
                maxBarSize={28}
              />
              <Bar
                dataKey="online_test"
                name="Tes Online"
                fill="#0D9488"
                radius={[4, 4, 0, 0]}
                maxBarSize={28}
              />
            </BarChart>
          </ResponsiveContainer>
        </div>

        {weeklyTotals.total === 0 && (
          <p className="text-[11px] text-slate-500 text-center">
            Belum ada agenda terjadwal dalam 7 hari terakhir. Grafik otomatis terisi saat jadwal baru terdeteksi.
          </p>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-8 bg-white border border-slate-200 rounded-2xl overflow-hidden">
          {visibleAgendas.length === 0 ? (
            <div className="p-8 text-center space-y-3">
              <p className="text-sm font-semibold text-slate-900">
                {hideExpired && expiredAgendaCount > 0
                  ? `Semua ${expiredAgendaCount} agenda di kategori ini sudah kadaluarsa`
                  : 'Belum ada agenda terjadwal'}
              </p>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                {hideExpired && expiredAgendaCount > 0
                  ? 'Agenda sebelum tanggal hari ini disembunyikan otomatis agar fokus pada jadwal aktif.'
                  : 'Saat email atau pesan Telegram mengandung jadwal interview, tes online, atau meeting, agenda akan muncul di sini secara otomatis.'}
              </p>
              {hideExpired && expiredAgendaCount > 0 && (
                <button
                  type="button"
                  onClick={() => setHideExpired(false)}
                  className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors"
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>Tampilkan Agenda Kadaluarsa</span>
                </button>
              )}
            </div>
          ) : (
            <ul className="divide-y divide-slate-100">
              {visibleAgendas.map((agenda) => {
                const expired = isDateStringExpired(agenda.startIso, agenda.endIso, todayStartMs);
                return (
                <li
                  key={agenda.id}
                  className={`p-4 sm:p-5 space-y-2.5 ${expired ? 'bg-slate-50/70' : ''}`}
                >
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500">
                    <span className="font-semibold text-blue-600">
                      {getAgendaTypeLabel(agenda.agendaType)}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-medium text-slate-700">{agenda.companyOrHost}</span>
                    <span aria-hidden="true">·</span>
                    <span>{agenda.source.toUpperCase()}</span>
                    <span aria-hidden="true">·</span>
                    <span
                      className={
                        agenda.calendarSynced ? 'text-emerald-700 font-medium' : 'text-amber-700'
                      }
                    >
                      {agenda.calendarSynced ? 'Tersinkron Kalender' : 'Belum Sinkron'}
                    </span>
                    {agenda.status === 'completed' && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-slate-700 font-medium">Selesai</span>
                      </>
                    )}
                    {expired && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-slate-500 font-medium">Kadaluarsa</span>
                      </>
                    )}
                  </div>

                  <h3 className="text-sm sm:text-base font-semibold text-slate-900">
                    {agenda.title}
                  </h3>

                  <p className="text-xs font-mono tabular-nums text-slate-700">
                    {formatAgendaWindow(agenda.startIso, agenda.endIso)}
                  </p>

                  {agenda.locationOrLink && (
                    <div className="text-xs text-slate-600 break-all">
                      {isSafeHttpUrl(agenda.locationOrLink) ? (
                        <a
                          href={agenda.locationOrLink}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-blue-600 hover:underline font-medium"
                        >
                          <span>Buka Tautan Pertemuan / Tes</span>
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      ) : (
                        <span>Lokasi: {agenda.locationOrLink}</span>
                      )}
                    </div>
                  )}

                  {agenda.notes && (
                    <p className="text-xs text-slate-600 leading-relaxed">{agenda.notes}</p>
                  )}

                  <div className="pt-1 flex flex-wrap items-center gap-2">
                    {!agenda.calendarSynced && agenda.status !== 'completed' && (
                      <button
                        type="button"
                        onClick={() => onRequestSyncAgenda(agenda)}
                        disabled={!hasWorkspaceToken || syncingCalendar}
                        className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50 transition-colors whitespace-nowrap"
                      >
                        <CalendarCheck className="w-3.5 h-3.5" />
                        <span>Sinkronkan ke Kalender</span>
                      </button>
                    )}

                    {agenda.status !== 'completed' && (
                      <button
                        type="button"
                        onClick={() => onRequestCompleteAgenda(agenda)}
                        className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                        <span>Tandai Selesai</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => onRequestDeleteAgenda(agenda)}
                      className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-medium text-red-600 hover:bg-red-50 transition-colors whitespace-nowrap"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Hapus</span>
                    </button>
                  </div>
                </li>
                );
              })}
            </ul>
          )}
        </div>

        <aside className="lg:col-span-4 bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-3">
          <h3 className="text-sm font-semibold text-slate-900">
            Agenda di Google Calendar
          </h3>
          <p className="text-xs text-slate-500">
            Jadwal aktif di kalender utama Anda agar tetap sinkron di semua perangkat
          </p>

          {!hasWorkspaceToken ? (
            <p className="text-xs text-slate-500 py-3">
              Hubungkan Google Calendar untuk melihat jadwal aktif Anda.
            </p>
          ) : visibleCalendarEvents.length === 0 ? (
            <p className="text-xs text-slate-500 py-3">
              {calendarEvents.length > 0 && hideExpired
                ? 'Tidak ada acara kalender aktif mulai hari ini.'
                : 'Belum ada acara kalender yang dimuat. Klik Muat Kalender di atas.'}
            </p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {visibleCalendarEvents.map((ev) => (
                <li key={ev.id} className="py-2.5 space-y-1">
                  <p className="text-xs font-semibold text-slate-900 truncate">{ev.summary}</p>
                  <p className="text-[11px] font-mono tabular-nums text-slate-500">
                    {formatAgendaWindow(ev.startIso, ev.endIso)}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </aside>
      </div>
    </section>
  );
};
