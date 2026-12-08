import React, { useMemo, useState } from 'react';
import {
  CalendarPlus,
  Check,
  Mail,
  RefreshCw,
  Search,
  Send,
} from 'lucide-react';
import type { FilteredNotification, NotificationSource } from '../types/monitoring';

interface MonitorFeedProps {
  notifications: FilteredNotification[];
  syncingGmail: boolean;
  hasWorkspaceToken: boolean;
  onSyncGmailNow: () => void;
  onReconnectWorkspace: () => void;
  onToggleRead: (notificationId: string, nextRead: boolean) => void;
  onJumpToAgendas: () => void;
}

function formatShortTime(iso: string): string {
  try {
    return new Intl.DateTimeFormat('id-ID', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

function getCategoryText(category: FilteredNotification['category']): string {
  switch (category) {
    case 'interview':
      return 'Interview';
    case 'online_test':
      return 'Tes Online';
    case 'meeting':
      return 'Meeting';
    case 'urgent':
      return 'Mendesak';
    default:
      return 'Umum';
  }
}

export const MonitorFeed: React.FC<MonitorFeedProps> = ({
  notifications,
  syncingGmail,
  hasWorkspaceToken,
  onSyncGmailNow,
  onReconnectWorkspace,
  onToggleRead,
  onJumpToAgendas,
}) => {
  const [sourceFilter, setSourceFilter] = useState<'all' | NotificationSource>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const filteredList = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return notifications.filter((item) => {
      if (sourceFilter !== 'all' && item.source !== sourceFilter) return false;
      if (!q) return true;
      return (
        item.sender.toLowerCase().includes(q) ||
        item.subject.toLowerCase().includes(q) ||
        item.snippet.toLowerCase().includes(q) ||
        item.matchedRule.toLowerCase().includes(q)
      );
    });
  }, [notifications, sourceFilter, searchQuery]);

  return (
    <section className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Aliran Notifikasi Terfilter
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Menampilkan pesan Gmail & Telegram yang cocok dengan aturan pemantauan Anda
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {hasWorkspaceToken ? (
              <button
                type="button"
                onClick={onSyncGmailNow}
                disabled={syncingGmail}
                className="min-h-[44px] inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-60 transition-colors whitespace-nowrap"
              >
                <RefreshCw className={`w-4 h-4 ${syncingGmail ? 'animate-spin' : ''}`} />
                <span>{syncingGmail ? 'Memindai Gmail...' : 'Pindai Gmail'}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={onReconnectWorkspace}
                className="min-h-[44px] inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700 transition-colors whitespace-nowrap"
              >
                <Mail className="w-4 h-4" />
                <span>Hubungkan Gmail</span>
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-col sm:flex-row gap-3">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl w-full sm:w-auto">
            {(['all', 'gmail', 'telegram'] as const).map((tab) => {
              const label = tab === 'all' ? 'Semua' : tab === 'gmail' ? 'Gmail' : 'Telegram';
              const active = sourceFilter === tab;
              return (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setSourceFilter(tab)}
                  className={`flex-1 sm:flex-initial min-h-[38px] px-3.5 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>

          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari pengirim, subjek, atau kata kunci..."
              className="w-full min-h-[44px] pl-10 pr-4 rounded-xl border border-slate-200 bg-slate-50 text-sm text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
            />
          </div>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        {filteredList.length === 0 ? (
          <div className="p-8 text-center space-y-3">
            <p className="text-sm font-semibold text-slate-900">
              Belum ada notifikasi yang cocok dengan filter
            </p>
            <p className="text-xs text-slate-500 max-w-md mx-auto leading-relaxed">
              Klik Pindai Gmail untuk memeriksa email terbaru Anda atau kirim pesan Telegram di tab Aturan.
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-slate-100">
            {filteredList.map((item) => (
              <li
                key={item.id}
                className={`p-4 sm:px-5 transition-colors ${
                  item.isRead ? 'bg-white' : 'bg-blue-50/40'
                }`}
              >
                <div className="flex items-start gap-3.5">
                  <div className="w-9 h-9 rounded-xl bg-slate-100 flex items-center justify-center shrink-0 mt-0.5">
                    {item.source === 'gmail' ? (
                      <Mail className="w-4 h-4 text-blue-600" />
                    ) : (
                      <Send className="w-4 h-4 text-sky-600" />
                    )}
                  </div>

                  <div className="flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500">
                      <span className="font-medium text-slate-700">
                        {item.source === 'gmail' ? 'Gmail' : 'Telegram'}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span
                        className={
                          item.priority === 'high'
                            ? 'text-red-600 font-medium'
                            : 'text-slate-600'
                        }
                      >
                        {getCategoryText(item.category)}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        {formatShortTime(item.receivedAtIso)}
                      </span>
                      {item.matchedRule && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="truncate max-w-[180px]">{item.matchedRule}</span>
                        </>
                      )}
                    </div>

                    <h3 className="mt-1 text-sm font-semibold text-slate-900 truncate">
                      {item.subject}
                    </h3>
                    <p className="text-xs font-medium text-slate-600 truncate">
                      {item.sender} {item.senderHandle ? `(${item.senderHandle})` : ''}
                    </p>
                    <p className="mt-1.5 text-xs text-slate-600 line-clamp-2 leading-relaxed">
                      {item.snippet}
                    </p>

                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onToggleRead(item.id, !item.isRead)}
                        className="min-h-[36px] inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>{item.isRead ? 'Tandai Belum Dibaca' : 'Tandai Dibaca'}</span>
                      </button>

                      {item.hasSchedule && (
                        <button
                          type="button"
                          onClick={onJumpToAgendas}
                          className="min-h-[36px] inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 py-1 text-xs font-medium text-blue-700 hover:bg-blue-100 transition-colors"
                        >
                          <CalendarPlus className="w-3.5 h-3.5" />
                          <span>Lihat di Agenda</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
};
