/**
 * Shared helpers for saved business invoices, SE (Shifa Clinic) duplication,
 * filtering, sorting, and payload sanitization.
 */

export const SHIFA_CLINIC_ADDRESS = 'SH1, Mahadevesharam, Kilimanoor, Thiruvananthapuram - 695601';
export const SHIFA_CLINIC_EMAIL = 'shifaclinic789@gmail.com';

export function isRxPharmaBusiness(business) {
    const rawName = (business?.name || '').trim();
    if (!rawName) return false;
    return /^rx[\s-]*(ph|f)arma$/i.test(rawName);
}

function isShifaExcludedSellerField(key, val) {
    const k = String(key || '').trim().toLowerCase();
    const v = String(val || '').trim().toLowerCase();
    if (/^(dl\s*no|dlno|drug\s*licen[cs]e|gst\s*no|gstno|gstin)\b/i.test(k)) {
        return true;
    }
    if (!k && (/^(dl\s*no|gst\s*no|gstin|rlf\d{2}kl)/i.test(v) || /^[0-9]{2}[a-z]{5}[0-9]{4}[a-z][1-9a-z]z[0-9a-z]$/i.test(v))) {
        return true;
    }
    return false;
}

export function replaceShifaClinicAddress(additionalData) {
    let dataArray = additionalData;
    if (typeof dataArray === 'string') {
        try {
            dataArray = JSON.parse(dataArray);
        } catch {
            dataArray = dataArray.trim() ? [dataArray] : [];
        }
    }
    if (!Array.isArray(dataArray) || dataArray.length === 0) {
        return [
            { key: '', value: SHIFA_CLINIC_ADDRESS },
            { key: 'Email ID', value: SHIFA_CLINIC_EMAIL }
        ];
    }

    let replaced = false;
    let replacedEmail = false;
    const isAddressEntry = (key, val) => {
        const k = String(key || '').trim().toLowerCase();
        const v = String(val || '').trim().toLowerCase();
        if (k === 'address' || k === 'data 1') return true;
        if (!k && (v.includes('kilimanoor') || v.includes('695601') || v.includes('sh1') || v.includes('thiruvananthapuram'))) {
            return true;
        }
        return v.includes('kilimanoor') || v.includes('695601');
    };
    const isEmailEntry = (key, val) => {
        const k = String(key || '').trim().toLowerCase();
        const v = String(val || '').trim().toLowerCase();
        return /^(e-?mail(\s*id)?)$/i.test(k) || v === 'rxpharma27@gmail.com' || (!k && /@/.test(v));
    };

    const updated = dataArray
        .filter(item => {
            if (typeof item === 'object' && item !== null) {
                return !isShifaExcludedSellerField(item.key, item.value);
            }
            if (typeof item === 'string') {
                const colonIdx = item.indexOf(':');
                const key = colonIdx !== -1 ? item.slice(0, colonIdx).trim() : '';
                const val = colonIdx !== -1 ? item.slice(colonIdx + 1).trim() : item;
                return !isShifaExcludedSellerField(key, val);
            }
            return true;
        })
        .map(item => {
            if (typeof item === 'object' && item !== null) {
                if (!replaced && isAddressEntry(item.key, item.value)) {
                    replaced = true;
                    return { ...item, value: SHIFA_CLINIC_ADDRESS };
                }
                if (!replacedEmail && isEmailEntry(item.key, item.value)) {
                    replacedEmail = true;
                    return { ...item, value: SHIFA_CLINIC_EMAIL };
                }
                return item;
            }
            if (typeof item === 'string') {
                const colonIdx = item.indexOf(':');
                const key = colonIdx !== -1 ? item.slice(0, colonIdx).trim() : '';
                const val = colonIdx !== -1 ? item.slice(colonIdx + 1).trim() : item;
                if (!replaced && isAddressEntry(key, val)) {
                    replaced = true;
                    return key ? `${key}: ${SHIFA_CLINIC_ADDRESS}` : SHIFA_CLINIC_ADDRESS;
                }
                if (!replacedEmail && isEmailEntry(key, val)) {
                    replacedEmail = true;
                    return key ? `${key}: ${SHIFA_CLINIC_EMAIL}` : SHIFA_CLINIC_EMAIL;
                }
                return item;
            }
            return item;
        });

    if (!replaced) {
        return [{ key: '', value: SHIFA_CLINIC_ADDRESS }, ...updated];
    }
    return updated;
}

export function applyShifaClinicAddressToBusiness(business) {
    if (!business || typeof business !== 'object') {
        return { name: 'Rx Pharma', additionalData: replaceShifaClinicAddress([]) };
    }
    return {
        ...business,
        additionalData: replaceShifaClinicAddress(business.additionalData)
    };
}

