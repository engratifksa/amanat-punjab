import { jsPDF } from 'jspdf';
import type { Donation, DonationTarget } from '@/types/amanat';
import { getPublicAppUrl } from '@/lib/utils';

/**
 * Draw a crisp vector Amanat Emblem (emerald/gold medallion + 8-point Islamic star + inner crest)
 * Works 100% offline with razor-sharp vector precision at any zoom level.
 */
function drawAmanatCrest(
  doc: jsPDF,
  cx: number,
  cy: number,
  radius: number,
  variant: 'header' | 'watermark' | 'seal'
) {
  if (variant === 'watermark') {
    doc.setDrawColor(229, 240, 235);
    doc.setLineWidth(0.5);
    doc.circle(cx, cy, radius, 'S');
    doc.circle(cx, cy, radius * 0.86, 'S');
    // 8-point Rub el Hizb star (two overlapping squares rotated 45 deg)
    const s = radius * 0.52;
    doc.rect(cx - s, cy - s, s * 2, s * 2, 'S');
    const d = s * Math.SQRT2;
    doc.lines(
      [
        [d, d],
        [-d, d],
        [-d, -d],
        [d, -d],
      ],
      cx,
      cy - d,
      [1, 1],
      'S',
      true
    );
    doc.circle(cx, cy, radius * 0.24, 'S');
    return;
  }

  if (variant === 'seal') {
    doc.setDrawColor(6, 78, 59);
    doc.setFillColor(255, 255, 255);
    doc.setLineWidth(0.6);
    doc.circle(cx, cy, radius, 'FD');
    doc.setDrawColor(217, 119, 6);
    doc.setLineWidth(0.35);
    doc.circle(cx, cy, radius * 0.84, 'S');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(5.8);
    doc.setTextColor(6, 78, 59);
    doc.text('AMANAT', cx, cy - 2.2, { align: 'center' });
    doc.setFontSize(4.8);
    doc.setTextColor(180, 83, 9);
    doc.text('0% FEE ESCROW', cx, cy + 1.2, { align: 'center' });
    doc.setFontSize(4.4);
    doc.setTextColor(6, 78, 59);
    doc.text('PUNJAB · PK', cx, cy + 4.2, { align: 'center' });
    return;
  }

  // Header Crest (Gold-rimmed Emerald Medallion with 8-point star + gold dot)
  doc.setFillColor(4, 57, 43);
  doc.setDrawColor(245, 158, 11);
  doc.setLineWidth(0.75);
  doc.circle(cx, cy, radius, 'FD');

  doc.setDrawColor(251, 191, 36);
  doc.setLineWidth(0.35);
  doc.circle(cx, cy, radius * 0.82, 'S');

  // 8-point Rub el Hizb star
  const s = radius * 0.44;
  doc.setDrawColor(251, 191, 36);
  doc.setLineWidth(0.45);
  doc.rect(cx - s, cy - s, s * 2, s * 2, 'S');
  const d = s * Math.SQRT2;
  doc.lines(
    [
      [d, d],
      [-d, d],
      [-d, -d],
      [d, -d],
    ],
    cx,
    cy - d,
    [1, 1],
    'S',
    true
  );

  // Inner luminous gold core
  doc.setFillColor(245, 158, 11);
  doc.circle(cx, cy, radius * 0.16, 'F');
}

