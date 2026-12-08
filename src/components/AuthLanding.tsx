import React from 'react';
import { BellRing, CalendarCheck2, FileText, MailCheck } from 'lucide-react';
import { PWAInstallButton } from './PWAInstallButton';

interface AuthLandingProps {
  loading: boolean;
  error: string | null;
  onSignIn: () => void;
}

export const AuthLanding: React.FC<AuthLandingProps> = ({
  loading,
  error,
  onSignIn,
}) => {
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      <header className="w-full max-w-6xl mx-auto px-6 py-4 flex items-center justify-between gap-8 border-b border-slate-200">
        <span className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 font-display">
          Jadwalin
        </span>
        <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
          <a href="#fitur" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
            Fitur Utama
          </a>
          <a href="#rekap" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
            Rekap 21:00
          </a>
          <a href="#integrasi" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
            Google Workspace
          </a>
        </nav>
        <div className="flex items-center gap-3 shrink-0">
          <PWAInstallButton />
        </div>
      </header>

      <main className="flex-1 w-full max-w-6xl mx-auto px-6 py-10 md:py-16 grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
        <div className="lg:col-span-7 space-y-6">
          <p className="text-xs font-medium text-blue-600 tracking-wide">
            Pemantau Email & Telegram 24/7
          </p>
          <h1 className="text-3xl sm:text-4xl lg:text-5xl font-bold tracking-tight text-slate-900 leading-tight text-balance">
            Jangan pernah lewatkan jadwal interview, tes online, dan meeting penting.
          </h1>
          <p className="text-base text-slate-600 leading-relaxed max-w-2xl">
            Hubungkan akun Gmail dan Telegram Anda untuk memfilter notifikasi secara real-time,
            menerima catatan jadwal otomatis setiap pukul 21:00 dalam format PDF, menyinkronkan ke
            Google Calendar, dan mendapatkan pengingat push langsung di ponsel.
          </p>

          <div className="pt-2 flex flex-col sm:flex-row sm:items-center gap-4">
            <button
              type="button"
              onClick={onSignIn}
              disabled={loading}
              className="gsi-material-button"
            >
              <div className="gsi-material-button-content-wrapper">
                <div className="gsi-material-button-icon">
                  <svg
                    version="1.1"
                    xmlns="http://www.w3.org/2000/svg"
                    viewBox="0 0 48 48"
                    style={{ display: 'block' }}
                  >
                    <path
                      fill="#EA4335"
                      d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                    />
                    <path
                      fill="#4285F4"
                      d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                    />
                    <path
                      fill="#34A853"
                      d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                    />
                    <path fill="none" d="M0 0h48v48H0z" />
                  </svg>
                </div>
                <span className="gsi-material-button-contents">
                  {loading ? 'Menghubungkan Akun...' : 'Masuk dengan Google'}
                </span>
              </div>
            </button>
            <span className="text-xs text-slate-500">
              Akses baca Gmail & sinkronisasi Google Calendar dengan izin Anda
            </span>
          </div>

          {error && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
              {error}
            </div>
          )}
        </div>

        <div id="fitur" className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
          <h2 className="text-base font-semibold text-slate-900">
            Alur Pemantauan Otomatis
          </h2>
          <div className="divide-y divide-slate-100">
            <div className="py-3.5 flex items-start gap-3.5">
              <MailCheck className="w-5 h-5 text-blue-600 shrink-0 mt-0.5" />
              <div>
                <h3 className="text-sm font-semibold text-slate-900">Filter Email & Telegram Real-Time</h3>
                <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                  Pesan yang sesuai aturan kata kunci langsung masuk ke feed dashboard dalam hitungan detik tanpa verifikasi rumit.
                </p>
              </div>
            </div>

            <div id="rekap" className="py-3.5 flex items-start gap-3.5">
              <FileText className="w-5 h-5 text-blue-600 shrink-0 mt-0.5" />
              <div>
                <h3 className="text-sm font-semibold text-slate-900">Catatan Jadwal Otomatis 21:00 & PDF</h3>
                <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                  Setiap jam 9 malam, undangan interview, tes online, dan meeting dirangkum rapi dan siap diunduh sebagai PDF.
                </p>
              </div>
            </div>

            <div id="integrasi" className="py-3.5 flex items-start gap-3.5">
              <CalendarCheck2 className="w-5 h-5 text-blue-600 shrink-0 mt-0.5" />
              <div>
                <h3 className="text-sm font-semibold text-slate-900">Sinkronisasi Google Calendar</h3>
                <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                  Agenda terdeteksi langsung disinkronkan ke Google Calendar agar tersedia di laptop dan HP Anda.
                </p>
              </div>
            </div>

            <div className="pt-3.5 flex items-start gap-3.5">
              <BellRing className="w-5 h-5 text-blue-600 shrink-0 mt-0.5" />
              <div>
                <h3 className="text-sm font-semibold text-slate-900">Pengingat Push Notification</h3>
                <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                  Notifikasi push menjaga Anda tetap sigap menghadapi undangan tes dan wawancara mendadak.
                </p>
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
};