export function formatSeInvoiceNo(invoiceNo) {
    if (!invoiceNo) return '';
    const trimmed = String(invoiceNo).trim();
    if (!trimmed) return '';
    if (/^igsc-/i.test(trimmed)) return `IGSC-${trimmed.slice(5)}`;
    if (/^igse-/i.test(trimmed)) return `IGSC-${trimmed.slice(5)}`;
    if (/^ig-/i.test(trimmed)) return `IGSC-${trimmed.slice(3)}`;
    return `IGSC-${trimmed}`;
}

export function parseInvoiceFullData(inv) {
    if (!inv?.fullData) return {};
    if (typeof inv.fullData === 'string') {
        try {
            return JSON.parse(inv.fullData);
        } catch {
            return {};
        }
    }
    return typeof inv.fullData === 'object' ? inv.fullData : {};
}

export function getInvoiceTemplateName(inv) {
    if (!inv) return '';
    const fullData = parseInvoiceFullData(inv);
    return (
        inv.templateName ||
        fullData?.template?.name ||
        (typeof fullData?.template === 'string' ? fullData.template : '') ||
        fullData?.template?.title ||
        ''
    );
}

export function getSavedInvoiceAmount(inv) {
    if (!inv) return '0.00';
    if (inv.total && inv.total !== '0.00' && inv.total !== '0') return String(inv.total);
    if (inv.grandTotal && inv.grandTotal !== '0.00' && inv.grandTotal !== '0') return String(inv.grandTotal);

    const fullData = parseInvoiceFullData(inv);
    const fullTotals = fullData?.totals;
    if (fullTotals?.manualGrandTotal) return String(fullTotals.manualGrandTotal);
    if (fullTotals?.grandTotal && fullTotals.grandTotal !== '0.00' && fullTotals.grandTotal !== '0') {
        return String(fullTotals.grandTotal);
    }

    if (Array.isArray(fullData?.items)) {
        const itms = fullData.items;
        const gross = itms.reduce(
            (sum, it) => sum + (parseFloat(it.Total) || ((parseFloat(it.Qty) || 0) * (parseFloat(it['Selling Rate']) || parseFloat(it.MRP) || 0))),
            0
        );
        const gst = itms.reduce((sum, it) => {
            const lineTotal = parseFloat(it.Total) || ((parseFloat(it.Qty) || 0) * (parseFloat(it['Selling Rate']) || parseFloat(it.MRP) || 0));
            return sum + (lineTotal * (parseFloat(it.GST) || 0) / 100);
        }, 0);
        const gVal = parseFloat(fullTotals?.grossAmt) || gross;
        const gstV = parseFloat(fullTotals?.totalGst) || gst;
        const dVal = parseFloat(fullTotals?.disAmt) || 0;
        const aVal = parseFloat(fullTotals?.addlChg) || 0;
        const rVal = parseFloat(fullTotals?.rOff) || 0;
        const calc = gVal - dVal + aVal + gstV + rVal;
        if (calc > 0) return calc.toFixed(2);
        if (gross > 0) return gross.toFixed(2);
    }

    return inv.total ? String(inv.total) : '0.00';
}

export function parseInvoiceTimestamp(inv) {
    if (!inv) return 0;
    if (inv.createdAt) {
        const created = new Date(inv.createdAt).getTime();
        if (!isNaN(created) && created > 0) return created;
    }
    const dStr = inv.date;
    if (!dStr) return 0;
    const parts = String(dStr).split(/[-/]/);
    if (parts.length !== 3) return 0;

    let y;
    let m;
    let d;
    if (parts[0].length === 4) {
        y = parseInt(parts[0], 10);
        m = parseInt(parts[1], 10) - 1;
        d = parseInt(parts[2], 10);
    } else {
        y = parseInt(parts[2], 10);
        m = parseInt(parts[1], 10) - 1;
        d = parseInt(parts[0], 10);
    }

    let hours = 0;
    let minutes = 0;
    if (inv.time) {
        const match = String(inv.time).match(/(\d+):(\d+)\s*(am|pm)?/i);
        if (match) {
            hours = parseInt(match[1], 10);
            minutes = parseInt(match[2], 10);
            const ampm = (match[3] || '').toLowerCase();
            if (ampm === 'pm' && hours < 12) hours += 12;
            if (ampm === 'am' && hours === 12) hours = 0;
        }
    }
    return new Date(y, m, d, hours, minutes).getTime();
}

export function matchesInvoiceDateFilters(inv, filterMonth, filterDate) {
    if (!inv) return false;
    if (filterMonth) {
        if (!inv.date) return false;
        const p = String(inv.date).split(/[-/]/);
        if (p.length !== 3) return true;
        const y = p[0].length === 4 ? p[0] : p[2];
        const m = p[1].padStart(2, '0');
        if (`${y}-${m}` !== filterMonth) return false;
    }
    if (filterDate) {
        if (!inv.date) return false;
        const p = String(inv.date).split(/[-/]/);
        if (p.length !== 3) return true;
        let y;
        let d;
        if (p[0].length === 4) {
            y = p[0];
            d = p[2];
        } else {
            y = p[2];
            d = p[0];
        }
        const m = p[1].padStart(2, '0');
        const day = d.padStart(2, '0');
        if (`${y}-${m}-${day}` !== filterDate) return false;
    }
    return true;
}

