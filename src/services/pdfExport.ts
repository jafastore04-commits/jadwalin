import { jsPDF } from 'jspdf';
import type { AgendaItem, NightlyDigest } from '../types/monitoring';

function formatReadableDateTime(iso: string): string {
  try {
    return new Intl.DateTimeFormat('id-ID', {
      weekday: 'short',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

function getAgendaTypeLabel(type: AgendaItem['agendaType']): string {
  if (type === 'interview') return 'Interview Kerja';
  if (type === 'online_test') return 'Tes Online / Assessment';
  return 'Meeting / Rapat';
}

function renderAgendaListSection(
  doc: jsPDF,
  agendas: AgendaItem[],
  startY: number,
  margin: number,
  contentWidth: number,
  pageHeight: number,
  heading: string
): void {
  let y = startY;

  const ensureSpace = (neededMm: number) => {
    if (y + neededMm > pageHeight - 18) {
      doc.addPage();
      y = 18;
    }
  };

  ensureSpace(16);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11.5);
  doc.setTextColor(15, 23, 42);
  doc.text(heading, margin, y);
  y += 6;

  const sortedAgendas = [...agendas].sort(
    (a, b) => new Date(a.startIso).getTime() - new Date(b.startIso).getTime()
  );

  if (sortedAgendas.length === 0) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(100, 116, 139);
    doc.text('Belum ada jadwal meeting, interview, atau tes online yang tersimpan.', margin, y + 4);
    return;
  }

  sortedAgendas.forEach((item, index) => {
    const notesLines = item.notes
      ? doc.splitTextToSize(`Catatan: ${item.notes}`, contentWidth - 10)
      : [];
    const linkLines = item.locationOrLink
      ? doc.splitTextToSize(`Lokasi/Tautan: ${item.locationOrLink}`, contentWidth - 10)
      : [];

    const cardHeight = 24 + linkLines.length * 4.4 + notesLines.length * 4.4 + 4;
    ensureSpace(cardHeight + 4);

    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(203, 213, 225);
    doc.roundedRect(margin, y, contentWidth, cardHeight, 2, 2, 'FD');

    let innerY = y + 6.5;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(15, 23, 42);
    const titleLine = doc.splitTextToSize(`${index + 1}. ${item.title}`, contentWidth - 10);
    doc.text(titleLine[0], margin + 5, innerY);
    innerY += 5.5;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(37, 99, 235);
    const syncText = item.calendarSynced ? 'Tersinkron ke Google Calendar' : 'Belum Sinkron Kalender';
    doc.text(
      `${getAgendaTypeLabel(item.agendaType)}  |  ${item.companyOrHost}  |  ${item.source.toUpperCase()}  |  ${syncText}`,
      margin + 5,
      innerY
    );
    innerY += 5;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(51, 65, 85);
    doc.text(
      `Waktu: ${formatReadableDateTime(item.startIso)} — ${formatReadableDateTime(item.endIso)}`,
      margin + 5,
      innerY
    );
    innerY += 5;

    if (linkLines.length > 0) {
      doc.setTextColor(30, 64, 175);
      doc.text(linkLines, margin + 5, innerY);
      innerY += linkLines.length * 4.4;
    }

    if (notesLines.length > 0) {
      doc.setTextColor(71, 85, 105);
      doc.text(notesLines, margin + 5, innerY);
    }

    y += cardHeight + 4;
  });
}

function addPdfPageNumbers(doc: jsPDF, margin: number, pageHeight: number, footerPrefix: string): void {
  const pageCount = doc.getNumberOfPages();
  for (let p = 1; p <= pageCount; p++) {
    doc.setPage(p);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(148, 163, 184);
    doc.text(`${footerPrefix}  |  Halaman ${p} dari ${pageCount}`, margin, pageHeight - 8);
  }
}

export function downloadDigestPdf(
  digest: NightlyDigest,
  agendas: AgendaItem[],
  userEmail: string
): void {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 16;
  const contentWidth = pageWidth - margin * 2;
  let y = 18;

  const ensureSpace = (neededMm: number) => {
    if (y + neededMm > pageHeight - 18) {
      doc.addPage();
      y = 18;
    }
  };

  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, pageWidth, 34, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(17);
  doc.text('JADWALIN — CATATAN AGENDA 21:00', margin, 14);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(203, 213, 225);
  doc.text(`Tanggal Rekap: ${digest.digestDate}  |  Akun: ${userEmail}`, margin, 22);
  doc.text(`Dibuat: ${formatReadableDateTime(digest.generatedAtIso)}`, margin, 28);

  y = 44;

  const boxW = (contentWidth - 9) / 4;
  const stats = [
    { label: 'Total Agenda', value: String(digest.totalAgendas) },
    { label: 'Interview', value: String(digest.interviewCount) },
    { label: 'Tes Online', value: String(digest.testCount) },
    { label: 'Meeting', value: String(digest.meetingCount) },
  ];

  stats.forEach((stat, idx) => {
    const x = margin + idx * (boxW + 3);
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(x, y, boxW, 18, 2, 2, 'FD');

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text(stat.label, x + 4, y + 6.5);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13);
    doc.setTextColor(15, 23, 42);
    doc.text(stat.value, x + 4, y + 14);
  });

  y += 26;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text('Ringkasan Eksekutif', margin, y);
  y += 5;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(51, 65, 85);
  const summaryLines = doc.splitTextToSize(digest.summaryText, contentWidth - 8);
  const summaryHeight = summaryLines.length * 4.8 + 8;
  ensureSpace(summaryHeight + 6);

  doc.setFillColor(241, 245, 249);
  doc.roundedRect(margin, y, contentWidth, summaryHeight, 2, 2, 'F');
  doc.text(summaryLines, margin + 4, y + 6);
  y += summaryHeight + 10;

  renderAgendaListSection(
    doc,
    agendas,
    y,
    margin,
    contentWidth,
    pageHeight,
    'Daftar Jadwal Teridentifikasi (Email & Telegram)'
  );

  addPdfPageNumbers(doc, margin, pageHeight, 'Jadwalin — Pemantau Notifikasi Email & Telegram 24/7');
  doc.save(`Catatan_Jadwal_Jadwalin_${digest.digestDate}.pdf`);
}

export function downloadCombinedDigestsPdf(
  selectedDigests: NightlyDigest[],
  allAgendas: AgendaItem[],
  userEmail: string
): void {
  if (selectedDigests.length === 0) return;
  if (selectedDigests.length === 1) {
    const single = selectedDigests[0];
    const ids = new Set(single.agendaIds);
    const matched = allAgendas.filter((a) => ids.has(a.id) || a.digestDate === single.digestDate);
    downloadDigestPdf(single, matched.length > 0 ? matched : allAgendas, userEmail);
    return;
  }

  const orderedDigests = [...selectedDigests].sort((a, b) =>
    a.digestDate.localeCompare(b.digestDate)
  );
  const startDate = orderedDigests[0].digestDate;
  const endDate = orderedDigests[orderedDigests.length - 1].digestDate;

  const selectedDates = new Set(orderedDigests.map((d) => d.digestDate));
  const selectedAgendaIds = new Set(orderedDigests.flatMap((d) => d.agendaIds));
  const consolidatedAgendas = allAgendas.filter(
    (a) => selectedAgendaIds.has(a.id) || selectedDates.has(a.digestDate)
  );

  const interviewTotal =
    consolidatedAgendas.length > 0
      ? consolidatedAgendas.filter((a) => a.agendaType === 'interview').length
      : orderedDigests.reduce((acc, d) => acc + d.interviewCount, 0);
  const testTotal =
    consolidatedAgendas.length > 0
      ? consolidatedAgendas.filter((a) => a.agendaType === 'online_test').length
      : orderedDigests.reduce((acc, d) => acc + d.testCount, 0);
  const meetingTotal =
    consolidatedAgendas.length > 0
      ? consolidatedAgendas.filter((a) => a.agendaType === 'meeting').length
      : orderedDigests.reduce((acc, d) => acc + d.meetingCount, 0);
  const agendaTotal =
    consolidatedAgendas.length > 0
      ? consolidatedAgendas.length
      : orderedDigests.reduce((acc, d) => acc + d.totalAgendas, 0);

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 16;
  const contentWidth = pageWidth - margin * 2;
  let y = 18;

  const ensureSpace = (neededMm: number) => {
    if (y + neededMm > pageHeight - 18) {
      doc.addPage();
      y = 18;
    }
  };

  // Header band
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, pageWidth, 36, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text('JADWALIN — LAPORAN GABUNGAN CATATAN HARIAN', margin, 14);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(203, 213, 225);
  doc.text(
    `Periode: ${startDate} s.d. ${endDate} (${orderedDigests.length} Hari)  |  Akun: ${userEmail}`,
    margin,
    22
  );
  doc.text(`Diekspor: ${formatReadableDateTime(new Date().toISOString())}`, margin, 29);

  y = 46;

  // Aggregate KPI Row (5 compact stats: Hari, Total Agenda, Interview, Tes Online, Meeting)
  const boxW = (contentWidth - 12) / 5;
  const stats = [
    { label: 'Jumlah Hari', value: String(orderedDigests.length) },
    { label: 'Total Agenda', value: String(agendaTotal) },
    { label: 'Interview', value: String(interviewTotal) },
    { label: 'Tes Online', value: String(testTotal) },
    { label: 'Meeting', value: String(meetingTotal) },
  ];

  stats.forEach((stat, idx) => {
    const x = margin + idx * (boxW + 3);
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(x, y, boxW, 18, 2, 2, 'FD');

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(stat.label, x + 3.5, y + 6.5);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12.5);
    doc.setTextColor(15, 23, 42);
    doc.text(stat.value, x + 3.5, y + 14);
  });

  y += 26;

  // Per-Day Executive Summaries
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11.5);
  doc.setTextColor(15, 23, 42);
  doc.text('Ringkasan Catatan Harian Per Tanggal', margin, y);
  y += 6;

  orderedDigests.forEach((digest) => {
    const lines = doc.splitTextToSize(digest.summaryText, contentWidth - 10);
    const blockHeight = 14 + lines.length * 4.5 + 4;
    ensureSpace(blockHeight + 4);

    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(margin, y, contentWidth, blockHeight, 2, 2, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(37, 99, 235);
    doc.text(`Tanggal ${digest.digestDate}`, margin + 4.5, y + 6.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `Total: ${digest.totalAgendas}  |  Interview: ${digest.interviewCount}  |  Tes: ${digest.testCount}  |  Meeting: ${digest.meetingCount}`,
      margin + 48,
      y + 6.5
    );

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(51, 65, 85);
    doc.text(lines, margin + 4.5, y + 13);

    y += blockHeight + 4;
  });

  y += 4;
  renderAgendaListSection(
    doc,
    consolidatedAgendas,
    y,
    margin,
    contentWidth,
    pageHeight,
    `Daftar Lengkap Agenda Terkonsolidasi (${consolidatedAgendas.length})`
  );

  addPdfPageNumbers(doc, margin, pageHeight, 'Jadwalin — Laporan Gabungan Catatan Agenda');
  doc.save(`Laporan_Gabungan_Jadwalin_${startDate}_sd_${endDate}.pdf`);
}
