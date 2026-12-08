export type NotificationSource = 'gmail' | 'telegram';
export type RuleChannel = 'email' | 'telegram' | 'both';
export type MessageCategory = 'interview' | 'meeting' | 'online_test' | 'urgent' | 'general';
export type AgendaType = 'interview' | 'meeting' | 'online_test';
export type PriorityLevel = 'high' | 'medium' | 'low';
export type MessageSentiment = 'positive' | 'neutral' | 'urgent';
export type AgendaStatus = 'upcoming' | 'completed' | 'missed';

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  digestHour: number;
  digestMinute: number;
  autoCalendarSync: boolean;
  pushEnabled: boolean;
  telegramHandle: string;
  webhookUrl?: string;
  timezone: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface FilterRule {
  id: string;
  ownerId: string;
  name: string;
  channel: RuleChannel;
  keywords: string[];
  category: MessageCategory;
  priority: PriorityLevel;
  isActive: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface FilteredNotification {
  id: string;
  ownerId: string;
  source: NotificationSource;
  externalId: string;
  sender: string;
  senderHandle: string;
  subject: string;
  snippet: string;
  matchedRule: string;
  category: MessageCategory;
  priority: PriorityLevel;
  sentiment?: MessageSentiment;
  isRead: boolean;
  hasSchedule: boolean;
  receivedAtIso: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AgendaItem {
  id: string;
  ownerId: string;
  source: NotificationSource | 'manual';
  sourceNotificationId: string;
  title: string;
  companyOrHost: string;
  agendaType: AgendaType;
  startIso: string;
  endIso: string;
  locationOrLink: string;
  notes: string;
  status: AgendaStatus;
  calendarSynced: boolean;
  calendarEventId: string;
  reminderSent: boolean;
  digestDate: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface NightlyDigest {
  id: string;
  ownerId: string;
  digestDate: string;
  generatedAtIso: string;
  summaryText: string;
  totalAgendas: number;
  interviewCount: number;
  meetingCount: number;
  testCount: number;
  agendaIds: string[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CalendarEventSummary {
  id: string;
  summary: string;
  startIso: string;
  endIso: string;
  htmlLink?: string;
  location?: string;
}

export interface AnalyzedIncomingResult {
  matchesFilter: boolean;
  matchedRule: string;
  category: MessageCategory;
  priority: PriorityLevel;
  sentiment: MessageSentiment;
  hasSchedule: boolean;
  agenda: {
    title: string;
    companyOrHost: string;
    agendaType: AgendaType;
    startIso: string;
    endIso: string;
    locationOrLink: string;
    notes: string;
  } | null;
}
