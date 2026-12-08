import React, { useEffect, useMemo, useState } from 'react';
import { Clock, FileDown, Files, Sparkles } from 'lucide-react';
import { downloadCombinedDigestsPdf, downloadDigestPdf } from '../services/pdfExport';
import type { AgendaItem, NightlyDigest, UserProfile } from '../types/monitoring';

interface DigestPanelProps {
  digests: NightlyDigest[];
  agendas: AgendaItem[];
  profile: UserProfile | null;
  userEmail: string;
  generating: boolean;
  onGenerateDigestNow: () => void;
}

function formatTimeDigits(hour: number, minute: number): string {
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

export const DigestPanel: React.FC<DigestPanelProps> = ({
  digests,
  agendas,
  profile,
  userEmail,
  generating,
  onGenerateDigestNow,
}) => {
  const [selectedDigestId, setSelectedDigestId] = useState<string | null>(null);
  const [checkedDigestIds, setCheckedDigestIds] = useState<string[]>([]);

  // Keep checked list valid as digests update, and pre-select all when multiple digests exist initially
  useEffect(() => {
    setCheckedDigestIds((prev) => {
      const validIds = new Set(digests.map((d) => d.id));
      const filtered = prev.filter((id) => validIds.has(id));
      if (filtered.length > 0) return filtered;
      return digests.map((d) => d.id);
    });
  }, [digests]);

  const activeDigest = useMemo(() => {
    if (digests.length === 0) return null;
    if (selectedDigestId) {
      return digests.find((d) => d.id === selectedDigestId) ?? digests[0];
    }
    return digests[0];
  }, [digests, selectedDigestId]);

  const digestAgendas = useMemo(() => {
    if (!activeDigest) return agendas;
    const set = new Set(activeDigest.agendaIds);
    const matched = agendas.filter((a) => set.has(a.id));
    return matched.length > 0 ? matched : agendas;
  }, [activeDigest, agendas]);

  const selectedDigestsForMerge = useMemo(() => {
    const idSet = new Set(checkedDigestIds);
    return digests.filter((d) => idSet.has(d.id));
  }, [digests, checkedDigestIds]);

  const allSelected = digests.length > 0 && checkedDigestIds.length === digests.length;

  const toggleDigestChecked = (id: string) => {
    setCheckedDigestIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const toggleSelectAll = () => {
    if (allSelected) {
      setCheckedDigestIds([]);
    } else {
      setCheckedDigestIds(digests.map((d) => d.id));
    }
  };

  const scheduledClock = profile
    ? formatTimeDigits(profile.digestHour, profile.digestMinute)
    : '21:00';

  return (
    <section className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            Catatan Penjadwalan Otomatis ({scheduledClock})
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Rekap harian email & pesan yang mengandung jadwal meeting, interview, dan tes online — unduh per hari atau gabungkan beberapa hari dalam satu PDF
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onGenerateDigestNow}
            disabled={generating}
            className="min-h-[44px] inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-60 transition-colors whitespace-nowrap"
          >
            <Sparkles className="w-4 h-4 text-blue-600" />
            <span>{generating ? 'Menyusun Catatan...' : 'Buat Catatan Sekarang'}</span>
          </button>

          {activeDigest && (
            <button
              type="button"
              onClick={() => downloadDigestPdf(activeDigest, digestAgendas, userEmail)}
              className="min-h-[44px] inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50 transition-colors whitespace-nowrap"
            >
              <FileDown className="w-4 h-4 text-blue-600" />
              <span>Unduh PDF Harian</span>
            </button>
          )}

          {digests.length > 0 && (
            <button
              type="button"
              disabled={selectedDigestsForMerge.length === 0}
              onClick={() =>
                downloadCombinedDigestsPdf(selectedDigestsForMerge, agendas, userEmail)
              }
              className="min-h-[44px] inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50 transition-colors whitespace-nowrap"
            >
              <Files className="w-4 h-4" />
              <span>
                Unduh PDF Gabungan ({selectedDigestsForMerge.length} Hari)
              </span>
            </button>
          )}
        </div>
      </div>

      {!activeDigest ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center space-y-3">
          <Clock className="w-8 h-8 text-slate-400 mx-auto" />
          <p className="text-sm font-semibold text-slate-900">
            Belum ada catatan jadwal pukul {scheduledClock} yang tersimpan
          </p>
          <p className="text-xs text-slate-500 max-w-md mx-auto leading-relaxed">
            Sistem akan membuat catatan ini secara otomatis setiap pukul {scheduledClock} WIB, atau
            Anda dapat menekan tombol Buat Catatan Sekarang untuk menyusun dan mengunduh PDF kapan saja.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-8 bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-slate-100">
              <div>
                <p className="text-xs font-medium text-blue-600">
                  Rekap Tanggal {activeDigest.digestDate}
                </p>
                <h3 className="text-lg font-bold text-slate-900 mt-0.5">
                  Ringkasan Agenda Penting Pelamar & Profesional
                </h3>
              </div>
              <span className="text-xs font-mono tabular-nums text-slate-500">
                {new Intl.DateTimeFormat('id-ID', {
                  day: '2-digit',
                  month: 'short',
                  hour: '2-digit',
                  minute: '2-digit',
                }).format(new Date(activeDigest.generatedAtIso))}
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                <p className="text-[11px] text-slate-500">Total Agenda</p>
                <p className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-1">
                  {activeDigest.totalAgendas}
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                <p className="text-[11px] text-slate-500">Interview</p>
                <p className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-1">
                  {activeDigest.interviewCount}
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                <p className="text-[11px] text-slate-500">Tes Online</p>
                <p className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-1">
                  {activeDigest.testCount}
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                <p className="text-[11px] text-slate-500">Meeting</p>
                <p className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-1">
                  {activeDigest.meetingCount}
                </p>
              </div>
            </div>

            <div className="rounded-xl bg-slate-50 border border-slate-200 p-4">
              <h4 className="text-xs font-semibold text-slate-900 mb-1.5">Catatan Eksekutif</h4>
              <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-line">
                {activeDigest.summaryText}
              </p>
            </div>

            <div className="space-y-3">
              <h4 className="text-xs font-semibold text-slate-900">
                Rincian Jadwal Dalam Catatan Ini ({digestAgendas.length})
              </h4>
              {digestAgendas.length === 0 ? (
                <p className="text-xs text-slate-500">
                  Tidak ada agenda aktif pada tanggal catatan ini.
                </p>
              ) : (
                <ul className="divide-y divide-slate-100 border border-slate-200 rounded-xl">
                  {digestAgendas.map((item, idx) => (
                    <li key={item.id} className="p-3.5 space-y-1">
                      <div className="flex flex-wrap items-center gap-x-2 text-[11px] text-slate-500">
                        <span className="font-semibold text-blue-600">
                          {item.agendaType === 'interview'
                            ? 'Interview'
                            : item.agendaType === 'online_test'
                              ? 'Tes Online'
                              : 'Meeting'}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{item.companyOrHost}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">
                          {new Intl.DateTimeFormat('id-ID', {
                            day: '2-digit',
                            month: 'short',
                            hour: '2-digit',
                            minute: '2-digit',
                          }).format(new Date(item.startIso))}
                        </span>
                      </div>
                      <p className="text-sm font-semibold text-slate-900">
                        {idx + 1}. {item.title}
                      </p>
                      {item.notes && (
                        <p className="text-xs text-slate-600 line-clamp-2">{item.notes}</p>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          <aside className="lg:col-span-4 bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-900">
                Riwayat & Gabung PDF ({digests.length})
              </h3>
              {digests.length > 1 && (
                <button
                  type="button"
                  onClick={toggleSelectAll}
                  className="text-xs font-medium text-blue-600 hover:underline whitespace-nowrap shrink-0"
                >
                  {allSelected ? 'Batal Pilih Semua' : 'Pilih Semua'}
                </button>
              )}
            </div>
            <p className="text-[11px] text-slate-500">
              Centang beberapa tanggal untuk digabungkan menjadi satu laporan PDF komprehensif.
            </p>
            <ul className="divide-y divide-slate-100">
              {digests.map((d) => {
                const selected = activeDigest.id === d.id;
                const checked = checkedDigestIds.includes(d.id);
                return (
                  <li key={d.id} className="py-1.5 flex items-center gap-2.5">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleDigestChecked(d.id)}
                      aria-label={`Pilih catatan tanggal ${d.digestDate} untuk laporan PDF gabungan`}
                      className="w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600 shrink-0 cursor-pointer"
                    />
                    <button
                      type="button"
                      onClick={() => setSelectedDigestId(d.id)}
                      className={`flex-1 min-w-0 text-left px-3 py-2 rounded-xl transition-colors ${
                        selected
                          ? 'bg-blue-50 text-blue-900'
                          : 'hover:bg-slate-50 text-slate-700'
                      }`}
                    >
                      <p className="text-xs font-semibold font-mono tabular-nums">
                        {d.digestDate}
                      </p>
                      <p className="text-[11px] text-slate-500 mt-0.5 font-mono tabular-nums">
                        {d.totalAgendas} agenda · {d.interviewCount} interview · {d.testCount} tes
                      </p>
                    </button>
                  </li>
                );
              })}
            </ul>
          </aside>
        </div>
      )}
    </section>
  );
};