export function downloadAmanatCertificatePDF(
  donation: Donation,
  target: DonationTarget,
  qrCanvasElement?: HTMLCanvasElement | null
) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageW = 210;
  const pageH = 297;

  // Soft alabaster archival parchment background
  doc.setFillColor(252, 253, 252);
  doc.rect(0, 0, pageW, pageH, 'F');

  // Ceremonial double border frame (outer emerald + inner gold filigree)
  doc.setDrawColor(6, 78, 59);
  doc.setLineWidth(0.75);
  doc.rect(7, 7, pageW - 14, pageH - 14, 'S');

  doc.setDrawColor(217, 119, 6);
  doc.setLineWidth(0.35);
  doc.rect(9.5, 9.5, pageW - 19, pageH - 19, 'S');

  // Subtle corner gold accents inside bottom corners
  doc.setFillColor(217, 119, 6);
  doc.circle(9.5, pageH - 9.5, 1.1, 'F');
  doc.circle(pageW - 9.5, pageH - 9.5, 1.1, 'F');

  // Deep emerald executive header banner (inset cleanly inside frame)
  doc.setFillColor(6, 78, 59);
  doc.rect(9.5, 9.5, pageW - 19, 44, 'F');

  // Subtle geometric decorative rings in top-right of header
  doc.setDrawColor(16, 102, 79);
  doc.setLineWidth(0.4);
  doc.circle(pageW - 22, 24, 16, 'S');
  doc.circle(pageW - 22, 24, 11, 'S');

  // Double gold accent bar beneath header
  doc.setFillColor(245, 158, 11);
  doc.rect(9.5, 53.5, pageW - 19, 2.2, 'F');
  doc.setFillColor(254, 243, 199);
  doc.rect(9.5, 55.7, pageW - 19, 0.8, 'F');

  // Official Amanat Vector Logo Crest on left of header
  drawAmanatCrest(doc, 27, 31.5, 11, 'header');

  // Header Brand & Certificate Title
  doc.setTextColor(251, 191, 36);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text('AMANAT DIRECT WELFARE  ·  PUNJAB, PAKISTAN', 43, 21.5);

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(19.5);
  doc.text('SACRED TRUST CERTIFICATE', 43, 31.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.2);
  doc.setTextColor(209, 250, 229);
  doc.text('Official Direct Vendor Escrow Receipt  ·  0% Platform Fee', 43, 39);

  doc.setFont('courier', 'bold');
  doc.setFontSize(8.8);
  doc.setTextColor(253, 230, 138);
  doc.text(`CERTIFICATE HASH: ${donation.receipt_qr_hash}`, 43, 46.5);

  // Subtle Background Security Watermark (Center Crest + Faint Diagonal Text)
  drawAmanatCrest(doc, 105, 128, 38, 'watermark');
  doc.setTextColor(232, 241, 237);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(26);
  doc.text('AMANAT  ·  SACRED TRUST', 105, 132, { align: 'center', angle: 28 });

  // Main Contribution Summary Card (translucent-style clean outline over watermark)
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.4);
  doc.roundedRect(16, 63, 178, 125, 3.5, 3.5, 'S');

  // Card Top Header Strip with Hero Amount & Status Pill
  doc.setFillColor(240, 250, 245);
  doc.roundedRect(16.2, 63.2, 177.6, 22, 3.2, 3.2, 'F');
  doc.setDrawColor(209, 234, 222);
  doc.line(16.2, 85.2, 193.8, 85.2);

  doc.setTextColor(6, 78, 59);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11.5);
  doc.text('VERIFIED ESCROW CONTRIBUTION SUMMARY', 22, 72.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  doc.setTextColor(71, 85, 105);
  doc.text(`Issued: ${new Date(donation.created_at).toLocaleString('en-GB')} (UTC)`, 22, 79.5);

  // Highlighted Contribution Amount on top-right of summary strip
  const amountText = `PKR ${donation.amount_pkr.toLocaleString('en-PK')}`;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.setTextColor(6, 78, 59);
  doc.text(amountText, 188, 73.5, { align: 'right' });

  const statusLabel = donation.status.replace(/_/g, ' ').toUpperCase();
  const isConfirmed =
    donation.status === 'confirmed' || donation.status === 'paid_to_vendor';
  doc.setFontSize(7.4);
  doc.setTextColor(isConfirmed ? 6 : 180, isConfirmed ? 95 : 83, isConfirmed ? 70 : 9);
  doc.text(statusLabel, 188, 80, { align: 'right' });

  // Clean Structured Details Table
  const rows: [string, string][] = [
    ['Target Initiative ID', target.code],
    ['Initiative Title', target.title_en.slice(0, 56)],
    ['District / Region', `${target.district}, Punjab, Pakistan`],
    [
      'Funding Classification',
      target.funding_type === 'zakat_eligible' ? 'Zakat Eligible (Mustahiq Verified)' : 'Sadaqah / General Welfare',
    ],
    ['Named Escrow Vendor', target.vendor_name.slice(0, 54)],
    ['Contribution Amount', amountText],
    ['Payment Channel', donation.payment_channel.replace(/_/g, ' ').toUpperCase()],
    ['Transaction Reference', donation.transaction_ref],
    ['Current Escrow Status', statusLabel],
    ...(donation.donor_email ? ([['Donor Account', donation.donor_email]] as [string, string][]) : []),
  ];

  let y = 94.5;
  rows.forEach(([label, val], idx) => {
    if (idx % 2 === 1) {
      doc.setFillColor(246, 250, 248);
      doc.rect(18, y - 5.2, 174, 8.2, 'F');
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(71, 85, 105);
    doc.text(`${label}:`, 22, y);

    doc.setFont(label === 'Transaction Reference' || label === 'Target Initiative ID' ? 'courier' : 'helvetica', label === 'Contribution Amount' ? 'bold' : 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(label === 'Contribution Amount' ? 6 : 15, label === 'Contribution Amount' ? 78 : 23, label === 'Contribution Amount' ? 59 : 42);
    doc.text(val, 76, y);
    y += 9;
  });

  // Lower Row: Escrow Guarantee Box (left) + Official QR Verification Card (right)
  doc.setFillColor(236, 253, 245);
  doc.setDrawColor(16, 185, 129);
  doc.setLineWidth(0.45);
  doc.roundedRect(16, 195, 122, 58, 3.5, 3.5, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(6, 78, 59);
  doc.text('DIRECT VENDOR ESCROW GUARANTEE', 22, 205);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.4);
  doc.setTextColor(30, 41, 59);
  const pledgeLines = doc.splitTextToSize(
    'This contribution is ring-fenced exclusively for direct settlement against the verified pro-forma invoice of the named vendor above. Zero raw cash is disbursed to intermediaries and 0% administrative or platform fee is deducted.',
    84
  );
  doc.text(pledgeLines, 22, 213);

  // Official Verification Seal Stamp inside Guarantee Box
  drawAmanatCrest(doc, 121, 224, 12, 'seal');

  // Official Board Signature Line
  doc.setDrawColor(16, 185, 129);
  doc.setLineWidth(0.3);
  doc.line(22, 243, 86, 243);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(6, 78, 59);
  doc.text('Amanat Verification & Escrow Board · Punjab, Pakistan', 22, 247.5);

  // QR Verification Box (right)
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.45);
  doc.roundedRect(143, 195, 51, 58, 3.5, 3.5, 'FD');

  if (qrCanvasElement) {
    try {
      const qrImg = qrCanvasElement.toDataURL('image/png');
      doc.addImage(qrImg, 'PNG', 148.5, 199.5, 40, 40);
    } catch {
      // Fallback if canvas unavailable
    }
  }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.8);
  doc.setTextColor(6, 78, 59);
  doc.text('SCAN TO VERIFY LIVE', 168.5, 245, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.8);
  doc.setTextColor(100, 116, 139);
  doc.text('Tamper-Evident Ledger', 168.5, 249.5, { align: 'center' });

  // Graceful Official Footer Bar with Website & Support Contact
  const verifyUrl = `${getPublicAppUrl()}/?verify=${encodeURIComponent(donation.receipt_qr_hash)}`;

  doc.setDrawColor(217, 119, 6);
  doc.setLineWidth(0.3);
  doc.line(16, 260, 194, 260);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  doc.setTextColor(6, 78, 59);
  doc.text(`Verify live online: ${verifyUrl}`, 105, 266.5, { align: 'center' });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  doc.setTextColor(15, 23, 42);
  doc.text(
    'Website: www.amanatpunjab.org   ·   Official Support: support@amanatpunjab.org',
    105,
    273,
    { align: 'center' }
  );

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.6);
  doc.setTextColor(100, 116, 139);
  doc.text(
    'Amanat (Sacred Trust & Direct Welfare) · Zero-Cost Transparent Zakat & Sadaqah Escrow · Punjab, Pakistan',
    105,
    279.5,
    { align: 'center' }
  );

  doc.save(`Amanat-Certificate-${target.code}-${donation.receipt_qr_hash}.pdf`);
}
