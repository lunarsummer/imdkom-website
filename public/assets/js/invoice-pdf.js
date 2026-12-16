const COMPANY = {
    name: 'IMDKOM YOGYAKARTA',
    address1: 'Jl. Kaliurang Km 7,3 No 38, Condongcatur',
    address2: 'Depok, Sleman, DI Yogyakarta',
    phone: '0856-0191-3435',
    email: 'web.imdkom@gmail.com',
    instagram: '@imdkom_yk',
    website: 'imdkomputer.com'
};

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

const INK = [13, 13, 13];
const MUTED = [100, 116, 139];
const LINE = [226, 232, 240];
const SOFT = [248, 250, 252];
const WHITE = [255, 255, 255];

function digits(value) {
    return Math.round(Number(String(value == null ? '' : value).replace(/[^0-9]/g, '')) || 0);
}

function formatRupiah(value) {
    const n = digits(value);
    return n > 0 ? 'Rp ' + n.toLocaleString('id-ID') : '-';
}

function clean(value, fallback) {
    const s = String(value == null ? '' : value).trim();
    return s || fallback || '-';
}

function formatDateTime(value) {
    const s = String(value || '').trim();
    if (!s) return '-';
    const m = s.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?/);
    if (!m) return s;
    const hasZone = /(?:Z|[+-]\d{2}:?\d{2})$/.test(s);
    if (hasZone && m[4]) {
        const date = new Date(s);
        if (!isNaN(date.getTime())) {
            const parts = new Intl.DateTimeFormat('id-ID', {
                timeZone: 'Asia/Jakarta',
                day: 'numeric',
                month: 'short',
                year: 'numeric',
                hour: '2-digit',
                minute: '2-digit',
                hour12: false
            }).formatToParts(date);
            const get = function (type) {
                const found = parts.find(function (part) { return part.type === type; });
                return found ? found.value : '';
            };
            return get('day') + ' ' + get('month') + ' ' + get('year') + ', ' + get('hour') + ':' + get('minute') + ' WIB';
        }
    }
    const day = parseInt(m[3], 10);
    const month = MONTHS[parseInt(m[2], 10) - 1] || '-';
    let out = day + ' ' + month + ' ' + m[1];
    if (m[4] && m[5]) out += ', ' + m[4] + ':' + m[5];
    return out;
}

function paymentMethodLabel(data) {
    if (data.metode) return clean(data.metode, 'DOKU Checkout');
    const type = String(data.paymentType || '').trim().toLowerCase();
    const acquirer = String(data.acquirer || '').trim().toLowerCase();
    if (type.indexOf('virtual_account_') === 0) {
        return 'VA ' + type.slice('virtual_account_'.length).replace(/_/g, ' ').toUpperCase();
    }
    if (type.indexOf('emoney_') === 0) {
        return type.slice('emoney_'.length).replace(/_/g, ' ').replace(/\b\w/g, function (c) {
            return c.toUpperCase();
        });
    }
    if (type.indexOf('online_to_offline_') === 0) {
        const label = type.slice('online_to_offline_'.length).replace(/_/g, ' ');
        return label.charAt(0).toUpperCase() + label.slice(1);
    }
    if (type.indexOf('peer_to_peer_') === 0) {
        const label = type.slice('peer_to_peer_'.length).replace(/_/g, ' ');
        return label.charAt(0).toUpperCase() + label.slice(1);
    }
    if (type.indexOf('direct_debit_') === 0) {
        return 'Direct Debit ' + type.slice('direct_debit_'.length).replace(/_/g, ' ').toUpperCase();
    }
    if (type === 'qris') return 'QRIS';
    if (type === 'credit_card') return 'Kartu Kredit';
    if (type === 'bank_transfer') return acquirer ? 'Transfer ' + acquirer.toUpperCase() : 'Transfer Bank';
    if (type === 'echannel') return 'Mandiri Bill Payment';
    if (type === 'cstore') return 'Gerai Retail';
    return clean(data.metodePembayaran, 'DOKU Checkout');
}

function normalizeInvoiceData(raw) {
    const data = raw || {};
    const token = clean(data.token, 'IMDKOM');
    const nominal = digits(data.nominalPembayaran || data.nominal || data.total || 0);
    const gross = digits(data.hargaSebelumDiskon || data.grossAmount || 0) || nominal;
    const explicitDiscount = digits(data.potonganReferral || data.discount || 0);
    const discount = explicitDiscount > 0 ? explicitDiscount : Math.max(0, gross - nominal);
    const total = nominal > 0 ? nominal : Math.max(0, gross - discount);
    const paidAt = data.settlementTime || data.transactionTime || data.paidAt || data.timestamp || '';
    const transactionId = clean(data.transactionId || data.idTransaksi, '-');
    const kelasRaw = String(data.kelas || '').trim().toLowerCase();
    const kelas = kelasRaw === 'privat' ? 'Privat' : (kelasRaw === 'reguler' ? 'Reguler' : clean(data.kelas, '-'));

    return {
        token: token,
        invoiceNo: 'INV-' + token,
        nama: clean(data.nama, 'Peserta'),
        program: clean(data.programNama || data.program, 'Program Kursus'),
        kelas: kelas,
        gross: gross,
        discount: discount,
        total: total,
        referral: clean(data.kodeReferral || data.referral, ''),
        method: paymentMethodLabel(data),
        transactionId: transactionId,
        paidAt: paidAt,
        paidLabel: formatDateTime(paidAt)
    };
}

