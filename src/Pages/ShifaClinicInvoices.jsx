import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { FiMenu, FiEye, FiEdit2, FiTrash2, FiSearch, FiRefreshCw, FiFileText } from 'react-icons/fi';
import ViewSavedInvoiceModal from '../Components/ViewSavedInvoiceModal';
import GenerateInvoiceModal from '../Components/GenerateInvoiceModal';
import apiClient, { businessApi } from '../api/apiClient';
import shifaLogo from '../assets/shifa-logo.jpeg';
import {
    isRxPharmaBusiness,
    formatSeInvoiceNo,
    applyShifaClinicAddressToBusiness,
    parseInvoiceFullData,
    getInvoiceTemplateName,
    getSavedInvoiceAmount,
    parseInvoiceTimestamp,
    matchesInvoiceDateFilters,
    prepareCleanSavedInvoice,
    buildInvoiceEditContext
} from '../utils/savedInvoiceHelper';

const applyShifaBrandToBusiness = (biz) => ({
    ...applyShifaClinicAddressToBusiness(biz),
    name: 'Shifa Clinic',
    logo: shifaLogo
});

const applyShifaBrandToInvoice = (inv) => {
    const parsedFullData = parseInvoiceFullData(inv);
    const baseTemplate = typeof parsedFullData?.template === 'object' && parsedFullData.template !== null
        ? parsedFullData.template
        : {};
    return {
        ...inv,
        invoiceNo: formatSeInvoiceNo(inv?.invoiceNo),
        fullData: {
            ...parsedFullData,
            template: {
                ...baseTemplate,
                showBusinessName: true
            },
            business: applyShifaBrandToBusiness(parsedFullData?.business)
        }
    };
};

