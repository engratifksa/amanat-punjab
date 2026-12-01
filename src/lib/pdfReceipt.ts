import { jsPDF } from 'jspdf';
import type { Donation, DonationTarget } from '@/types/amanat';
import { getPublicAppUrl } from '@/lib/utils';

const assetCache: Record<string, string | null> = {};

async function loadPublicAssetAsDataUrl(path: string): Promise<string | null> {
  if (path in assetCache) return assetCache[path];
  try {
    const res = await fetch(path);
    if (!res.ok) {
      assetCache[path] = null;
      return null;
    }
    const blob = await res.blob();
    const dataUrl = await new Promise<string | null>((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () =>
        resolve(typeof reader.result === 'string' ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
    assetCache[path] = dataUrl;
    return dataUrl;
  } catch {
    assetCache[path] = null;
    return null;
  }
}

export async function downloadAmanatCertificatePDF(
  donation: Donation,
  target: DonationTarget,
  qrCanvasElement?: HTMLCanvasElement | null
): Promise<void> {
  const [letterheadUrl, watermarkUrl, emblemUrl] = await Promise.all([
    loadPublicAssetAsDataUrl('/cert-letterhead.jpg'),
    loadPublicAssetAsDataUrl('/cert-watermark.jpg'),
    loadPublicAssetAsDataUrl('/cert-emblem.png'),
  ]);

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageW = 210;
  const pageH = 297;
  const contentX = 15;
  const contentW = 180; // Unified 180mm grid across letterhead, ribbon, summary card, bottom row & footer

  // Soft archival alabaster background
  doc.setFillColor(252, 253, 252);
  doc.rect(0, 0, pageW, pageH, 'F');

  // Ceremonial double border frame (outer deep emerald + inner warm gold filigree)
  doc.setDrawColor(6, 78, 59);
  doc.setLineWidth(0.75);
  doc.rect(7.5, 7.5, pageW - 15, pageH - 15, 'S');

  doc.setDrawColor(217, 119, 6);
  doc.setLineWidth(0.35);
  doc.rect(10, 10, pageW - 20, pageH - 20, 'S');

  // Subtle gold corner studs
  doc.setFillColor(217, 119, 6);
  doc.circle(10, 10, 1.0, 'F');
  doc.circle(pageW - 10, 10, 1.0, 'F');
  doc.circle(10, pageH - 10, 1.0, 'F');
  doc.circle(pageW - 10, pageH - 10, 1.0, 'F');

  // 1. Official Amanat Letterhead Banner (1600x647 -> exact 2.473 aspect ratio, 180 x 72.8 mm)
  const lhY = 13.5;
  const lhH = 72.8;
  if (letterheadUrl) {
    doc.addImage(letterheadUrl, 'JPEG', contentX, lhY, contentW, lhH);
    doc.setDrawColor(217, 119, 6);
    doc.setLineWidth(0.45);
    doc.rect(contentX, lhY, contentW, lhH, 'S');
  } else {
    // Graceful offline text fallback if letterhead image unavailable
    doc.setFillColor(6, 78, 59);
    doc.rect(contentX, lhY, contentW, lhH, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(22);
    doc.text('AMANAT — SACRED TRUST & DIRECT WELFARE', 105, lhY + 34, { align: 'center' });
    doc.setFontSize(10);
    doc.setTextColor(251, 191, 36);
    doc.text('100% Direct Vendor Escrow · 0% Platform Fee · www.amanatpunjab.org', 105, lhY + 46, {
      align: 'center',
    });
  }

  // 2. Sleek Certificate Title & Hash Ribbon right beneath the letterhead
  const ribbonY = lhY + lhH + 1.5; // 87.8 mm
  const ribbonH = 10.2;
  doc.setFillColor(6, 78, 59);
  doc.rect(contentX, ribbonY, contentW, ribbonH, 'F');
  doc.setFillColor(245, 158, 11);
  doc.rect(contentX, ribbonY + ribbonH, contentW, 1.3, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(255, 255, 255);
  doc.text('SACRED TRUST CERTIFICATE', contentX + 5, ribbonY + 6.7);

  doc.setFont('courier', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(253, 230, 138);
  doc.text(`HASH: ${donation.receipt_qr_hash}`, contentX + contentW - 5, ribbonY + 6.6, {
    align: 'right',
  });

  // 3. Verified Escrow Contribution Summary Card with Official Lantern Watermark
  const cardY = ribbonY + ribbonH + 5; // 103.0 mm
  const cardH = 100;
  doc.setFillColor(252, 253, 252);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.4);
  doc.roundedRect(contentX, cardY, contentW, cardH, 3, 3, 'FD');

  // Card Top Header Strip (Hero Amount + Status)
  doc.setFillColor(238, 248, 243);
  doc.roundedRect(contentX + 0.2, cardY + 0.2, contentW - 0.4, 18.5, 2.8, 2.8, 'F');
  doc.setDrawColor(209, 234, 222);
  doc.line(contentX + 0.2, cardY + 18.7, contentX + contentW - 0.2, cardY + 18.7);

  doc.setTextColor(6, 78, 59);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.text('VERIFIED ESCROW CONTRIBUTION SUMMARY', contentX + 6, cardY + 8);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  doc.setTextColor(71, 85, 105);
  doc.text(
    `Issued: ${new Date(donation.created_at).toLocaleString('en-GB')} (UTC)`,
    contentX + 6,
    cardY + 14.2
  );

  const amountText = `PKR ${donation.amount_pkr.toLocaleString('en-PK')}`;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14.5);
  doc.setTextColor(6, 78, 59);
  doc.text(amountText, contentX + contentW - 6, cardY + 9, { align: 'right' });

  const statusLabel = donation.status.replace(/_/g, ' ').toUpperCase();
  const isConfirmed =
    donation.status === 'confirmed' || donation.status === 'paid_to_vendor';
  doc.setFontSize(7.2);
  doc.setTextColor(isConfirmed ? 6 : 180, isConfirmed ? 95 : 83, isConfirmed ? 70 : 9);
  doc.text(statusLabel, contentX + contentW - 6, cardY + 14.8, { align: 'right' });

  // Subtle Centered Amanat Lantern Avatar Watermark inside the card body (no zebra stripes slicing it!)
  if (watermarkUrl) {
    const wmSize = 72;
    const wmX = contentX + (contentW - wmSize) / 2;
    const wmY = cardY + 19 + (cardH - 19 - wmSize) / 2;
    doc.addImage(watermarkUrl, 'JPEG', wmX, wmY, wmSize, wmSize);
  }

  // Clean Structured Details Rows with ultra-subtle hairline dividers
  const rows: [string, string][] = [
    ['Target Initiative ID', target.code],
    ['Initiative Title', target.title_en.slice(0, 56)],
    ['District / Region', `${target.district}, Punjab, Pakistan`],
    [
      'Funding Classification',
      target.funding_type === 'zakat_eligible'
        ? 'Zakat Eligible (Mustahiq Verified)'
        : 'Sadaqah / General Welfare',
    ],
    ['Named Escrow Vendor', target.vendor_name.slice(0, 54)],
    ['Contribution Amount', amountText],
    ['Payment Channel', donation.payment_channel.replace(/_/g, ' ').toUpperCase()],
    ['Transaction Reference', donation.transaction_ref],
    ['Current Escrow Status', statusLabel],
    ...(donation.donor_email ? ([['Donor Account', donation.donor_email]] as [string, string][]) : []),
  ];

  let y = cardY + 25.5;
  const rowStep = rows.length >= 10 ? 7.6 : 8.2;
  rows.forEach(([label, val], idx) => {
    if (idx > 0) {
      doc.setDrawColor(232, 239, 236);
      doc.setLineWidth(0.2);
      doc.line(contentX + 6, y - 5.1, contentX + contentW - 6, y - 5.1);
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.1);
    doc.setTextColor(71, 85, 105);
    doc.text(`${label}:`, contentX + 6, y);

    const isMono = label === 'Transaction Reference' || label === 'Target Initiative ID';
    const isAmt = label === 'Contribution Amount';
    doc.setFont(isMono ? 'courier' : 'helvetica', isAmt ? 'bold' : 'normal');
    doc.setFontSize(9.1);
    doc.setTextColor(isAmt ? 6 : 15, isAmt ? 78 : 23, isAmt ? 59 : 42);
    doc.text(val, contentX + 58, y);
    y += rowStep;
  });

  // 4. Symmetrical Bottom Row: Direct Vendor Escrow Guarantee (left) + QR Card (right)
  const bottomY = cardY + cardH + 5; // 208.0 mm
  const bottomH = 51;
  const leftBoxW = 123;
  const rightBoxW = 52;
  const rightBoxX = contentX + contentW - rightBoxW; // 143 mm

  // Left: Escrow Guarantee Card + Official Circular Amanat Lantern Seal
  doc.setFillColor(236, 253, 245);
  doc.setDrawColor(16, 185, 129);
  doc.setLineWidth(0.45);
  doc.roundedRect(contentX, bottomY, leftBoxW, bottomH, 3, 3, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.2);
  doc.setTextColor(6, 78, 59);
  doc.text('DIRECT VENDOR ESCROW GUARANTEE', contentX + 6, bottomY + 9);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.1);
  doc.setTextColor(30, 41, 59);
  const pledgeLines = doc.splitTextToSize(
    'This contribution is ring-fenced exclusively for direct settlement against the verified pro-forma invoice of the named vendor above. Zero raw cash is disbursed to intermediaries and 0% platform fee is deducted.',
    84
  );
  doc.text(pledgeLines, contentX + 6, bottomY + 16);

  // Official Amanat Circular Lantern Emblem Seal on right side of Guarantee card
  if (emblemUrl) {
    doc.addImage(emblemUrl, 'PNG', contentX + leftBoxW - 29, bottomY + 11.5, 24, 24);
  }

  // Board Signature Line
  doc.setDrawColor(16, 185, 129);
  doc.setLineWidth(0.3);
  doc.line(contentX + 6, bottomY + 41.5, contentX + 86, bottomY + 41.5);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.3);
  doc.setTextColor(6, 78, 59);
  doc.text('Amanat Verification & Escrow Board · Punjab, Pakistan', contentX + 6, bottomY + 46);

  // Right: QR Verification Box
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.45);
  doc.roundedRect(rightBoxX, bottomY, rightBoxW, bottomH, 3, 3, 'FD');

  if (qrCanvasElement) {
    try {
      const qrImg = qrCanvasElement.toDataURL('image/png');
      doc.addImage(qrImg, 'PNG', rightBoxX + 8, bottomY + 4.5, 36, 36);
    } catch {
      // Fallback if canvas unavailable
    }
  }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(6, 78, 59);
  doc.text('SCAN TO VERIFY LIVE', rightBoxX + rightBoxW / 2, bottomY + 44.5, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.6);
  doc.setTextColor(100, 116, 139);
  doc.text('Tamper-Evident Ledger', rightBoxX + rightBoxW / 2, bottomY + 48.2, {
    align: 'center',
  });

  // 5. Official Footer Bar
  const verifyUrl = `${getPublicAppUrl()}/?verify=${encodeURIComponent(donation.receipt_qr_hash)}`;
  const footerLineY = bottomY + bottomH + 5; // 264 mm

  doc.setDrawColor(217, 119, 6);
  doc.setLineWidth(0.3);
  doc.line(contentX, footerLineY, contentX + contentW, footerLineY);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.9);
  doc.setTextColor(6, 78, 59);
  doc.text(`Verify live online: ${verifyUrl}`, 105, footerLineY + 5.8, { align: 'center' });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.0);
  doc.setTextColor(15, 23, 42);
  doc.text(
    'Website: www.amanatpunjab.org   ·   Official Support: support@amanatpunjab.org',
    105,
    footerLineY + 11.6,
    { align: 'center' }
  );

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.3);
  doc.setTextColor(100, 116, 139);
  doc.text(
    'Amanat (Sacred Trust & Direct Welfare) · Zero-Cost Transparent Zakat & Sadaqah Escrow · Punjab, Pakistan',
    105,
    footerLineY + 17.2,
    { align: 'center' }
  );

  doc.save(`Amanat-Certificate-${target.code}-${donation.receipt_qr_hash}.pdf`);
}
