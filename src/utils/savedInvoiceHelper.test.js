import test from "node:test";
import assert from "node:assert/strict";
import {
    SHIFA_CLINIC_ADDRESS,
    SHIFA_CLINIC_EMAIL,
    isRxPharmaBusiness,
    formatSeInvoiceNo,
    replaceShifaClinicAddress,
    getInvoiceTemplateName,
    getSavedInvoiceAmount,
    matchesInvoiceDateFilters,
    prepareCleanSavedInvoice,
    buildSeDuplicatePayload,
    buildInvoiceEditContext
} from "./savedInvoiceHelper.js";

test("isRxPharmaBusiness matches Rx Pharma variants only", () => {
    assert.equal(isRxPharmaBusiness({ name: "Rx Pharma" }), true);
    assert.equal(isRxPharmaBusiness({ name: "  rx farma " }), true);
    assert.equal(isRxPharmaBusiness({ name: "RX-PHARMA" }), true);
    assert.equal(isRxPharmaBusiness({ name: "Shifa Clinic" }), false);
    assert.equal(isRxPharmaBusiness({ name: "Rx Medicals" }), false);
    assert.equal(isRxPharmaBusiness(null), false);
});

test("formatSeInvoiceNo converts IG-INV-* and legacy IGSE-INV-* to IGSC-INV-* cleanly", () => {
    assert.equal(formatSeInvoiceNo("IG-INV-2026-051"), "IGSC-INV-2026-051");
    assert.equal(formatSeInvoiceNo("ig-inv-2026-051"), "IGSC-inv-2026-051");
    assert.equal(formatSeInvoiceNo("IGSE-INV-2026-051"), "IGSC-INV-2026-051");
    assert.equal(formatSeInvoiceNo("IGSC-INV-2026-051"), "IGSC-INV-2026-051");
    assert.equal(formatSeInvoiceNo("INV-2026-051"), "IGSC-INV-2026-051");
    assert.equal(formatSeInvoiceNo(""), "");
});

test("buildSeDuplicatePayload preserves template design and strips heavy base64 assets", () => {
    const business = {
        id: 7,
        name: "Rx Pharma",
        logo: "data:image/png;base64,HUGE_LOGO",
        seals: ["data:image/png;base64,SEAL_1", "data:image/png;base64,SEAL_2"],
        signatures: ["data:image/png;base64,SIG_1"],
        additionalData: [{ key: "GST No", value: "32ACAFM5688A1ZH" }]
    };

    const inv = {
        id: 42,
        businessId: 7,
        invoiceNo: "IG-INV-2026-010",
        date: "2026-12-20",
        time: "09:15 PM",
        partyName: "John Doe",
        partyId: 99,
        templateName: "CB",
        paymentMethod: "UPI",
        total: "450.00",
        fullData: {
            template: {
                id: 3,
                name: "CB",
                isB2B: true,
                columns: ["Product Name", "Qty", "Selling Rate", "Total"],
                signatureImage: "data:image/png;base64,TPL_SIG"
            },
            business: {
                ...business
            },
            party: { id: 99, name: "John Doe", isCardioDiabetic: true },
            selectedSeals: ["data:image/png;base64,SEAL_2"],
            items: [{ id: 1, "Product Name": "Med A", Qty: "2", "Selling Rate": "225", Total: "450.00" }],
            totals: { grandTotal: "450.00" }
        }
    };

    const dup = buildSeDuplicatePayload(inv, business);
    assert.equal(dup.sourceInvoiceId, 42);
    assert.equal(dup.sourceBusinessId, 7);
    assert.equal(dup.sourceBusinessName, "Rx Pharma");
    assert.equal(dup.invoiceNo, "IGSC-INV-2026-010");
    assert.equal(dup.templateName, "CB");
    assert.equal(dup.paymentMethod, "UPI");
    assert.equal(dup.total, "450.00");

    assert.equal(dup.fullData.business.name, "Rx Pharma");
    assert.deepEqual(dup.fullData.business.additionalData, [
        { key: "", value: SHIFA_CLINIC_ADDRESS }
    ]);
    assert.equal(dup.fullData.business.logo, undefined);
    assert.equal(dup.fullData.business.seals, undefined);
    assert.equal(dup.fullData.business.signatures, undefined);
    assert.equal(dup.fullData.template.signatureImage, undefined);
    assert.deepEqual(dup.fullData.template.columns, ["Product Name", "Qty", "Selling Rate", "Total"]);
    assert.deepEqual(dup.fullData.selectedSealIndices, [1]);
    assert.deepEqual(dup.fullData.selectedSeals, []);
    assert.equal(dup.fullData.hasNoSeal, false);
});

