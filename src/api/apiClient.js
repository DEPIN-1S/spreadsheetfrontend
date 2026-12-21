import axios from 'axios';

const apiClient = axios.create({
    baseURL: import.meta.env.VITE_API_BASE_URL || 'http://localhost:6043/api',
    withCredentials: true,
    headers: {
        'Content-Type': 'application/json'
    }
});

function isFormDataBody(data) {
    return typeof FormData !== "undefined" && data instanceof FormData;
}

function stripContentType(headers) {
    if (!headers) return;
    if (typeof headers.delete === "function") {
        headers.delete("Content-Type");
        return;
    }
    delete headers["Content-Type"];
    delete headers["content-type"];
}

// Request interceptor to attach the access token
apiClient.interceptors.request.use(
    (config) => {
        if (isFormDataBody(config.data)) {
            // Browser must set multipart boundary. A hardcoded Content-Type
            // makes multer reject the upload as a validation/size error.
            stripContentType(config.headers);
        }
        const token = localStorage.getItem('accessToken');
        if (token) {
            config.headers.Authorization = `Bearer ${token}`;
        }
        return config;
    },
    (error) => Promise.reject(error)
);

// Flag to prevent multiple refresh attempts at once
let isRefreshing = false;
let failedQueue = [];

const processQueue = (error, token = null) => {
    failedQueue.forEach(prom => {
        if (error) {
            prom.reject(error);
        } else {
            prom.resolve(token);
        }
    });
    failedQueue = [];
};

const forceLogout = () => {
    localStorage.removeItem('accessToken');
    localStorage.removeItem('refreshToken');
    localStorage.removeItem('user');
    sessionStorage.removeItem('datsheets_nav');
    if (window.location.pathname !== '/login') {
        window.location.href = '/login';
    }
};

// Response interceptor — try to refresh token on 401 before forcing logout
apiClient.interceptors.response.use(
    (response) => response,
    async (error) => {
        const originalRequest = error.config;

        if (error.response?.status === 429) {
            const friendly = 'Too many requests. Wait a few minutes and try again.';
            error.message = error.response?.data?.message || error.response?.data?.error || friendly;
            if (error.response.data && typeof error.response.data === 'object' && !error.response.data.message) {
                error.response.data.message = error.message;
            }
            return Promise.reject(error);
        }

        // If 401 and we haven't tried to refresh yet
        if (error.response && error.response.status === 401 && !originalRequest._retry) {
            // Don't try to refresh if the failing request is itself a refresh or login
            if (originalRequest.url?.includes('/user/refresh') || originalRequest.url?.includes('/user/verify-otp') || originalRequest.url?.includes('/user/send-otp')) {
                forceLogout();
                return Promise.reject(error);
            }

            if (isRefreshing) {
                // Queue requests while refreshing
                return new Promise((resolve, reject) => {
                    failedQueue.push({ resolve, reject });
                }).then(token => {
                    originalRequest.headers.Authorization = `Bearer ${token}`;
                    return apiClient(originalRequest);
                }).catch(err => Promise.reject(err));
            }

            originalRequest._retry = true;
            isRefreshing = true;

            const refreshToken = localStorage.getItem('refreshToken');
            if (!refreshToken) {
                isRefreshing = false;
                forceLogout();
                return Promise.reject(error);
            }

            try {
                const response = await axios.post(
                    `${apiClient.defaults.baseURL}/user/refresh`,
                    { refreshToken },
                    { headers: { 'Content-Type': 'application/json' } }
                );

                const { accessToken, refreshToken: newRefreshToken } = response.data.data;
                localStorage.setItem('accessToken', accessToken);
                if (newRefreshToken) {
                    localStorage.setItem('refreshToken', newRefreshToken);
                }

                processQueue(null, accessToken);
                originalRequest.headers.Authorization = `Bearer ${accessToken}`;
                return apiClient(originalRequest);
            } catch (refreshError) {
                processQueue(refreshError, null);
                forceLogout();
                return Promise.reject(refreshError);
            } finally {
                isRefreshing = false;
            }
        }

        return Promise.reject(error);
    }
);

