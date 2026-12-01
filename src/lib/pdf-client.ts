'use client';

import { domToPng } from 'modern-screenshot';
import { jsPDF } from 'jspdf';
import type { PaperSize, PrintLayoutMode } from '@/components/ui-utils';

export interface ExportSheetsToPdfOptions {
  sheetElements: HTMLElement[];
  paperSize: PaperSize;
  layoutMode: PrintLayoutMode;
  filename?: string;
}

const PDF_PAPER_DIMENSIONS: Record<
  PaperSize,
  { pageW: number; pageH: number; margin: number }
> = {
  a3: { pageW: 420, pageH: 297, margin: 6 },
  a4: { pageW: 297, pageH: 210, margin: 6 },
};

function loadImageDimensions(
  dataUrl: string
): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      resolve({
        width: img.naturalWidth || img.width,
        height: img.naturalHeight || img.height,
      });
    };
    img.onerror = () => {
      reject(new Error('ไม่สามารถอ่านภาพหน้ากระดาษที่จับได้'));
    };
    img.src = dataUrl;
  });
}

export async function exportSheetsToPdf({
  sheetElements,
  paperSize,
  layoutMode,
  filename,
}: ExportSheetsToPdfOptions): Promise<Blob> {
  if (!sheetElements || sheetElements.length === 0) {
    throw new Error('ไม่พบหน้ากระดาษสำหรับส่งออก PDF');
  }

  if (typeof document !== 'undefined' && document.fonts?.ready) {
    await document.fonts.ready;
  }

  const { pageW, pageH, margin } = PDF_PAPER_DIMENSIONS[paperSize];
  const printableW = pageW - margin * 2;
  const printableH = pageH - margin * 2;

  const pdf = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: [pageW, pageH],
    compress: true,
  });

  for (let i = 0; i < sheetElements.length; i++) {
    const el = sheetElements[i];
    const width = el.offsetWidth || el.clientWidth;
    const height = el.offsetHeight || el.clientHeight;

    const pngDataUrl = await domToPng(el, {
      scale: 2.2,
      backgroundColor: '#ffffff',
      width: width > 0 ? width : undefined,
      height: height > 0 ? height : undefined,
      filter: (node) => {
        if (node instanceof HTMLElement) {
          if (
            node.classList.contains('no-print') ||
            node.classList.contains('print:hidden')
          ) {
            return false;
          }
        }
        return true;
      },
    });

    const { width: imgW, height: imgH } = await loadImageDimensions(pngDataUrl);
    if (imgW <= 0 || imgH <= 0) {
      throw new Error(`ภาพของแผ่นที่ ${i + 1} มีขนาดไม่ถูกต้อง`);
    }

    const fitScale = Math.min(printableW / imgW, printableH / imgH);
    const drawW = imgW * fitScale;
    const drawH = imgH * fitScale;
    const x = margin + (printableW - drawW) / 2;
    const y = margin;

    if (i > 0) {
      pdf.addPage([pageW, pageH], 'landscape');
    }

    pdf.addImage(pngDataUrl, 'PNG', x, y, drawW, drawH, undefined, 'FAST');
  }

  const outName =
    filename ??
    `Timeline-Dashboard-${paperSize.toUpperCase()}-${
      layoutMode === 'fit1' ? '1page' : `${sheetElements.length}pages`
    }.pdf`;

  const blob = pdf.output('blob');
  pdf.save(outName);
  return blob;
}