function loadWatermarkDataUrl() {
    return new Promise(function (resolve) {
        const image = new Image();
        image.decoding = 'async';
        image.onload = function () {
            try {
                const rawWidth = image.naturalWidth || image.width || 833;
                const rawHeight = image.naturalHeight || image.height || 467;
                const scale = Math.min(1, 700 / rawWidth);
                const width = Math.max(1, Math.round(rawWidth * scale));
                const height = Math.max(1, Math.round(rawHeight * scale));

                const base = document.createElement('canvas');
                base.width = width;
                base.height = height;
                const baseCtx = base.getContext('2d');
                baseCtx.drawImage(image, 0, 0, width, height);
                baseCtx.globalCompositeOperation = 'source-in';
                baseCtx.fillStyle = '#94a3b8';
                baseCtx.fillRect(0, 0, width, height);

                const canvas = document.createElement('canvas');
                canvas.width = width;
                canvas.height = height;
                const ctx = canvas.getContext('2d');
                ctx.fillStyle = '#ffffff';
                ctx.fillRect(0, 0, width, height);
                ctx.globalAlpha = 0.06;
                ctx.drawImage(base, 0, 0);
                resolve(canvas.toDataURL('image/jpeg', 0.8));
            } catch (err) {
                resolve('');
            }
        };
        image.onerror = function () {
            resolve('');
        };
        image.src = '/assets/images/logo/imd.svg';
    });
}

function drawWatermark(doc, watermark) {
    if (!watermark) return;
    const width = 95;
    const height = width * (467 / 833);
    const x = (210 - width) / 2;
    const y = (297 - height) / 2;
    doc.addImage(watermark, 'JPEG', x, y, width, height);
}

function drawLine(doc, y, x1, x2) {
    doc.setDrawColor(LINE[0], LINE[1], LINE[2]);
    doc.setLineWidth(0.3);
    doc.line(x1, y, x2, y);
}

function drawLabel(doc, value, x, y, align) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(MUTED[0], MUTED[1], MUTED[2]);
    doc.text(String(value || '').toUpperCase(), x, y, align ? { align: align } : undefined);
}