export const businessApi = {
    getBusiness: (id) => apiClient.get(`/business/${id}`),
    updateBusiness: (id, payload) => apiClient.put(`/business/${id}`, payload),
    listParties: (businessId, page = 1, limit = 10, search = '') => apiClient.get(`/business/${businessId}/parties?page=${page}&limit=${limit}&search=${encodeURIComponent(search)}&t=${Date.now()}`),
    addParty: (businessId, data) => apiClient.post(`/business/${businessId}/parties`, data),
    deleteParty: (businessId, partyId) => apiClient.delete(`/business/${businessId}/parties/${partyId}`),

    // Templates
    getTemplates: (businessId) => apiClient.get(`/templates/business/${businessId}`),
    createTemplate: (data) => apiClient.post(`/templates`, data),
    updateTemplate: (templateId, data) => apiClient.put(`/templates/${templateId}`, data),
    deleteTemplate: (templateId) => apiClient.delete(`/templates/${templateId}`),

    // Saved Invoices
    saveInvoice: (businessId, data) => apiClient.post(`/business/${businessId}/invoices`, data),
    updateSavedInvoice: (businessId, invoiceId, data) => apiClient.put(`/business/${businessId}/invoices/${invoiceId}`, data),
    toggleSavedInvoiceCb: (businessId, invoiceId, isCb) => apiClient.patch(`/business/${businessId}/invoices/${invoiceId}/toggle-cb`, { isCb }),
    toggleSavedInvoiceSe: (businessId, invoiceId, isSe, duplicateInvoice) => apiClient.patch(`/business/${businessId}/invoices/${invoiceId}/toggle-se`, {
        isSe,
        ...(duplicateInvoice ? { duplicateInvoice } : {})
    }),
    getSavedInvoices: (businessId) => apiClient.get(`/business/${businessId}/invoices`),
    deleteSavedInvoice: (businessId, invoiceId) => apiClient.delete(`/business/${businessId}/invoices/${invoiceId}`),
    clearSavedInvoices: (businessId) => apiClient.delete(`/business/${businessId}/invoices`),

    // SE / Shifa Clinic Duplicate Invoices
    getSeInvoices: () => apiClient.get('/se-invoices'),
    updateSeInvoice: (seInvoiceId, data) => apiClient.put(`/se-invoices/${seInvoiceId}`, data),
    deleteSeInvoice: (seInvoiceId) => apiClient.delete(`/se-invoices/${seInvoiceId}`)
};

export const freelanceApi = {
    // Businesses
    getBusinesses: () => apiClient.get('/freelance/businesses'),
    createBusiness: (data) => apiClient.post('/freelance/businesses', data),
    updateBusiness: (businessId, data) => apiClient.put(`/freelance/businesses/${businessId}`, data),
    deleteBusiness: (businessId) => apiClient.delete(`/freelance/businesses/${businessId}`),

    // Templates
    getTemplates: () => apiClient.get('/freelance/templates'),
    createTemplate: (data) => apiClient.post('/freelance/templates', data),
    updateTemplate: (templateId, data) => apiClient.put(`/freelance/templates/${templateId}`, data),
    deleteTemplate: (templateId) => apiClient.delete(`/freelance/templates/${templateId}`),

    // Parties
    getParties: (businessId, type) => apiClient.get('/freelance/parties', { params: { ...(businessId ? { businessId } : {}), ...(type ? { type } : {}) } }),
    createParty: (data) => apiClient.post('/freelance/parties', data),
    updateParty: (partyId, data) => apiClient.put(`/freelance/parties/${partyId}`, data),
    deleteParty: (partyId) => apiClient.delete(`/freelance/parties/${partyId}`),

    // Invoices
    getInvoices: (businessId) => apiClient.get('/freelance/invoices', { params: businessId ? { businessId } : {} }),
    createInvoice: (data) => apiClient.post('/freelance/invoices', data),
    updateInvoice: (invoiceId, data) => apiClient.put(`/freelance/invoices/${invoiceId}`, data),
    deleteInvoice: (invoiceId) => apiClient.delete(`/freelance/invoices/${invoiceId}`)
};

export default apiClient;
