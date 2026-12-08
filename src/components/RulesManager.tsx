import React, { useEffect, useState } from 'react';
import { Bell, Copy, Plus, Send, Trash2 } from 'lucide-react';
import { buildApiUrl } from '../services/runtimeBackend';
import type {
  FilterRule,
  MessageCategory,
  PriorityLevel,
  RuleChannel,
  UserProfile,
} from '../types/monitoring';

interface RulesManagerProps {
  rules: FilterRule[];
  profile: UserProfile | null;
  pushPermission: string;
  backendAvailable: boolean;
  telegramBotStatus: { botConfigured: boolean; botUsername: string | null } | null;
  onCreateRule: (rule: {
    name: string;
    channel: RuleChannel;
    keywords: string[];
    category: MessageCategory;
    priority: PriorityLevel;
    isActive: boolean;
  }) => Promise<void>;
  onToggleRule: (ruleId: string, isActive: boolean) => Promise<void>;
  onRequestDeleteRule: (rule: FilterRule) => void;
  onEnablePush: () => Promise<void>;
  onSendTestPush: () => Promise<void>;
  onUpdateDigestSchedule: (hour: number, minute: number, telegramHandle: string) => Promise<void>;
  onSaveWebhookUrl: (webhookUrl: string) => Promise<void>;
  onTestWebhookUrl: (webhookUrl: string) => Promise<void>;
  onIngestTelegramMessage: (payload: {
    sender: string;
    senderHandle: string;
    body: string;
  }) => Promise<void>;
}