export default function ShifaClinicInvoices({ setMobileOpen, setActivePath }) {
    const currentUser = JSON.parse(localStorage.getItem('user') || '{}');
    const isSuperAdmin = currentUser?.role === 'superadmin' || currentUser?.role === 'super_admin';
    const isAdmin = currentUser?.role === 'admin' || isSuperAdmin;

    const [invoices, setInvoices] = useState([]);
    const [loading, setLoading] = useState(true);
    const [loadError, setLoadError] = useState('');
    const [businessesById, setBusinessesById] = useState({});
    const [defaultRxBusiness, setDefaultRxBusiness] = useState(null);
    const [sourceTemplates, setSourceTemplates] = useState([]);

    const [searchQuery, setSearchQuery] = useState('');
    const [filterMonth, setFilterMonth] = useState('');
    const [filterDate, setFilterDate] = useState('');
    const [sortOption, setSortOption] = useState('newest');
    const [currentPage, setCurrentPage] = useState(1);
    const pageSize = 10;

    const [viewingSavedInvoice, setViewingSavedInvoice] = useState(null);
    const [editingInvoice, setEditingInvoice] = useState(null);
    const [selectedTemplate, setSelectedTemplate] = useState(null);
    const [selectedInvoiceParty, setSelectedInvoiceParty] = useState(null);
    const [isGenerateInvoiceOpen, setIsGenerateInvoiceOpen] = useState(false);

    const businessesCacheRef = useRef(null);
    const businessDetailsCacheRef = useRef({});
    const templatesCacheRef = useRef({});

    const fetchInvoices = useCallback(async () => {
        if (!isAdmin) return;
        setLoading(true);
        setLoadError('');
        try {
            const res = await businessApi.getSeInvoices();
            const payload = res.data?.data ?? res.data;
            const list = Array.isArray(payload) ? payload : (payload?.invoices || []);
            setInvoices((Array.isArray(list) ? list : []).map(applyShifaBrandToInvoice));
        } catch (err) {
            console.error('Failed to load Shifa Clinic SE invoices:', err);
            const status = err?.response?.status;
            if (status === 404) {
                setLoadError('Backend endpoint GET /api/se-invoices is not implemented yet.');
            } else {
                setLoadError(err?.response?.data?.message || 'Unable to load Shifa Clinic invoices.');
            }
            setInvoices([]);
        } finally {
            setLoading(false);
        }
    }, [isAdmin]);

    const ensureSourceAssetsLoaded = useCallback(async (inv, includeTemplates = false) => {
        if (!isAdmin || !inv) return { sourceBiz: defaultRxBusiness, templates: sourceTemplates };
        try {
            if (!businessesCacheRef.current) {
                const res = await apiClient.get('/business');
                const list = res.data?.data || res.data?.businesses || [];
                businessesCacheRef.current = Array.isArray(list) ? list : [];
            }

            const list = businessesCacheRef.current;
            const fullData = parseInvoiceFullData(inv);
            const targetId = inv.sourceBusinessId || inv.businessId || fullData?.business?.id;
            const matchedSummary =
                (targetId && list.find(b => String(b.id) === String(targetId))) ||
                list.find(isRxPharmaBusiness) ||
                null;

            const bizId = matchedSummary?.id || targetId;
            let fullBiz = matchedSummary || fullData?.business || { name: inv.sourceBusinessName || 'Rx Pharma' };

            if (bizId) {
                if (!businessDetailsCacheRef.current[String(bizId)]) {
                    const detailRes = await businessApi.getBusiness(bizId).catch(() => null);
                    businessDetailsCacheRef.current[String(bizId)] = detailRes?.data?.data || fullBiz;
                }
                fullBiz = businessDetailsCacheRef.current[String(bizId)];
                setBusinessesById(prev => ({ ...prev, [String(bizId)]: fullBiz }));
                if (isRxPharmaBusiness(fullBiz)) {
                    setDefaultRxBusiness(fullBiz);
                }

                if (includeTemplates && !templatesCacheRef.current[String(bizId)]) {
                    const tplRes = await businessApi.getTemplates(bizId).catch(() => null);
                    templatesCacheRef.current[String(bizId)] = Array.isArray(tplRes?.data?.data) ? tplRes.data.data : [];
                }
                if (includeTemplates) {
                    const loadedTemplates = templatesCacheRef.current[String(bizId)] || [];
                    setSourceTemplates(loadedTemplates);
                    return { sourceBiz: fullBiz, templates: loadedTemplates };
                }
            }

            return { sourceBiz: fullBiz, templates: sourceTemplates };
        } catch (err) {
            console.error('Failed to load source business profile:', err);
            return { sourceBiz: defaultRxBusiness, templates: sourceTemplates };
        }
    }, [isAdmin, defaultRxBusiness, sourceTemplates]);

    useEffect(() => {
        fetchInvoices();
    }, [fetchInvoices]);

    const resolveSourceBusiness = useCallback((inv) => {
        if (!inv) return defaultRxBusiness ? applyShifaBrandToBusiness(defaultRxBusiness) : null;
        const fullData = parseInvoiceFullData(inv);
        const srcId = inv.sourceBusinessId || inv.businessId || fullData?.business?.id;
        if (srcId && businessesById[String(srcId)]) {
            return applyShifaBrandToBusiness(businessesById[String(srcId)]);
        }
        if (defaultRxBusiness) return applyShifaBrandToBusiness(defaultRxBusiness);
        return applyShifaBrandToBusiness(fullData?.business || { name: 'Shifa Clinic' });
    }, [businessesById, defaultRxBusiness]);

    const sortedAndFilteredInvoices = useMemo(() => {
        let result = [...(invoices || [])].filter(Boolean);

        const q = searchQuery.trim().toLowerCase();
        if (q) {
            result = result.filter(inv => {
                const invNo = (inv.invoiceNo || '').toLowerCase();
                const partyName = (inv.partyName || '').toLowerCase();
                const tplName = getInvoiceTemplateName(inv).toLowerCase();
                return invNo.includes(q) || partyName.includes(q) || tplName.includes(q);
            });
        }

        if (filterMonth || filterDate) {
            result = result.filter(inv => matchesInvoiceDateFilters(inv, filterMonth, filterDate));
        }

        result.sort((a, b) => {
            const timeA = parseInvoiceTimestamp(a);
            const timeB = parseInvoiceTimestamp(b);
            return sortOption === 'newest' ? timeB - timeA : timeA - timeB;
        });

        return result;
    }, [invoices, searchQuery, filterMonth, filterDate, sortOption]);

    const totalPages = Math.max(1, Math.ceil(sortedAndFilteredInvoices.length / pageSize));
    const paginatedInvoices = sortedAndFilteredInvoices.slice(
        (currentPage - 1) * pageSize,
        currentPage * pageSize
    );

    useEffect(() => {
        if (currentPage > totalPages) {
            setCurrentPage(Math.max(1, totalPages));
        }
    }, [totalPages, currentPage]);

    const handleViewSavedInvoice = async (inv) => {
        setViewingSavedInvoice(inv);
        await ensureSourceAssetsLoaded(inv, false);
    };

    const handleEditSavedInvoice = async (inv) => {
        const { sourceBiz, templates } = await ensureSourceAssetsLoaded(inv, true);
        const shifaSourceBiz = applyShifaBrandToBusiness(sourceBiz || resolveSourceBusiness(inv));
        const ctx = buildInvoiceEditContext(inv, templates, [], shifaSourceBiz);
        if (!ctx) return;

        setEditingInvoice(ctx.invoiceToEdit);
        setSelectedTemplate({
            ...(typeof ctx.matchedTemplate === 'object' && ctx.matchedTemplate !== null ? ctx.matchedTemplate : {}),
            showBusinessName: true
        });
        setSelectedInvoiceParty(ctx.matchedParty);
        setIsGenerateInvoiceOpen(true);
    };

    const handleDeleteInvoice = async (id) => {
        if (!window.confirm('Are you sure you want to delete this invoice?')) return;
        try {
            await businessApi.deleteSeInvoice(id);
            setInvoices(prev => prev.filter(inv => String(inv.id) !== String(id)));
        } catch (err) {
            console.error('Failed to delete Shifa Clinic invoice:', err);
            alert(err?.response?.data?.message || 'Failed to delete invoice.');
        }
    };

    if (!isAdmin) {
        return (
            <div className="flex-1 flex flex-col items-center justify-center h-screen bg-gray-50 p-6 text-center">
                <p className="text-gray-600 font-medium mb-4">You do not have permission to view Shifa Clinic invoices.</p>
                <button
                    onClick={() => setActivePath && setActivePath('/invoice-generator')}
                    className="px-4 py-2 bg-indigo-600 text-white rounded-xl text-sm font-semibold hover:bg-indigo-700 transition-colors"
                >
                    Back to Invoice Generator
                </button>
            </div>
        );
    }

    const activeSourceBusiness = resolveSourceBusiness(viewingSavedInvoice || editingInvoice);

    return (
        <div className="flex-1 flex flex-col h-screen bg-gray-50 overflow-hidden relative">
            <header className="bg-white border-b border-gray-100 px-6 py-4 flex items-center justify-between sticky top-0 z-20">
                <div className="flex items-center gap-4">
                    <button
                        onClick={() => setMobileOpen(true)}
                        className="p-2 -ml-2 rounded-lg text-gray-500 hover:bg-gray-100 lg:hidden"
                        title="Open Sidebar"
                    >
                        <FiMenu size={24} />
                    </button>
                    <div>
                        <h1 className="text-xl font-bold text-gray-900 tracking-tight">Shifa Clinic</h1>
                        <p className="text-xs text-gray-500 mt-0.5">
                            SE duplicated invoices from Rx Pharma
                        </p>
                    </div>
                </div>
                <button
                    onClick={fetchInvoices}
                    className="p-2 text-gray-500 hover:text-indigo-600 hover:bg-indigo-50 rounded-lg border border-gray-200 transition-colors"
                    title="Refresh Invoices"
                >
                    <FiRefreshCw size={18} className={loading ? 'animate-spin' : ''} />
                </button>
            </header>

            <main className="flex-1 overflow-y-auto p-6 sm:p-10">
                <div className="max-w-6xl mx-auto">
                    <div className="bg-white p-6 rounded-2xl border border-gray-100 shadow-sm">
                        <div className="flex flex-col lg:flex-row justify-between lg:items-center gap-4 mb-6">
                            <div className="flex items-center gap-3">
                                <h2 className="text-lg font-bold text-gray-900">Invoices</h2>
                                <span className="bg-indigo-100 text-indigo-700 text-xs font-bold px-2.5 py-0.5 rounded-full">
                                    {sortedAndFilteredInvoices.length}
                                </span>
                            </div>

                            <div className="flex flex-wrap items-center gap-3">
                                <div className="relative">
                                    <FiSearch className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={15} />
                                    <input
                                        type="text"
                                        placeholder="Search invoice no or party..."
                                        value={searchQuery}
                                        onChange={(e) => { setSearchQuery(e.target.value); setCurrentPage(1); }}
                                        className="pl-9 pr-4 py-1.5 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 w-56"
                                    />
                                </div>
                                <div className="flex items-center space-x-2">
                                    <label className="text-sm font-medium text-gray-600">Month:</label>
                                    <input
                                        type="month"
                                        value={filterMonth}
                                        onChange={(e) => { setFilterMonth(e.target.value); setFilterDate(''); setCurrentPage(1); }}
                                        className="px-3 py-1.5 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                                    />
                                </div>
                                <div className="flex items-center space-x-2">
                                    <label className="text-sm font-medium text-gray-600">Date:</label>
                                    <input
                                        type="date"
                                        value={filterDate}
                                        onChange={(e) => { setFilterDate(e.target.value); setFilterMonth(''); setCurrentPage(1); }}
                                        className="px-3 py-1.5 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                                    />
                                </div>
                                {(searchQuery || filterMonth || filterDate || sortOption !== 'newest') && (
                                    <button
                                        onClick={() => {
                                            setSearchQuery('');
                                            setFilterMonth('');
                                            setFilterDate('');
                                            setSortOption('newest');
                                            setCurrentPage(1);
                                        }}
                                        className="text-xs text-red-600 hover:text-red-800 font-medium px-2 py-1 bg-red-50 hover:bg-red-100 rounded-md transition-colors"
                                    >
                                        Clear Filter
                                    </button>
                                )}
                                <div className="flex items-center space-x-2">
                                    <label className="text-sm font-medium text-gray-600">Sort:</label>
                                    <select
                                        value={sortOption}
                                        onChange={(e) => { setSortOption(e.target.value); setCurrentPage(1); }}
                                        className="px-3 py-1.5 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white"
                                    >
                                        <option value="newest">Newest First</option>
                                        <option value="oldest">Oldest First</option>
                                    </select>
                                </div>
                            </div>
                        </div>

                        {loadError && (
                            <div className="mb-4 p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 flex items-center justify-between gap-3">
                                <span>{loadError}</span>
                                <button
                                    onClick={fetchInvoices}
                                    className="font-semibold underline hover:text-red-900 shrink-0"
                                >
                                    Retry
                                </button>
                            </div>
                        )}

                        <div className="overflow-x-auto">
                            <table className="w-full text-left border-collapse min-w-[600px]">
                                <thead>
                                    <tr className="bg-gray-50 border-b border-gray-200 text-xs uppercase tracking-wider text-gray-500 font-semibold">
                                        <th className="px-6 py-3">Invoice No / Template Name</th>
                                        <th className="px-6 py-3">Date & Time</th>
                                        <th className="px-6 py-3">Party Name</th>
                                        <th className="px-6 py-3 text-right">Total Amount</th>
                                        <th className="px-6 py-3 text-right">Actions</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-gray-200 text-sm">
                                    {loading ? (
                                        <tr>
                                            <td colSpan={5} className="px-6 py-10 text-center text-gray-400">
                                                Loading Shifa Clinic invoices...
                                            </td>
                                        </tr>
                                    ) : paginatedInvoices.length > 0 ? (
                                        paginatedInvoices.map((inv) => {
                                            const fullData = parseInvoiceFullData(inv);
                                            const matchedParty = inv.party || fullData?.party || null;
                                            const isPartyCd = Boolean(
                                                matchedParty?.isCardioDiabetic ||
                                                matchedParty?.cardioDiabetic ||
                                                inv.isCardioDiabetic
                                            );
                                            const tName = getInvoiceTemplateName(inv);

                                            return (
                                                <tr key={inv.id} className="hover:bg-gray-50/80 transition-colors group">
                                                    <td className="px-6 py-4">
                                                        <div className="font-semibold text-indigo-600">{inv.invoiceNo || 'N/A'}</div>
                                                        {tName && (
                                                            <div className="text-xs text-gray-400 font-normal mt-0.5">{tName}</div>
                                                        )}
                                                    </td>
                                                    <td className="px-6 py-4 text-gray-600">
                                                        {inv.date}
                                                        {inv.time && <div className="text-xs text-gray-400 mt-0.5">{inv.time}</div>}
                                                    </td>
                                                    <td className="px-6 py-4 text-gray-900 font-semibold">
                                                        <div className="flex items-center gap-1.5">
                                                            <span>{inv.partyName || fullData?.party?.name || 'CASH CUSTOMER'}</span>
                                                            {isPartyCd && (
                                                                <span
                                                                    className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold bg-red-600 text-white shadow-xs tracking-wider"
                                                                    title="Cardio Diabetic (CD)"
                                                                >
                                                                    CD
                                                                </span>
                                                            )}
                                                        </div>
                                                    </td>
                                                    <td className="px-6 py-4 text-right font-black text-gray-900">
                                                        ₹{getSavedInvoiceAmount(inv)}
                                                    </td>
                                                    <td className="px-6 py-4 text-right space-x-2 whitespace-nowrap">
                                                        <button
                                                            onClick={() => handleViewSavedInvoice(inv)}
                                                            className="p-1.5 text-gray-400 hover:text-indigo-600 hover:bg-indigo-50 rounded transition-colors inline-flex"
                                                            title="View"
                                                        >
                                                            <FiEye size={16} />
                                                        </button>
                                                        <button
                                                            onClick={() => handleEditSavedInvoice(inv)}
                                                            className="p-1.5 text-gray-400 hover:text-indigo-600 hover:bg-indigo-50 rounded transition-colors inline-flex"
                                                            title="Edit"
                                                        >
                                                            <FiEdit2 size={16} />
                                                        </button>
                                                        <button
                                                            onClick={() => handleDeleteInvoice(inv.id)}
                                                            className="p-1.5 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded transition-colors inline-flex"
                                                            title="Delete"
                                                        >
                                                            <FiTrash2 size={16} />
                                                        </button>
                                                    </td>
                                                </tr>
                                            );
                                        })
                                    ) : (
                                        <tr>
                                            <td colSpan={5} className="px-6 py-12 text-center text-gray-500">
                                                <div className="max-w-md mx-auto">
                                                    <div className="w-12 h-12 rounded-2xl bg-indigo-50 text-indigo-500 flex items-center justify-center mx-auto mb-3">
                                                        <FiFileText size={22} />
                                                    </div>
                                                    <p className="font-semibold text-gray-800">No invoices in Shifa Clinic yet</p>
                                                    <p className="text-xs text-gray-400 mt-1">
                                                        Toggle SE ON for an invoice in Rx Pharma to duplicate it here.
                                                    </p>
                                                </div>
                                            </td>
                                        </tr>
                                    )}
                                </tbody>
                            </table>
                        </div>

                        {totalPages > 0 && sortedAndFilteredInvoices.length > 0 && (
                            <div className="flex items-center justify-between mt-4 px-2">
                                <span className="text-sm text-gray-500">
                                    Page {currentPage} of {totalPages}
                                </span>
                                <div className="flex gap-2">
                                    <button
                                        onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                                        disabled={currentPage === 1}
                                        className="px-3 py-1 text-sm border border-gray-200 rounded-lg hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                                    >
                                        Previous
                                    </button>
                                    <button
                                        onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
                                        disabled={currentPage === totalPages}
                                        className="px-3 py-1 text-sm border border-gray-200 rounded-lg hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                                    >
                                        Next
                                    </button>
                                </div>
                            </div>
                        )}
                    </div>
                </div>
            </main>

            <GenerateInvoiceModal
                key={editingInvoice ? `se-edit-${editingInvoice.id}` : 'se-closed'}
                isOpen={isGenerateInvoiceOpen}
                onClose={() => {
                    setIsGenerateInvoiceOpen(false);
                    setSelectedInvoiceParty(null);
                    setSelectedTemplate(null);
                    setEditingInvoice(null);
                }}
                business={activeSourceBusiness}
                party={selectedInvoiceParty}
                template={selectedTemplate}
                editingInvoice={editingInvoice}
                isShifaClinic={true}
                onSaveInvoice={async (invoice) => {
                    if (!editingInvoice?.id) return;
                    try {
                        const cleanInvoice = prepareCleanSavedInvoice(invoice, activeSourceBusiness);
                        cleanInvoice.invoiceNo = formatSeInvoiceNo(cleanInvoice.invoiceNo);
                        if (cleanInvoice.fullData) {
                            cleanInvoice.fullData.business = applyShifaClinicAddressToBusiness(cleanInvoice.fullData.business);
                        }
                        const res = await businessApi.updateSeInvoice(editingInvoice.id, cleanInvoice);
                        const updatedInvoice = res.data?.data?.invoice || res.data?.data || res.data?.invoice || cleanInvoice;
                        setInvoices(prev =>
                            prev.map(inv =>
                                String(inv.id) === String(editingInvoice.id)
                                    ? applyShifaBrandToInvoice({
                                        ...inv,
                                        ...cleanInvoice,
                                        ...updatedInvoice
                                    })
                                    : inv
                            )
                        );
                        setEditingInvoice(null);
                    } catch (error) {
                        console.error('Failed to update Shifa Clinic invoice:', error);
                        alert(error?.response?.data?.message || 'Failed to update invoice in backend.');
                    }
                }}
            />

            <ViewSavedInvoiceModal
                isOpen={!!viewingSavedInvoice}
                onClose={() => setViewingSavedInvoice(null)}
                savedInvoice={viewingSavedInvoice}
                currentBusiness={activeSourceBusiness}
                isShifaClinic={true}
                onSaveInstructions={async (inv, updatedItems, updatedDiagnosis) => {
                    if (!inv?.id) return;
                    const parsedFullData = parseInvoiceFullData(inv);
                    const nextDiagnosis = updatedDiagnosis !== undefined ? updatedDiagnosis : (parsedFullData?.diagnosis || '');
                    const draft = {
                        ...inv,
                        fullData: {
                            ...parsedFullData,
                            items: updatedItems,
                            diagnosis: nextDiagnosis,
                            hideDiagnosis: !String(nextDiagnosis || '').trim(),
                            business: applyShifaClinicAddressToBusiness(parsedFullData?.business)
                        }
                    };
                    const cleanInvoice = prepareCleanSavedInvoice(draft, activeSourceBusiness);
                    cleanInvoice.invoiceNo = formatSeInvoiceNo(cleanInvoice.invoiceNo);
                    const res = await businessApi.updateSeInvoice(inv.id, cleanInvoice);
                    const updatedInvoice = res.data?.data?.invoice || res.data?.data || res.data?.invoice || cleanInvoice;
                    const branded = applyShifaBrandToInvoice({
                        ...inv,
                        ...cleanInvoice,
                        ...updatedInvoice
                    });
                    setInvoices(prev => prev.map(row => (String(row.id) === String(inv.id) ? branded : row)));
                    setViewingSavedInvoice(branded);
                }}
                onEdit={(inv) => {
                    setViewingSavedInvoice(null);
                    handleEditSavedInvoice(inv);
                }}
            />
        </div>
    );
}