function drawInvoice(doc, data, watermark) {
    const W = 210;
    const M = 16;
    const CW = W - M * 2;

    doc.setProperties({
        title: 'Invoice ' + data.invoiceNo,
        subject: 'Invoice pembayaran kursus IMDKOM',
        author: COMPANY.name,
        creator: 'IMDKOM Yogyakarta'
    });

    drawWatermark(doc, watermark);

    let y = M;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(27);
    doc.setTextColor(INK[0], INK[1], INK[2]);
    doc.text('INVOICE', M, y + 8);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(MUTED[0], MUTED[1], MUTED[2]);
    doc.text('Bukti pembayaran resmi', M, y + 14);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    doc.setTextColor(MUTED[0], MUTED[1], MUTED[2]);
    doc.text(COMPANY.address1, W - M, y + 1, { align: 'right' });
    doc.text(COMPANY.address2, W - M, y + 4.2, { align: 'right' });
    doc.text('WA ' + COMPANY.phone + '  |  ' + COMPANY.email, W - M, y + 7.4, { align: 'right' });
    doc.text(COMPANY.website + '  |  ' + COMPANY.instagram, W - M, y + 10.6, { align: 'right' });

    drawLine(doc, y + 18, M, W - M);

    y = 44;
    const metaX = W - M;
    drawLabel(doc, 'No. Invoice', metaX, y, 'right');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(INK[0], INK[1], INK[2]);
    doc.text(data.invoiceNo, metaX, y + 4, { align: 'right' });
    drawLabel(doc, 'Tanggal', metaX, y + 9, 'right');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(INK[0], INK[1], INK[2]);
    doc.text(data.paidLabel, metaX, y + 13, { align: 'right' });

    drawLabel(doc, 'Ditagihkan kepada', M, y);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(INK[0], INK[1], INK[2]);
    doc.text(data.nama, M, y + 6);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(INK[0], INK[1], INK[2]);
    doc.text(data.program, M, y + 12);
    doc.setFont('courier', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(MUTED[0], MUTED[1], MUTED[2]);
    doc.text('Token: ' + data.token, M, y + 17.5);

    drawLine(doc, 66, M, W - M);

    const tableX = M;
    const tableY = 73;
    const descWidth = 92;
    const priceX = M + 116;
    const discountX = M + 148;
    const totalX = W - M - 4;

    doc.setFillColor(INK[0], INK[1], INK[2]);
    doc.rect(tableX, tableY, CW, 8, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(WHITE[0], WHITE[1], WHITE[2]);
    doc.text('DESKRIPSI', tableX + 4, tableY + 5.2);
    doc.text('HARGA', priceX, tableY + 5.2, { align: 'right' });
    doc.text('DISKON', discountX, tableY + 5.2, { align: 'right' });
    doc.text('TOTAL', totalX, tableY + 5.2, { align: 'right' });

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    const descLines = doc.splitTextToSize(data.program, descWidth);
    const rowHeight = Math.max(20, 13 + (descLines.length - 1) * 4.5 + 5);

    doc.setFillColor(SOFT[0], SOFT[1], SOFT[2]);
    doc.rect(tableX, tableY + 8, CW, rowHeight, 'F');
    doc.setDrawColor(LINE[0], LINE[1], LINE[2]);
    doc.setLineWidth(0.25);
    doc.rect(tableX, tableY, CW, 8 + rowHeight, 'S');

    doc.setTextColor(INK[0], INK[1], INK[2]);
    doc.text(descLines, tableX + 4, tableY + 14);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(MUTED[0], MUTED[1], MUTED[2]);
    doc.text('Kelas: ' + data.kelas, tableX + 4, tableY + 14 + (descLines.length - 1) * 4.5 + 5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(INK[0], INK[1], INK[2]);
    doc.text(formatRupiah(data.gross), priceX, tableY + 14, { align: 'right' });
    doc.text(data.discount > 0 ? '- ' + formatRupiah(data.discount) : '-', discountX, tableY + 14, { align: 'right' });
    doc.setFont('helvetica', 'bold');
    doc.text(formatRupiah(data.total), totalX, tableY + 14, { align: 'right' });

    const tableBottom = tableY + 8 + rowHeight;
    const summaryX = W - M - 74;
    let summaryY = tableBottom + 11;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(MUTED[0], MUTED[1], MUTED[2]);
    doc.text('Subtotal', summaryX, summaryY);
    doc.setTextColor(INK[0], INK[1], INK[2]);
    doc.text(formatRupiah(data.gross), W - M, summaryY, { align: 'right' });

    summaryY += 6;
    doc.setTextColor(MUTED[0], MUTED[1], MUTED[2]);
    doc.text('Diskon' + (data.referral ? ' (' + data.referral + ')' : ''), summaryX, summaryY);
    doc.setTextColor(INK[0], INK[1], INK[2]);
    doc.text(data.discount > 0 ? '- ' + formatRupiah(data.discount) : '-', W - M, summaryY, { align: 'right' });

    summaryY += 4;
    drawLine(doc, summaryY, summaryX, W - M);
    summaryY += 7;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(INK[0], INK[1], INK[2]);
    doc.text('Total Dibayar', summaryX, summaryY);
    doc.setFontSize(14);
    doc.text(formatRupiah(data.total), W - M, summaryY, { align: 'right' });

    const infoY = tableBottom + 11;
    drawLabel(doc, 'Informasi pembayaran', M, infoY);
    const infoRows = [
        ['Metode', data.method],
        ['ID Transaksi', data.transactionId],
        ['Tanggal Bayar', data.paidLabel],
        ['Status', 'LUNAS']
    ];
    let infoRowY = infoY + 6;
    infoRows.forEach(function (row) {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8.2);
        doc.setTextColor(MUTED[0], MUTED[1], MUTED[2]);
        doc.text(row[0], M, infoRowY);
        doc.setFont('helvetica', 'bold');
        doc.setTextColor(INK[0], INK[1], INK[2]);
        const lines = doc.splitTextToSize(String(row[1] || '-'), 76);
        doc.text(lines, M + 31, infoRowY);
        infoRowY += Math.max(5.5, lines.length * 4.2 + 1.5);
    });

    drawLabel(doc, 'Catatan', M, 162);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(INK[0], INK[1], INK[2]);
    const note = doc.splitTextToSize(
        'Invoice ini merupakan bukti pembayaran yang sah untuk pendaftaran program kursus di IMDKOM Yogyakarta. '
        + 'Dokumen diterbitkan secara elektronik dan tidak memerlukan tanda tangan basah.',
        CW
    );
    doc.text(note, M, 168);

    drawLine(doc, 270, M, W - M);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(INK[0], INK[1], INK[2]);
    doc.text('Terima kasih telah mendaftar di IMDKOM.', M, 277);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(MUTED[0], MUTED[1], MUTED[2]);
    doc.text('Simpan invoice ini sebagai bukti pembayaran yang sah.', M, 282);
    doc.text(COMPANY.website, W - M, 277, { align: 'right' });
    doc.text(COMPANY.instagram, W - M, 282, { align: 'right' });
}

export async function downloadInvoicePdf(raw) {
    const JsPDFCtor = window.jspdf && window.jspdf.jsPDF;
    if (!JsPDFCtor) {
        throw new Error('Library PDF belum termuat. Refresh halaman lalu coba lagi.');
    }
    const data = normalizeInvoiceData(raw);
    const doc = new JsPDFCtor({ unit: 'mm', format: 'a4', orientation: 'portrait' });
    const watermark = await loadWatermarkDataUrl();
    drawInvoice(doc, data, watermark);
    doc.save('invoice-' + data.token + '.pdf');
}
