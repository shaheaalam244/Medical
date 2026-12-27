import fs from 'node:fs/promises';
import path from 'node:path';
import QRCode from 'qrcode';
import sharp from 'sharp';
import PDFDocument from 'pdfkit';
import { IStoreSettings } from '../models/StoreSettings.js';
import { resolvePublicImageUrl, resolveSafeUploadPath } from './uploads.js';

export type PosterSize = 'a4' | 'a5';
export type PosterLang = 'bilingual' | 'en' | 'hi';

export interface QrPosterOptions {
  url: string;
  settings: IStoreSettings;
  size?: PosterSize;
  lang?: PosterLang;
}

const FONT_DIR = path.resolve(process.cwd(), 'assets', 'fonts');
const LATIN_FONT_PATH = path.join(FONT_DIR, 'NotoSans-Regular.ttf');
const HINDI_FONT_PATH = path.join(FONT_DIR, 'NotoSansDevanagari-Regular.ttf');

function escapeXml(str: string): string {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function wrapTextLines(text: string, maxChars: number, maxLines = 3): string[] {
  const words = String(text || '').trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = '';
  for (const w of words) {
    const candidate = current ? `${current} ${w}` : w;
    if (candidate.length <= maxChars) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = w.length > maxChars ? `${w.slice(0, maxChars - 1)}…` : w;
      if (lines.length >= maxLines) break;
    }
  }
  if (current && lines.length < maxLines) lines.push(current);
  return lines.slice(0, maxLines);
}

async function loadLogoBuffer(logoFilename?: string | null): Promise<Buffer | null> {
  if (!logoFilename || !logoFilename.trim()) return null;
  try {
    let rawBuf: Buffer | null = null;
    if (/^https?:\/\//i.test(logoFilename)) {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 4000);
      try {
        const res = await fetch(logoFilename, { signal: ctrl.signal });
        if (res.ok) rawBuf = Buffer.from(await res.arrayBuffer());
      } finally {
        clearTimeout(timer);
      }
    } else {
      const safePath = resolveSafeUploadPath('public', logoFilename);
      if (safePath) {
        rawBuf = await fs.readFile(safePath);
      } else {
        const url = resolvePublicImageUrl(logoFilename);
        if (/^https?:\/\//i.test(url)) {
          const ctrl = new AbortController();
          const timer = setTimeout(() => ctrl.abort(), 4000);
          try {
            const res = await fetch(url, { signal: ctrl.signal });
            if (res.ok) rawBuf = Buffer.from(await res.arrayBuffer());
          } finally {
            clearTimeout(timer);
          }
        }
      }
    }
    if (!rawBuf) return null;
    // Normalize to crisp PNG for both PDFKit and SVG embedding
    return await sharp(rawBuf).resize(240, 240, { fit: 'contain', background: { r: 255, g: 255, b: 255, alpha: 0 } }).png().toBuffer();
  } catch {
    return null;
  }
}

export async function generateStandaloneQrPng(url: string): Promise<Buffer> {
  const qrBuf = await QRCode.toBuffer(url, {
    type: 'png',
    width: 2000,
    margin: 4,
    errorCorrectionLevel: 'H',
    color: { dark: '#000000', light: '#FFFFFF' },
  });
  return sharp(qrBuf).withMetadata({ density: 300 }).png().toBuffer();
}