test("replaceShifaClinicAddress replaces address, email, and removes DL No and GST No entries", () => {
    const updated = replaceShifaClinicAddress([
        { key: "", value: "SH1, Kilimanoor, Thiruvananthapuram, Kerala - 695601" },
        { key: "Email ID", value: "rxpharma27@gmail.com" },
        { key: "GST No", value: "32ACAFM5688A1ZH" },
        { key: "DL NO [R]", value: "RLF20KL2026002461 , RLF21KL2026002472" }
    ]);
    assert.deepEqual(updated, [
        { key: "", value: SHIFA_CLINIC_ADDRESS },
        { key: "Email ID", value: SHIFA_CLINIC_EMAIL }
    ]);
    assert.equal(replaceShifaClinicAddress([])[0].value, SHIFA_CLINIC_ADDRESS);
    assert.equal(replaceShifaClinicAddress([])[1].value, SHIFA_CLINIC_EMAIL);
});

test("getSavedInvoiceAmount, getInvoiceTemplateName, and matchesInvoiceDateFilters handle fallbacks", () => {
    const inv = {
        date: "2026-12-20",
        fullData: JSON.stringify({
            template: { name: "Rx Pharma" },
            items: [{ Qty: "2", "Selling Rate": "100", Total: "200" }],
            totals: { disAmt: "10" }
        })
    };
    assert.equal(getInvoiceTemplateName(inv), "Rx Pharma");
    assert.equal(getSavedInvoiceAmount(inv), "190.00");
    assert.equal(matchesInvoiceDateFilters(inv, "2026-12", ""), true);
    assert.equal(matchesInvoiceDateFilters(inv, "2026-11", ""), false);
    assert.equal(matchesInvoiceDateFilters(inv, "", "2026-12-20"), true);
});

test("buildInvoiceEditContext resolves template and party from fullData string", () => {
    const inv = {
        id: 11,
        invoiceNo: "IG-INV-2026-002",
        partyName: "Jane",
        templateName: "CB",
        fullData: JSON.stringify({
            template: { id: 5, name: "CB" },
            items: [{ "Product Name": "Tablet" }],
            totals: { grandTotal: "100.00" }
        })
    };

    const ctx = buildInvoiceEditContext(inv, [{ id: 5, name: "CB", columns: ["Product Name"] }], []);
    assert.equal(ctx.matchedTemplate.id, 5);
    assert.deepEqual(ctx.matchedParty, { name: "Jane" });
    assert.equal(ctx.invoiceToEdit.items.length, 1);
});

test("prepareCleanSavedInvoice preserves hideDiagnosis when diagnosis is empty", () => {
    const clean = prepareCleanSavedInvoice(
        {
            invoiceNo: "IGSC-INV-2026-051",
            fullData: {
                diagnosis: "",
                hideDiagnosis: true,
                business: { name: "Shifa Clinic", logo: "data:image/png;base64,ABC" },
                items: [{ "Product Name": "Med A", Qty: "10", Instruction: "1-0-1" }]
            }
        },
        { seals: [] }
    );
    assert.equal(clean.fullData.hideDiagnosis, true);
    assert.equal(clean.fullData.diagnosis, "");
    assert.equal(clean.fullData.business.logo, undefined);
});
