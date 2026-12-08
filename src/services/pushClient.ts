export async function enablePushNotifications(): Promise<{
  granted: boolean;
  message: string;
}> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return {
      granted: false,
      message: 'Browser ini belum mendukung Notification API.',
    };
  }

  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    return {
      granted: false,
      message: 'Izin notifikasi ditolak. Aktifkan izin notifikasi di pengaturan browser.',
    };
  }

  return {
    granted: true,
    message:
      'Notifikasi real-time aktif melalui WebSocket & Service Worker (tanpa VAPID).',
  };
}

export async function sendLocalPushReminder(title: string, body: string): Promise<void> {
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (Notification.permission !== 'granted') return;

  const iconUrl = `${import.meta.env.BASE_URL}pwa-192x192.png`;

  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg) {
        await reg.showNotification(title, {
          body,
          icon: iconUrl,
          badge: iconUrl,
        });
        return;
      }
    }
    new Notification(title, { body, icon: iconUrl });
  } catch {
    // Ignore notification display failure
  }
}
