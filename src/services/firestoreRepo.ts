import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import type {
  AgendaItem,
  AgendaStatus,
  FilterRule,
  FilteredNotification,
  NightlyDigest,
  UserProfile,
} from '../types/monitoring';
import { getDb, handleFirestoreError, OperationType } from './firebase';

function sanitizeId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
  return cleaned || `id_${Date.now()}`;
}

export async function ensureUserProfile(user: User): Promise<UserProfile> {
  const uid = user.uid;
  const userRef = doc(getDb(), 'users', uid);
  const path = `users/${uid}`;

  try {
    const snap = await getDoc(userRef);
    if (snap.exists()) {
      return snap.data() as UserProfile;
    }

    const defaultProfile: UserProfile = {
      uid,
      email: (user.email || 'user@example.com').slice(0, 254),
      displayName: (user.displayName || user.email?.split('@')[0] || 'Pengguna').slice(0, 120),
      digestHour: 21,
      digestMinute: 0,
      autoCalendarSync: false,
      pushEnabled: false,
      telegramHandle: '',
      webhookUrl: '',
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone.slice(0, 64) || 'Asia/Jakarta',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    await setDoc(userRef, defaultProfile);

    // Seed 3 starter filter rules once on fresh profile creation
    const starterRules: Array<Omit<FilterRule, 'id' | 'createdAt' | 'updatedAt'>> = [
      {
        ownerId: uid,
        name: 'Undangan Interview Kerja',
        channel: 'both',
        keywords: ['interview', 'wawancara', 'hrd', 'rekrutmen', 'user interview'],
        category: 'interview',
        priority: 'high',
        isActive: true,
      },
      {
        ownerId: uid,
        name: 'Tes Online & Assessment',
        channel: 'both',
        keywords: ['online test', 'psikotes', 'assessment', 'hackerrank', 'codility', 'technical test'],
        category: 'online_test',
        priority: 'high',
        isActive: true,
      },
      {
        ownerId: uid,
        name: 'Meeting & Sinkronisasi',
        channel: 'both',
        keywords: ['meeting', 'google meet', 'zoom', 'undangan rapat', 'jadwal'],
        category: 'meeting',
        priority: 'medium',
        isActive: true,
      },
    ];

    await Promise.all(
      starterRules.map((rule, idx) =>
        setDoc(doc(getDb(), 'users', uid, 'filterRules', `starter_${idx + 1}`), {
          ...rule,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      )
    );

    return defaultProfile;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateUserProfileSettings(
  uid: string,
  patch: Partial<
    Pick<
      UserProfile,
      | 'displayName'
      | 'digestHour'
      | 'digestMinute'
      | 'autoCalendarSync'
      | 'pushEnabled'
      | 'telegramHandle'
      | 'webhookUrl'
      | 'timezone'
    >
  >
): Promise<void> {
  const path = `users/${uid}`;
  try {
    const cleanPatch: Record<string, unknown> = {
      updatedAt: serverTimestamp(),
    };
    if (patch.displayName !== undefined) cleanPatch.displayName = patch.displayName.slice(0, 120);
    if (patch.digestHour !== undefined) cleanPatch.digestHour = Math.max(0, Math.min(23, Math.trunc(patch.digestHour)));
    if (patch.digestMinute !== undefined) cleanPatch.digestMinute = Math.max(0, Math.min(59, Math.trunc(patch.digestMinute)));
    if (patch.autoCalendarSync !== undefined) cleanPatch.autoCalendarSync = Boolean(patch.autoCalendarSync);
    if (patch.pushEnabled !== undefined) cleanPatch.pushEnabled = Boolean(patch.pushEnabled);
    if (patch.telegramHandle !== undefined) cleanPatch.telegramHandle = patch.telegramHandle.slice(0, 64);
    if (patch.webhookUrl !== undefined) {
      const trimmed = patch.webhookUrl.trim().slice(0, 500);
      if (trimmed && !/^https?:\/\//i.test(trimmed)) {
        throw new Error('URL webhook harus diawali dengan http:// atau https://');
      }
      cleanPatch.webhookUrl = trimmed;
    }
    if (patch.timezone !== undefined) cleanPatch.timezone = patch.timezone.slice(0, 64);

    await updateDoc(doc(getDb(), 'users', uid), cleanPatch);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export function subscribeUserProfile(
  uid: string,
  onData: (profile: UserProfile | null) => void
): Unsubscribe {
  const path = `users/${uid}`;
  return onSnapshot(
    doc(getDb(), 'users', uid),
    (snap) => {
      onData(snap.exists() ? (snap.data() as UserProfile) : null);
    },
    (error) => handleFirestoreError(error, OperationType.GET, path)
  );
}

export function subscribeFilterRules(
  uid: string,
  onData: (rules: FilterRule[]) => void
): Unsubscribe {
  const path = `users/${uid}/filterRules`;
  const q = query(
    collection(getDb(), path),
    where('ownerId', '==', uid),
    orderBy('createdAt', 'desc'),
    limit(50)
  );
  return onSnapshot(
    q,
    (snap) => {
      onData(snap.docs.map((d) => ({ ...(d.data() as Omit<FilterRule, 'id'>), id: d.id })));
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path)
  );
}

export async function createFilterRule(
  uid: string,
  rule: Omit<FilterRule, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
): Promise<void> {
  const ruleId = sanitizeId(`rule_${Date.now()}`);
  const path = `users/${uid}/filterRules/${ruleId}`;
  const keywords = rule.keywords
    .map((k) => k.trim().slice(0, 60))
    .filter(Boolean)
    .slice(0, 10);

  if (keywords.length === 0) {
    throw new Error('Minimal satu kata kunci harus diisi.');
  }

  try {
    await setDoc(doc(getDb(), path), {
      ownerId: uid,
      name: rule.name.trim().slice(0, 100),
      channel: rule.channel,
      keywords,
      category: rule.category,
      priority: rule.priority,
      isActive: Boolean(rule.isActive),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function toggleFilterRuleActive(
  uid: string,
  ruleId: string,
  isActive: boolean
): Promise<void> {
  const path = `users/${uid}/filterRules/${ruleId}`;
  try {
    await updateDoc(doc(getDb(), path), {
      isActive,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteFilterRule(uid: string, ruleId: string): Promise<void> {
  const path = `users/${uid}/filterRules/${ruleId}`;
  try {
    await deleteDoc(doc(getDb(), path));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function subscribeNotifications(
  uid: string,
  onData: (items: FilteredNotification[]) => void
): Unsubscribe {
  const path = `users/${uid}/notifications`;
  const q = query(
    collection(getDb(), path),
    where('ownerId', '==', uid),
    orderBy('createdAt', 'desc'),
    limit(50)
  );
  return onSnapshot(
    q,
    (snap) => {
      onData(
        snap.docs.map((d) => ({ ...(d.data() as Omit<FilteredNotification, 'id'>), id: d.id }))
      );
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path)
  );
}

export async function saveFilteredNotification(
  uid: string,
  notif: Omit<FilteredNotification, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  const notifId = sanitizeId(`${notif.source}_${notif.externalId}`);
  const path = `users/${uid}/notifications/${notifId}`;

  try {
    const existingSnap = await getDoc(doc(getDb(), path));
    if (existingSnap.exists()) {
      return notifId;
    }

    await setDoc(doc(getDb(), path), {
      ownerId: uid,
      source: notif.source,
      externalId: notif.externalId.slice(0, 200),
      sender: (notif.sender || 'Pengirim').slice(0, 200),
      senderHandle: (notif.senderHandle || '').slice(0, 200),
      subject: (notif.subject || 'Notifikasi Baru').slice(0, 300),
      snippet: (notif.snippet || '').slice(0, 1000),
      matchedRule: (notif.matchedRule || 'Filter').slice(0, 100),
      category: notif.category,
      priority: notif.priority,
      sentiment: notif.sentiment || 'neutral',
      isRead: Boolean(notif.isRead),
      hasSchedule: Boolean(notif.hasSchedule),
      receivedAtIso: notif.receivedAtIso.slice(0, 64),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return notifId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function markNotificationRead(
  uid: string,
  notificationId: string,
  isRead: boolean
): Promise<void> {
  const path = `users/${uid}/notifications/${notificationId}`;
  try {
    await updateDoc(doc(getDb(), path), {
      isRead,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export function subscribeAgendas(
  uid: string,
  onData: (items: AgendaItem[]) => void
): Unsubscribe {
  const path = `users/${uid}/agendas`;
  const q = query(
    collection(getDb(), path),
    where('ownerId', '==', uid),
    orderBy('createdAt', 'desc'),
    limit(50)
  );
  return onSnapshot(
    q,
    (snap) => {
      onData(snap.docs.map((d) => ({ ...(d.data() as Omit<AgendaItem, 'id'>), id: d.id })));
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path)
  );
}

export async function saveAgendaItem(
  uid: string,
  agenda: Omit<AgendaItem, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>,
  customId?: string
): Promise<string> {
  const agendaId = sanitizeId(customId || `ag_${agenda.source}_${agenda.sourceNotificationId || Date.now()}`);
  const path = `users/${uid}/agendas/${agendaId}`;

  try {
    const existingSnap = await getDoc(doc(getDb(), path));
    if (existingSnap.exists()) {
      return agendaId;
    }

    await setDoc(doc(getDb(), path), {
      ownerId: uid,
      source: agenda.source,
      sourceNotificationId: (agenda.sourceNotificationId || '').slice(0, 128),
      title: (agenda.title || 'Agenda Baru').slice(0, 240),
      companyOrHost: (agenda.companyOrHost || 'Eksternal').slice(0, 160),
      agendaType: agenda.agendaType,
      startIso: agenda.startIso.slice(0, 64),
      endIso: agenda.endIso.slice(0, 64),
      locationOrLink: (agenda.locationOrLink || '').slice(0, 500),
      notes: (agenda.notes || '').slice(0, 1500),
      status: agenda.status,
      calendarSynced: Boolean(agenda.calendarSynced),
      calendarEventId: (agenda.calendarEventId || '').slice(0, 200),
      reminderSent: Boolean(agenda.reminderSent),
      digestDate: agenda.digestDate.slice(0, 16),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return agendaId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function markAgendaCalendarSynced(
  uid: string,
  agendaId: string,
  calendarEventId: string
): Promise<void> {
  const path = `users/${uid}/agendas/${agendaId}`;
  try {
    await updateDoc(doc(getDb(), path), {
      calendarSynced: true,
      calendarEventId: calendarEventId.slice(0, 200),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateAgendaStatus(
  uid: string,
  agendaId: string,
  status: AgendaStatus
): Promise<void> {
  const path = `users/${uid}/agendas/${agendaId}`;
  try {
    await updateDoc(doc(getDb(), path), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteAgendaItem(uid: string, agendaId: string): Promise<void> {
  const path = `users/${uid}/agendas/${agendaId}`;
  try {
    await deleteDoc(doc(getDb(), path));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function subscribeDigests(
  uid: string,
  onData: (items: NightlyDigest[]) => void
): Unsubscribe {
  const path = `users/${uid}/digests`;
  const q = query(
    collection(getDb(), path),
    where('ownerId', '==', uid),
    orderBy('createdAt', 'desc'),
    limit(20)
  );
  return onSnapshot(
    q,
    (snap) => {
      onData(snap.docs.map((d) => ({ ...(d.data() as Omit<NightlyDigest, 'id'>), id: d.id })));
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path)
  );
}

export async function saveNightlyDigest(
  uid: string,
  digest: Omit<NightlyDigest, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  const digestId = sanitizeId(`digest_${digest.digestDate}`);
  const path = `users/${uid}/digests/${digestId}`;

  try {
    const existingSnap = await getDoc(doc(getDb(), path));
    if (existingSnap.exists()) {
      await updateDoc(doc(getDb(), path), {
        generatedAtIso: digest.generatedAtIso.slice(0, 64),
        summaryText: (digest.summaryText || 'Catatan jadwal harian').slice(0, 3000),
        totalAgendas: Math.max(0, Math.min(500, Math.trunc(digest.totalAgendas))),
        interviewCount: Math.max(0, Math.min(500, Math.trunc(digest.interviewCount))),
        meetingCount: Math.max(0, Math.min(500, Math.trunc(digest.meetingCount))),
        testCount: Math.max(0, Math.min(500, Math.trunc(digest.testCount))),
        agendaIds: digest.agendaIds.slice(0, 50),
        updatedAt: serverTimestamp(),
      });
      return digestId;
    }

    await setDoc(doc(getDb(), path), {
      ownerId: uid,
      digestDate: digest.digestDate.slice(0, 16),
      generatedAtIso: digest.generatedAtIso.slice(0, 64),
      summaryText: (digest.summaryText || 'Catatan jadwal harian').slice(0, 3000),
      totalAgendas: Math.max(0, Math.min(500, Math.trunc(digest.totalAgendas))),
      interviewCount: Math.max(0, Math.min(500, Math.trunc(digest.interviewCount))),
      meetingCount: Math.max(0, Math.min(500, Math.trunc(digest.meetingCount))),
      testCount: Math.max(0, Math.min(500, Math.trunc(digest.testCount))),
      agendaIds: digest.agendaIds.slice(0, 50),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return digestId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}