export async function generateQrPosterPng(opts: QrPosterOptions): Promise<Buffer> {
  const size: PosterSize = opts.size === 'a5' ? 'a5' : 'a4';
  const lang: PosterLang = opts.lang === 'en' || opts.lang === 'hi' ? opts.lang : 'bilingual';

  // 300 DPI dimensions: A4 = 2480 x 3508, A5 = 1748 x 2480
  const W = 2480;
  const H = 3508;
  const s = opts.settings;
  const storeName = (s.storeName || 'Medical Store').trim();
  const storeNameHi = (s.storeNameHi || '').trim();
  const address = (lang === 'hi' && s.licensedAddressHi ? s.licensedAddressHi : s.licensedAddress || '').trim();
  const hours = (lang === 'hi' && s.openingHoursHi ? s.openingHoursHi : s.openingHours || '').trim();
  const displayWebsite = opts.url.replace(/^https?:\/\//i, '').replace(/\/#stock$/, '');

  const showEn = lang === 'en' || lang === 'bilingual';
  const showHi = lang === 'hi' || lang === 'bilingual';

  const qrSizePx = 1280; // ~108mm at 300 DPI
  const qrPng = await QRCode.toBuffer(opts.url, {
    type: 'png',
    width: qrSizePx,
    margin: 4,
    errorCorrectionLevel: 'H',
    color: { dark: '#000000', light: '#FFFFFF' },
  });
  const qrDataUri = `data:image/png;base64,${qrPng.toString('base64')}`;

  const logoBuf = await loadLogoBuffer(s.logoFilename);
  const logoDataUri = logoBuf ? `data:image/png;base64,${logoBuf.toString('base64')}` : '';

  const addressLines = wrapTextLines(address, 58, 2);
  const nameFontSize = storeName.length > 28 ? 64 : storeName.length > 20 ? 74 : 84;

  const contactItems: Array<{ label: string; value: string; icon: string }> = [];
  if (s.phone?.trim()) contactItems.push({ label: 'Call', value: s.phone.trim(), icon: 'phone' });
  if (s.whatsappNumber?.trim()) contactItems.push({ label: 'WhatsApp', value: s.whatsappNumber.trim(), icon: 'wa' });
  if (hours) contactItems.push({ label: 'Hours', value: hours, icon: 'clock' });
  if (displayWebsite) contactItems.push({ label: 'Website', value: displayWebsite, icon: 'web' });

  const contactCols = contactItems.slice(0, 4);
  const colW = contactCols.length > 0 ? Math.floor(2080 / contactCols.length) : 2080;

  const contactSvg = contactCols
    .map((c, idx) => {
      const cx = 200 + idx * colW + colW / 2;
      const valLines = wrapTextLines(c.value, contactCols.length >= 3 ? 22 : 34, 2);
      return `
        <g>
          <text x="${cx}" y="2945" text-anchor="middle" font-family="Noto Sans, sans-serif" font-size="28" font-weight="700" fill="#007D69">${escapeXml(c.label.toUpperCase())}</text>
          ${valLines
            .map(
              (vl, li) =>
                `<text x="${cx}" y="${2990 + li * 38}" text-anchor="middle" font-family="Noto Sans, Noto Sans Devanagari, sans-serif" font-size="32" font-weight="600" fill="#0B3B36">${escapeXml(vl)}</text>`
            )
            .join('')}
        </g>
      `;
    })
    .join('');

  const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <rect width="${W}" height="${H}" fill="#FFFFFF"/>

  <!-- Double Outer Frame -->
  <rect x="64" y="64" width="${W - 128}" height="${H - 128}" rx="42" fill="none" stroke="#0B3B36" stroke-width="10"/>
  <rect x="92" y="92" width="${W - 184}" height="${H - 184}" rx="30" fill="none" stroke="#007D69" stroke-width="4"/>

  <!-- Subtle Corner Medical Crosses -->
  <g fill="#E5F6F1">
    <rect x="136" y="136" width="20" height="56" rx="6"/>
    <rect x="118" y="154" width="56" height="20" rx="6"/>
    <rect x="${W - 156}" y="136" width="20" height="56" rx="6"/>
    <rect x="${W - 174}" y="154" width="56" height="20" rx="6"/>
  </g>

  <!-- Header Band -->
  <rect x="128" y="128" width="${W - 256}" height="430" rx="28" fill="#F3FAF7" stroke="#CBE7DD" stroke-width="3"/>
  ${
    logoDataUri
      ? `<rect x="1130" y="160" width="220" height="220" rx="32" fill="#FFFFFF" stroke="#CBE7DD" stroke-width="3"/>
         <image href="${logoDataUri}" x="1146" y="176" width="188" height="188" preserveAspectRatio="xMidYMid meet"/>`
      : `<rect x="1165" y="170" width="150" height="150" rx="32" fill="#0B3B36"/>
         <rect x="1225" y="200" width="30" height="90" rx="8" fill="#FFFFFF"/>
         <rect x="1195" y="230" width="90" height="30" rx="8" fill="#FFFFFF"/>`
  }

  <text x="${W / 2}" y="${logoDataUri ? 445 : 395}" text-anchor="middle" font-family="Noto Sans, sans-serif" font-size="${nameFontSize}" font-weight="800" fill="#0B3B36">${escapeXml(storeName)}</text>
  ${
    showHi && storeNameHi
      ? `<text x="${W / 2}" y="${logoDataUri ? 505 : 458}" text-anchor="middle" font-family="Noto Sans Devanagari, sans-serif" font-size="42" font-weight="700" fill="#007D69">${escapeXml(storeNameHi)}</text>`
      : ''
  }
  ${addressLines
    .map(
      (line, i) =>
        `<text x="${W / 2}" y="${(showHi && storeNameHi ? 550 : 500) + i * 38}" text-anchor="middle" font-family="Noto Sans, Noto Sans Devanagari, sans-serif" font-size="30" font-weight="500" fill="#3B5550">${escapeXml(line)}</text>`
    )
    .join('')}

  <!-- Main Bilingual Heading -->
  ${
    showEn
      ? `<text x="${W / 2}" y="700" text-anchor="middle" font-family="Noto Sans, sans-serif" font-size="64" font-weight="800" fill="#0B3B36">Scan to Check Medicine Prices &amp; Availability</text>`
      : ''
  }
  ${
    showHi
      ? `<text x="${W / 2}" y="${showEn ? 785 : 740}" text-anchor="middle" font-family="Noto Sans Devanagari, sans-serif" font-size="52" font-weight="700" fill="#007D69">दवाइयों की कीमत और उपलब्धता जानने के लिए स्कैन करें</text>`
      : ''
  }

  <!-- SCAN ME Pill -->
  <rect x="960" y="845" width="560" height="84" rx="42" fill="#007D69"/>
  <text x="${W / 2}" y="902" text-anchor="middle" font-family="Noto Sans, Noto Sans Devanagari, sans-serif" font-size="40" font-weight="800" fill="#FFFFFF" letter-spacing="4">${
    lang === 'hi' ? 'स्कैन करें • SCAN ME' : 'SCAN ME'
  }</text>

  <!-- Central Green Frame + Pure White QR Quiet Zone -->
  <rect x="540" y="965" width="1400" height="1400" rx="48" fill="#FFFFFF" stroke="#007D69" stroke-width="16"/>
  <image href="${qrDataUri}" x="600" y="1025" width="${qrSizePx}" height="${qrSizePx}"/>

  <!-- 3 Illustrated Steps -->
  <g>
    <rect x="148" y="2445" width="690" height="360" rx="26" fill="#F3FAF7" stroke="#CBE7DD" stroke-width="3"/>
    <circle cx="493" cy="2525" r="44" fill="#0B3B36"/>
    <text x="493" y="2539" text-anchor="middle" font-family="Noto Sans, sans-serif" font-size="36" font-weight="800" fill="#FFFFFF">01</text>
    ${showEn ? `<text x="493" y="2635" text-anchor="middle" font-family="Noto Sans, sans-serif" font-size="40" font-weight="700" fill="#0B3B36">Open Camera</text>` : ''}
    ${showHi ? `<text x="493" y="${showEn ? 2695 : 2655}" text-anchor="middle" font-family="Noto Sans Devanagari, sans-serif" font-size="34" font-weight="600" fill="#007D69">फ़ोन का कैमरा खोलें</text>` : ''}

    <rect x="895" y="2445" width="690" height="360" rx="26" fill="#F3FAF7" stroke="#CBE7DD" stroke-width="3"/>
    <circle cx="1240" cy="2525" r="44" fill="#0B3B36"/>
    <text x="1240" y="2539" text-anchor="middle" font-family="Noto Sans, sans-serif" font-size="36" font-weight="800" fill="#FFFFFF">02</text>
    ${showEn ? `<text x="1240" y="2635" text-anchor="middle" font-family="Noto Sans, sans-serif" font-size="40" font-weight="700" fill="#0B3B36">Scan QR Code</text>` : ''}
    ${showHi ? `<text x="1240" y="${showEn ? 2695 : 2655}" text-anchor="middle" font-family="Noto Sans Devanagari, sans-serif" font-size="34" font-weight="600" fill="#007D69">QR कोड स्कैन करें</text>` : ''}

    <rect x="1642" y="2445" width="690" height="360" rx="26" fill="#F3FAF7" stroke="#CBE7DD" stroke-width="3"/>
    <circle cx="1987" cy="2525" r="44" fill="#0B3B36"/>
    <text x="1987" y="2539" text-anchor="middle" font-family="Noto Sans, sans-serif" font-size="36" font-weight="800" fill="#FFFFFF">03</text>
    ${showEn ? `<text x="1987" y="2635" text-anchor="middle" font-family="Noto Sans, sans-serif" font-size="40" font-weight="700" fill="#0B3B36">Check Medicine Prices</text>` : ''}
    ${showHi ? `<text x="1987" y="${showEn ? 2695 : 2655}" text-anchor="middle" font-family="Noto Sans Devanagari, sans-serif" font-size="34" font-weight="600" fill="#007D69">दवाइयों की कीमत देखें</text>` : ''}
  </g>

  <!-- Store Contact Bar -->
  ${
    contactCols.length > 0
      ? `<rect x="148" y="2860" width="2184" height="210" rx="24" fill="#FFFFFF" stroke="#CBE7DD" stroke-width="3"/>
         ${contactSvg}`
      : ''
  }

  <!-- Dark Teal Footer -->
  <rect x="128" y="3120" width="${W - 256}" height="232" rx="28" fill="#0B3B36"/>
  ${
    showEn
      ? `<text x="${W / 2}" y="${showHi ? 3215 : 3250}" text-anchor="middle" font-family="Noto Sans, sans-serif" font-size="46" font-weight="700" fill="#FFFFFF">Thank you for choosing our pharmacy</text>`
      : ''
  }
  ${
    showHi
      ? `<text x="${W / 2}" y="${showEn ? 3285 : 3250}" text-anchor="middle" font-family="Noto Sans Devanagari, sans-serif" font-size="42" font-weight="600" fill="#A9E5D1">आपके विश्वास के लिए धन्यवाद</text>`
      : ''
  }
</svg>`;

  const targetW = size === 'a5' ? 1748 : 2480;
  const targetH = size === 'a5' ? 2480 : 3508;

  return sharp(Buffer.from(svg, 'utf8'), { density: 300 })
    .resize(targetW, targetH)
    .withMetadata({ density: 300 })
    .png()
    .toBuffer();
}

export async function generateQrPosterPdf(opts: QrPosterOptions): Promise<Buffer> {
  const size: PosterSize = opts.size === 'a5' ? 'a5' : 'a4';
  const lang: PosterLang = opts.lang === 'en' || opts.lang === 'hi' ? opts.lang : 'bilingual';
  const s = opts.settings;

  const storeName = (s.storeName || 'Medical Store').trim();
  const storeNameHi = (s.storeNameHi || '').trim();
  const address = (lang === 'hi' && s.licensedAddressHi ? s.licensedAddressHi : s.licensedAddress || '').trim();
  const hours = (lang === 'hi' && s.openingHoursHi ? s.openingHoursHi : s.openingHours || '').trim();
  const displayWebsite = opts.url.replace(/^https?:\/\//i, '').replace(/\/#stock$/, '');
  const showEn = lang === 'en' || lang === 'bilingual';
  const showHi = lang === 'hi' || lang === 'bilingual';

  // High-res QR (1400px) with 4-module quiet zone for crisp print
  const qrPng = await QRCode.toBuffer(opts.url, {
    type: 'png',
    width: 1400,
    margin: 4,
    errorCorrectionLevel: 'H',
    color: { dark: '#000000', light: '#FFFFFF' },
  });
  const logoBuf = await loadLogoBuffer(s.logoFilename);

  const doc = new PDFDocument({
    size: size === 'a5' ? 'A5' : 'A4',
    layout: 'portrait',
    margin: 0,
    info: {
      Title: `${storeName} - QR Counter Poster`,
      Author: storeName,
    },
  });

  let hasLatin = false;
  let hasHindi = false;
  try {
    doc.registerFont('Latin', LATIN_FONT_PATH);
    hasLatin = true;
  } catch {
    // ignore missing Latin font
  }
  try {
    doc.registerFont('Hindi', HINDI_FONT_PATH);
    hasHindi = true;
  } catch {
    // ignore missing Hindi font
  }

  const chunks: Buffer[] = [];
  const pdfDone = new Promise<Buffer>((resolve, reject) => {
    doc.on('data', (c: Buffer) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
  });

  const pw = doc.page.width; // 595.28 for A4, 419.53 for A5
  const ph = doc.page.height; // 841.89 for A4, 595.28 for A5
  const sc = pw / 595.28; // scale factor relative to A4

  // White background + Double Border
  doc.rect(0, 0, pw, ph).fill('#FFFFFF');
  doc.roundedRect(16 * sc, 16 * sc, pw - 32 * sc, ph - 32 * sc, 10 * sc).lineWidth(2.5 * sc).stroke('#0B3B36');
  doc.roundedRect(23 * sc, 23 * sc, pw - 46 * sc, ph - 46 * sc, 7 * sc).lineWidth(1 * sc).stroke('#007D69');

  // Header box
  doc.roundedRect(32 * sc, 32 * sc, pw - 64 * sc, 112 * sc, 8 * sc).fillAndStroke('#F3FAF7', '#CBE7DD');

  let textY = 44 * sc;
  if (logoBuf) {
    const logoSize = 48 * sc;
    doc.roundedRect((pw - logoSize - 6 * sc) / 2, 39 * sc, logoSize + 6 * sc, logoSize + 6 * sc, 6 * sc).fillAndStroke('#FFFFFF', '#CBE7DD');
    doc.image(logoBuf, (pw - logoSize) / 2, 42 * sc, { fit: [logoSize, logoSize], align: 'center', valign: 'center' });
    textY = 96 * sc;
  } else {
    textY = 48 * sc;
  }

  if (hasLatin) doc.font('Latin');
  const titleSize = (storeName.length > 26 ? 16 : 19) * sc;
  doc.fillColor('#0B3B36').fontSize(titleSize).text(storeName, 44 * sc, textY, {
    width: pw - 88 * sc,
    align: 'center',
    lineBreak: false,
  });

  if (showHi && storeNameHi && hasHindi) {
    doc.font('Hindi').fontSize(11 * sc).fillColor('#007D69').text(storeNameHi, 44 * sc, textY + 21 * sc, {
      width: pw - 88 * sc,
      align: 'center',
    });
  }

  if (address) {
    if (hasLatin) doc.font(lang === 'hi' && hasHindi ? 'Hindi' : 'Latin');
    doc.fontSize(8.5 * sc).fillColor('#3B5550').text(address, 48 * sc, (logoBuf ? 129 : 112) * sc, {
      width: pw - 96 * sc,
      align: 'center',
    });
  }

  // Main Heading
  let curY = 160 * sc;
  if (showEn) {
    if (hasLatin) doc.font('Latin');
    doc.fontSize(16.5 * sc).fillColor('#0B3B36').text('Scan to Check Medicine Prices & Availability', 36 * sc, curY, {
      width: pw - 72 * sc,
      align: 'center',
    });
    curY += 23 * sc;
  }
  if (showHi && hasHindi) {
    doc.font('Hindi').fontSize(13.5 * sc).fillColor('#007D69').text('दवाइयों की कीमत और उपलब्धता जानने के लिए स्कैन करें', 36 * sc, curY, {
      width: pw - 72 * sc,
      align: 'center',
    });
    curY += 24 * sc;
  }

  // SCAN ME Pill
  const pillW = 140 * sc;
  const pillH = 22 * sc;
  const pillY = Math.max(curY + 4 * sc, 210 * sc);
  doc.roundedRect((pw - pillW) / 2, pillY, pillW, pillH, 11 * sc).fill('#007D69');
  if (hasLatin) doc.font(lang === 'hi' && hasHindi ? 'Hindi' : 'Latin');
  doc.fontSize(10 * sc).fillColor('#FFFFFF').text(lang === 'hi' ? 'स्कैन करें • SCAN ME' : 'SCAN ME', (pw - pillW) / 2, pillY + 5 * sc, {
    width: pillW,
    align: 'center',
  });

  // Central QR Code (~108mm = 306pt on A4)
  const qrSize = 306 * sc;
  const framePad = 14 * sc;
  const frameY = pillY + pillH + 10 * sc;
  doc.roundedRect((pw - qrSize - framePad * 2) / 2, frameY, qrSize + framePad * 2, qrSize + framePad * 2, 12 * sc)
    .lineWidth(3.5 * sc)
    .fillAndStroke('#FFFFFF', '#007D69');
  doc.image(qrPng, (pw - qrSize) / 2, frameY + framePad, { width: qrSize, height: qrSize });

  // 3 Steps
  const stepsY = frameY + qrSize + framePad * 2 + 16 * sc;
  const boxGap = 10 * sc;
  const boxW = (pw - 64 * sc - boxGap * 2) / 3;
  const boxH = 74 * sc;
  const steps = [
    { num: '01', en: 'Open Camera', hi: 'फ़ोन का कैमरा खोलें' },
    { num: '02', en: 'Scan QR Code', hi: 'QR कोड स्कैन करें' },
    { num: '03', en: 'Check Prices', hi: 'दवाइयों की कीमत देखें' },
  ];

  steps.forEach((st, idx) => {
    const bx = 32 * sc + idx * (boxW + boxGap);
    doc.roundedRect(bx, stepsY, boxW, boxH, 7 * sc).fillAndStroke('#F3FAF7', '#CBE7DD');
    doc.circle(bx + boxW / 2, stepsY + 16 * sc, 10 * sc).fill('#0B3B36');
    if (hasLatin) doc.font('Latin');
    doc.fontSize(8.5 * sc).fillColor('#FFFFFF').text(st.num, bx, stepsY + 11.5 * sc, { width: boxW, align: 'center' });
    if (showEn) {
      doc.fontSize(9.5 * sc).fillColor('#0B3B36').text(st.en, bx + 4 * sc, stepsY + 32 * sc, { width: boxW - 8 * sc, align: 'center' });
    }
    if (showHi && hasHindi) {
      doc.font('Hindi').fontSize(8.5 * sc).fillColor('#007D69').text(st.hi, bx + 4 * sc, stepsY + (showEn ? 48 : 36) * sc, {
        width: boxW - 8 * sc,
        align: 'center',
      });
    }
  });

  // Contact Bar
  const contactItems: Array<{ label: string; value: string }> = [];
  if (s.phone?.trim()) contactItems.push({ label: 'CALL', value: s.phone.trim() });
  if (s.whatsappNumber?.trim()) contactItems.push({ label: 'WHATSAPP', value: s.whatsappNumber.trim() });
  if (hours) contactItems.push({ label: 'HOURS', value: hours });
  if (displayWebsite) contactItems.push({ label: 'WEBSITE', value: displayWebsite });

  const contactY = stepsY + boxH + 12 * sc;
  if (contactItems.length > 0) {
    doc.roundedRect(32 * sc, contactY, pw - 64 * sc, 48 * sc, 6 * sc).fillAndStroke('#FFFFFF', '#CBE7DD');
    const cW = (pw - 64 * sc) / contactItems.length;
    contactItems.forEach((ci, idx) => {
      const cx = 32 * sc + idx * cW;
      if (hasLatin) doc.font('Latin');
      doc.fontSize(7 * sc).fillColor('#007D69').text(ci.label, cx + 4 * sc, contactY + 8 * sc, { width: cW - 8 * sc, align: 'center' });
      if (lang === 'hi' && hasHindi) doc.font('Hindi');
      doc.fontSize(8 * sc).fillColor('#0B3B36').text(ci.value, cx + 4 * sc, contactY + 20 * sc, { width: cW - 8 * sc, align: 'center' });
    });
  }

  // Dark Teal Footer
  const footerH = 54 * sc;
  const footerY = ph - 32 * sc - footerH;
  doc.roundedRect(32 * sc, footerY, pw - 64 * sc, footerH, 8 * sc).fill('#0B3B36');
  if (showEn) {
    if (hasLatin) doc.font('Latin');
    doc.fontSize(11 * sc).fillColor('#FFFFFF').text('Thank you for choosing our pharmacy', 36 * sc, footerY + (showHi ? 11 : 20) * sc, {
      width: pw - 72 * sc,
      align: 'center',
    });
  }
  if (showHi && hasHindi) {
    doc.font('Hindi').fontSize(10 * sc).fillColor('#A9E5D1').text('आपके विश्वास के लिए धन्यवाद', 36 * sc, footerY + (showEn ? 29 : 20) * sc, {
      width: pw - 72 * sc,
      align: 'center',
    });
  }

  doc.end();
  return pdfDone;
}