export const RulesManager: React.FC<RulesManagerProps> = ({
  rules,
  profile,
  pushPermission,
  backendAvailable,
  telegramBotStatus,
  onCreateRule,
  onToggleRule,
  onRequestDeleteRule,
  onEnablePush,
  onSendTestPush,
  onUpdateDigestSchedule,
  onSaveWebhookUrl,
  onTestWebhookUrl,
  onIngestTelegramMessage,
}) => {
  const [name, setName] = useState('');
  const [channel, setChannel] = useState<RuleChannel>('both');
  const [keywordsText, setKeywordsText] = useState('');
  const [category, setCategory] = useState<MessageCategory>('interview');
  const [priority, setPriority] = useState<PriorityLevel>('high');
  const [savingRule, setSavingRule] = useState(false);

  const [digestHour, setDigestHour] = useState(profile?.digestHour ?? 21);
  const [digestMinute, setDigestMinute] = useState(profile?.digestMinute ?? 0);
  const [telegramHandle, setTelegramHandle] = useState(profile?.telegramHandle ?? '');
  const [webhookUrlInput, setWebhookUrlInput] = useState(profile?.webhookUrl ?? '');
  const [savingPrefs, setSavingPrefs] = useState(false);
  const [savingWebhook, setSavingWebhook] = useState(false);
  const [testingWebhook, setTestingWebhook] = useState(false);
  const [webhookStatusMsg, setWebhookStatusMsg] = useState<string | null>(null);

  const [tgSender, setTgSender] = useState('');
  const [tgUsername, setTgUsername] = useState('');
  const [tgBody, setTgBody] = useState('');
  const [sendingTg, setSendingTg] = useState(false);
  const [copiedWebhook, setCopiedWebhook] = useState(false);

  useEffect(() => {
    if (profile) {
      setDigestHour(profile.digestHour);
      setDigestMinute(profile.digestMinute);
      setTelegramHandle(profile.telegramHandle ?? '');
      setWebhookUrlInput(profile.webhookUrl ?? '');
    }
  }, [profile]);

  const webhookUrl = (() => {
    const suffix = profile?.uid
      ? `/api/webhooks/telegram/${encodeURIComponent(profile.uid)}`
      : '/api/webhooks/telegram';
    const built = buildApiUrl(suffix);
    if (built.startsWith('http')) return built;
    return typeof window !== 'undefined' ? `${window.location.origin}${built}` : built;
  })();

  const handleRuleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const keywords = keywordsText
      .split(',')
      .map((k) => k.trim())
      .filter(Boolean);
    if (!name.trim() || keywords.length === 0) return;

    setSavingRule(true);
    try {
      await onCreateRule({
        name: name.trim(),
        channel,
        keywords,
        category,
        priority,
        isActive: true,
      });
      setName('');
      setKeywordsText('');
    } finally {
      setSavingRule(false);
    }
  };

  const handlePrefsSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingPrefs(true);
    try {
      await onUpdateDigestSchedule(digestHour, digestMinute, telegramHandle);
    } finally {
      setSavingPrefs(false);
    }
  };

  const handleTgSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tgSender.trim() || !tgBody.trim()) return;
    setSendingTg(true);
    try {
      await onIngestTelegramMessage({
        sender: tgSender.trim(),
        senderHandle: tgUsername.trim(),
        body: tgBody.trim(),
      });
      setTgSender('');
      setTgUsername('');
      setTgBody('');
    } finally {
      setSendingTg(false);
    }
  };

  const fillSampleInterviewTg = () => {
    setTgSender('HRD PT Nusantara Digital');
    setTgUsername('@hrd_nusantara');
    setTgBody(
      'Halo, selamat! Anda lolos ke tahap Technical Interview & Online Test untuk posisi Frontend Engineer. Jadwal interview besok pukul 14:00 WIB melalui Google Meet: https://meet.google.com/abc-defg-hij. Mohon konfirmasi kehadiran.'
    );
  };

  const copyWebhook = async () => {
    await navigator.clipboard.writeText(webhookUrl);
    setCopiedWebhook(true);
    window.setTimeout(() => setCopiedWebhook(false), 2000);
  };

  const handleSaveWebhook = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingWebhook(true);
    setWebhookStatusMsg(null);
    try {
      await onSaveWebhookUrl(webhookUrlInput.trim());
      setWebhookStatusMsg(
        webhookUrlInput.trim() ? 'URL webhook tersimpan.' : 'URL webhook dihapus.'
      );
    } catch (err) {
      setWebhookStatusMsg(err instanceof Error ? err.message : 'Gagal menyimpan URL webhook.');
    } finally {
      setSavingWebhook(false);
    }
  };

  const handleTestWebhook = async () => {
    setTestingWebhook(true);
    setWebhookStatusMsg(null);
    try {
      await onTestWebhookUrl(webhookUrlInput.trim());
      setWebhookStatusMsg('Payload uji berhasil dikirim ke webhook.');
    } catch (err) {
      setWebhookStatusMsg(err instanceof Error ? err.message : 'Gagal menguji webhook.');
    } finally {
      setTestingWebhook(false);
    }
  };

  return (
    <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      <div className="lg:col-span-7 space-y-6">
        <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Aturan Filter Notifikasi 24/7
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Pesan Gmail dan Telegram yang cocok dengan kata kunci akan diprioritaskan ke dashboard dan pengingat push
            </p>
          </div>

          <form onSubmit={(e) => void handleRuleSubmit(e)} className="space-y-3 pt-1">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Nama Aturan
                </label>
                <input
                  type="text"
                  required
                  maxLength={100}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Misal: Undangan Interview Tech"
                  className="w-full min-h-[42px] px-3.5 rounded-xl border border-slate-200 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Sumber Kanal
                </label>
                <select
                  value={channel}
                  onChange={(e) => setChannel(e.target.value as RuleChannel)}
                  className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                >
                  <option value="both">Email & Telegram</option>
                  <option value="email">Hanya Gmail</option>
                  <option value="telegram">Hanya Telegram</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Kata Kunci Filter (pisahkan dengan koma)
              </label>
              <input
                type="text"
                required
                value={keywordsText}
                onChange={(e) => setKeywordsText(e.target.value)}
                placeholder="interview, psikotes, hackerrank, zoom, google meet"
                className="w-full min-h-[42px] px-3.5 rounded-xl border border-slate-200 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Kategori
                </label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as MessageCategory)}
                  className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                >
                  <option value="interview">Interview Kerja</option>
                  <option value="online_test">Tes Online</option>
                  <option value="meeting">Meeting / Rapat</option>
                  <option value="urgent">Mendesak</option>
                  <option value="general">Umum</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Prioritas Notifikasi
                </label>
                <select
                  value={priority}
                  onChange={(e) => setPriority(e.target.value as PriorityLevel)}
                  className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                >
                  <option value="high">Tinggi (Kirim Push)</option>
                  <option value="medium">Sedang</option>
                  <option value="low">Rendah</option>
                </select>
              </div>
            </div>

            <button
              type="submit"
              disabled={savingRule}
              className="min-h-[44px] inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-60 transition-colors"
            >
              <Plus className="w-4 h-4" />
              <span>{savingRule ? 'Menyimpan...' : 'Tambah Aturan Filter'}</span>
            </button>
          </form>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
          <div className="px-4 sm:px-5 py-3.5 border-b border-slate-100">
            <h3 className="text-sm font-semibold text-slate-900">
              Daftar Aturan Aktif ({rules.length})
            </h3>
          </div>
          {rules.length === 0 ? (
            <p className="p-6 text-xs text-slate-500 text-center">
              Belum ada aturan filter tersimpan.
            </p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {rules.map((rule) => (
                <li
                  key={rule.id}
                  className="p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2 text-xs text-slate-500">
                      <span className="font-medium text-slate-700">
                        {rule.channel === 'both'
                          ? 'Email & Telegram'
                          : rule.channel === 'email'
                            ? 'Gmail'
                            : 'Telegram'}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {rule.priority === 'high'
                          ? 'Prioritas Tinggi'
                          : rule.priority === 'medium'
                            ? 'Prioritas Sedang'
                            : 'Prioritas Rendah'}
                      </span>
                    </div>
                    <p className="text-sm font-semibold text-slate-900 mt-0.5">{rule.name}</p>
                    <p className="text-xs text-slate-600 mt-0.5 truncate">
                      Kata kunci: {rule.keywords.join(', ')}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => void onToggleRule(rule.id, !rule.isActive)}
                      className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-medium border transition-colors ${
                        rule.isActive
                          ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                          : 'border-slate-200 bg-slate-50 text-slate-600'
                      }`}
                    >
                      {rule.isActive ? 'Aktif' : 'Nonaktif'}
                    </button>
                    <button
                      type="button"
                      onClick={() => onRequestDeleteRule(rule)}
                      aria-label={`Hapus aturan ${rule.name}`}
                      className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl border border-slate-200 text-red-600 hover:bg-red-50 transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <div className="lg:col-span-5 space-y-6">
        <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Pengingat Push Notification
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Status izin browser: <strong className="text-slate-800">{pushPermission}</strong>
              </p>
            </div>
            <Bell className="w-5 h-5 text-blue-600 shrink-0" />
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void onEnablePush()}
              className="min-h-[44px] inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700 transition-colors"
            >
              <span>Aktifkan Push Notification</span>
            </button>
            <button
              type="button"
              onClick={() => void onSendTestPush()}
              className="min-h-[44px] inline-flex items-center gap-2 rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors"
            >
              <span>Uji Notifikasi</span>
            </button>
          </div>

          <form onSubmit={(e) => void handlePrefsSubmit(e)} className="pt-3 border-t border-slate-100 space-y-3">
            <h4 className="text-xs font-semibold text-slate-900">
              Jadwal Catatan Otomatis & Username Telegram
            </h4>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Jam Kirim Rekap (0-23)
                </label>
                <input
                  type="number"
                  min={0}
                  max={23}
                  value={digestHour}
                  onChange={(e) => setDigestHour(Number(e.target.value))}
                  className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 text-sm font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Menit (0-59)
                </label>
                <input
                  type="number"
                  min={0}
                  max={59}
                  value={digestMinute}
                  onChange={(e) => setDigestMinute(Number(e.target.value))}
                  className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 text-sm font-mono tabular-nums"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">
                Chat ID / Username Telegram (isi Chat ID angka untuk pengingat ke Telegram)
              </label>
              <input
                type="text"
                maxLength={64}
                value={telegramHandle}
                onChange={(e) => setTelegramHandle(e.target.value)}
                placeholder="Contoh: 123456789 atau @username"
                className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 text-sm font-mono"
              />
            </div>

            <button
              type="submit"
              disabled={savingPrefs}
              className="min-h-[42px] w-full rounded-xl bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-60 transition-colors"
            >
              {savingPrefs ? 'Menyimpan Pengaturan...' : 'Simpan Pengaturan Pemantauan'}
            </button>
          </form>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4">
          <div>
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-900">
                Pemantauan Telegram (Tanpa Verifikasi)
              </h3>
              <span className="text-[11px] font-medium text-slate-600">
                {!backendAvailable
                  ? 'Mode Browser / GitHub Pages'
                  : telegramBotStatus?.botConfigured
                    ? `Bot aktif ${telegramBotStatus.botUsername || ''}`
                    : 'Mode Direct / Webhook'}
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-1 leading-relaxed">
              {backendAvailable
                ? 'Pesan dari Bot Telegram (`TELEGRAM_BOT_TOKEN`) dipantau 24/7 otomatis lewat polling, atau arahkan webhook Telegram ke URL di bawah ini tanpa langkah verifikasi apa pun.'
                : 'Pada hosting statis (GitHub Pages), Anda tetap dapat memproses pesan Telegram secara langsung lewat form di bawah ini atau menghubungkan server backend via VITE_API_BASE_URL.'}
            </p>
          </div>

          {backendAvailable && (
            <div className="space-y-1.5">
              <span className="block text-[11px] font-medium text-slate-600">
                Endpoint Webhook Masuk Khusus Akun Anda
              </span>
              <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2">
                <code className="text-[11px] font-mono text-slate-700 truncate flex-1">
                  {webhookUrl}
                </code>
                <button
                  type="button"
                  onClick={() => void copyWebhook()}
                  className="min-h-[34px] px-2.5 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-100 inline-flex items-center gap-1 shrink-0"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>{copiedWebhook ? 'Tersalin' : 'Salin'}</span>
                </button>
              </div>
            </div>
          )}

          <form
            onSubmit={(e) => void handleSaveWebhook(e)}
            className="space-y-2.5 pt-2 border-t border-slate-100"
          >
            <label className="block text-xs font-semibold text-slate-900">
              URL Webhook Manual (Isi Langsung di Web)
            </label>
            <input
              type="url"
              maxLength={500}
              value={webhookUrlInput}
              onChange={(e) => setWebhookUrlInput(e.target.value)}
              placeholder="https://hook.make.com/... atau endpoint webhook Anda"
              className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
            />
            <div className="flex flex-wrap gap-2">
              <button
                type="submit"
                disabled={savingWebhook}
                className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 disabled:opacity-60 transition-colors"
              >
                {savingWebhook ? 'Menyimpan...' : 'Simpan Webhook'}
              </button>
              <button
                type="button"
                disabled={testingWebhook || !webhookUrlInput.trim()}
                onClick={() => void handleTestWebhook()}
                className="min-h-[38px] px-3.5 py-1.5 rounded-xl border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 transition-colors"
              >
                {testingWebhook ? 'Menguji...' : 'Uji Webhook'}
              </button>
            </div>
            {webhookStatusMsg && (
              <p className="text-[11px] text-slate-600">{webhookStatusMsg}</p>
            )}
          </form>

          <form onSubmit={(e) => void handleTgSubmit(e)} className="space-y-3 pt-2 border-t border-slate-100">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-900">
                Kirim / Uji Pesan Telegram Masuk
              </span>
              <button
                type="button"
                onClick={fillSampleInterviewTg}
                className="text-xs font-medium text-blue-600 hover:underline"
              >
                Isi Contoh Undangan HRD
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <input
                type="text"
                required
                value={tgSender}
                onChange={(e) => setTgSender(e.target.value)}
                placeholder="Nama Pengirim / Grup"
                className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 text-xs"
              />
              <input
                type="text"
                value={tgUsername}
                onChange={(e) => setTgUsername(e.target.value)}
                placeholder="@username Telegram"
                className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 text-xs font-mono"
              />
            </div>

            <textarea
              required
              rows={3}
              value={tgBody}
              onChange={(e) => setTgBody(e.target.value)}
              placeholder="Tempel isi pesan Telegram yang mengandung jadwal interview, tes online, atau meeting..."
              className="w-full p-3 rounded-xl border border-slate-200 text-xs leading-relaxed focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
            />

            <button
              type="submit"
              disabled={sendingTg}
              className="min-h-[44px] w-full inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-60 transition-colors"
            >
              <Send className="w-4 h-4" />
              <span>{sendingTg ? 'Memfilter & Mengekstrak...' : 'Proses Pesan Telegram Real-Time'}</span>
            </button>
          </form>
        </div>
      </div>
    </section>
  );
};