/**
 * Strips heavy base64 images before persisting invoice JSON to the DB while
 * preserving seal indices so ViewSavedInvoiceModal can rehydrate from business profile.
 */
export function prepareCleanSavedInvoice(invoice, business) {
    const cleanInvoice = JSON.parse(JSON.stringify(invoice));

    if (cleanInvoice.fullData?.business) {
        delete cleanInvoice.fullData.business.logo;
        delete cleanInvoice.fullData.business.seal;
        delete cleanInvoice.fullData.business.signatureImage;
        delete cleanInvoice.fullData.business.signatures;
        delete cleanInvoice.fullData.business.seals;
    }
    if (cleanInvoice.fullData?.template) {
        delete cleanInvoice.fullData.template.signatureImage;
    }

    let sealsArray = business?.seals;
    if (typeof sealsArray === 'string') {
        try {
            sealsArray = JSON.parse(sealsArray);
        } catch {
            sealsArray = [];
        }
    }

    if (Array.isArray(cleanInvoice.fullData?.selectedSeals)) {
        if (Array.isArray(sealsArray) && sealsArray.length > 0) {
            cleanInvoice.fullData.selectedSealIndices = cleanInvoice.fullData.selectedSeals
                .map(seal => sealsArray.findIndex(
                    s => s === seal || (typeof s === 'string' && typeof seal === 'string' && s.slice(0, 80) === seal.slice(0, 80))
                ))
                .filter(idx => idx !== -1);
        }
        cleanInvoice.fullData.hasNoSeal = cleanInvoice.fullData.selectedSeals.length === 0;
        cleanInvoice.fullData.selectedSeals = [];
    }

    cleanInvoice.paymentMethod = invoice.paymentMethod || invoice.fullData?.paymentMethod || 'Cash';
    if (cleanInvoice.fullData) {
        cleanInvoice.fullData.paymentMethod = cleanInvoice.paymentMethod;
    }

    return cleanInvoice;
}

export function buildSeDuplicatePayload(inv, business) {
    const fullData = parseInvoiceFullData(inv);
    const sourceBiz = applyShifaClinicAddressToBusiness({
        ...(fullData?.business || {}),
        id: fullData?.business?.id || business?.id || null,
        name: fullData?.business?.name || business?.name || 'Rx Pharma',
        additionalData: fullData?.business?.additionalData ?? business?.additionalData ?? []
    });

    const duplicateDraft = {
        invoiceNo: formatSeInvoiceNo(inv.invoiceNo || ''),
        date: inv.date || fullData?.date || '',
        time: inv.time || '',
        partyName: inv.partyName || fullData?.party?.name || 'CASH CUSTOMER',
        partyId: inv.partyId || fullData?.party?.id || null,
        templateName: getInvoiceTemplateName(inv) || 'Standard Invoice',
        paymentMethod: inv.paymentMethod || fullData?.paymentMethod || 'Cash',
        total: getSavedInvoiceAmount(inv),
        sourceBusinessId: inv.businessId || business?.id || sourceBiz.id || null,
        sourceInvoiceId: inv.id,
        sourceBusinessName: sourceBiz.name,
        fullData: {
            ...fullData,
            paymentMethod: inv.paymentMethod || fullData?.paymentMethod || 'Cash',
            date: fullData?.date || inv.date || '',
            business: sourceBiz
        }
    };

    return prepareCleanSavedInvoice(duplicateDraft, business);
}

export function buildInvoiceEditContext(inv, templates = [], parties = [], fallbackBusiness = null) {
    if (!inv) return null;
    const fullData = parseInvoiceFullData(inv);

    const invoiceToEdit = {
        ...inv,
        fullData,
        items: fullData?.items || inv.items || [],
        totals: fullData?.totals || inv.totals || {}
    };

    const allTemplates = [...(templates || []), ...(fallbackBusiness?.templates || [])];
    const invTpl = fullData?.template;
    let matchedTemplate = null;

    if (invTpl?.id) {
        matchedTemplate = allTemplates.find(t => String(t.id) === String(invTpl.id));
    }
    if (!matchedTemplate && inv.templateName) {
        matchedTemplate = allTemplates.find(t => t.name === inv.templateName);
    }
    if (!matchedTemplate && invTpl) {
        matchedTemplate = invTpl;
    }
    if (!matchedTemplate && allTemplates.length > 0) {
        matchedTemplate = allTemplates[0];
    }

    let matchedParty = fullData?.party || null;
    if (!matchedParty && inv.partyName) {
        matchedParty = (parties || []).find(p => p.name === inv.partyName) || { name: inv.partyName };
    }

    return { invoiceToEdit, matchedTemplate, matchedParty };
}
