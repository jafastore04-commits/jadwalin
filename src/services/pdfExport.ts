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

  // Header band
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

  // Summary KPI Row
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

  // Executive Summary Box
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

  // Agenda List
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11.5);
  doc.setTextColor(15, 23, 42);
  doc.text('Daftar Jadwal Teridentifikasi (Email & Telegram)', margin, y);
  y += 6;

  const sortedAgendas = [...agendas].sort(
    (a, b) => new Date(a.startIso).getTime() - new Date(b.startIso).getTime()
  );

  if (sortedAgendas.length === 0) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(100, 116, 139);
    doc.text('Belum ada jadwal meeting, interview, atau tes online yang tersimpan.', margin, y + 4);
  } else {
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

      // Index + Title
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10.5);
      doc.setTextColor(15, 23, 42);
      const titleLine = doc.splitTextToSize(`${index + 1}. ${item.title}`, contentWidth - 10);
      doc.text(titleLine[0], margin + 5, innerY);
      innerY += 5.5;

      // Metadata line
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

      // Time line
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

  // Footer on every page
  const pageCount = doc.getNumberOfPages();
  for (let p = 1; p <= pageCount; p++) {
    doc.setPage(p);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(148, 163, 184);
    doc.text(
      `Jadwalin — Pemantau Notifikasi Email & Telegram 24/7  |  Halaman ${p} dari ${pageCount}`,
      margin,
      pageHeight - 8
    );
  }

  doc.save(`Catatan_Jadwal_Jadwalin_${digest.digestDate}.pdf`);
}
