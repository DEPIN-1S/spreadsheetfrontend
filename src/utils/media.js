const viteEnv = import.meta.env || {};

// Helper to get the base URL without the path
const getBaseUrl = () => {
    const rawUrl = viteEnv.VITE_API_BASE_URL || 'http://localhost:6043/api';
    try {
        const url = new URL(rawUrl);
        return `${url.protocol}//${url.host}`;
    } catch (e) {
        // Fallback for relative or malformed URLs
        return rawUrl.replace(/\/api$/, '').replace(/\/api\/$/, '');
    }
};

const BACKEND_URL = getBaseUrl();
const R2_PUBLIC_URL = (
    viteEnv.VITE_R2_PUBLIC_URL ||
    "https://pub-f0142185ae6c407ea518cb8b30b55497.r2.dev"
).replace(/\/$/, "");

/**
 * Resolves a media path (image, pdf, etc.) to a full URL.
 * Absolute http(s) values are returned unchanged.
 * /uploads/ and /images/ paths use the R2 public URL.
 * Every other relative path still uses the API host.
 *
 * @param {string} path - The relative or absolute path to the media.
 * @returns {string} The full URL to the media.
 */
export const getMediaUrl = (path) => {
    if (!path) return '';
    if (path.startsWith('http://') || path.startsWith('https://')) {
        return path;
    }
    const normalizedPath = path.startsWith('/') ? path : `/${path}`;
    if (
        R2_PUBLIC_URL &&
        (normalizedPath.startsWith('/uploads/') || normalizedPath.startsWith('/images/'))
    ) {
        return `${R2_PUBLIC_URL}${normalizedPath}`;
    }
    return `${BACKEND_URL}${normalizedPath}`;
};

/**
 * URL the PDF export can fetch. Sheet images are shown from the public R2
 * address, which does not allow fetch(). The API host sends CORS headers and
 * returns the file bytes, including objects stored only in R2.
 */
export function pdfFetchUrl(path, env = {}) {
    if (!path || typeof path !== "string") return "";
    const api = String(env.apiBase ?? BACKEND_URL).replace(/\/$/, "");
    const r2 = String(env.r2PublicUrl ?? R2_PUBLIC_URL).replace(/\/$/, "");
    let value = path.trim();
    if (r2 && (value === r2 || value.startsWith(`${r2}/`))) {
        value = value.slice(r2.length) || "/";
    }
    if (value.startsWith("http://") || value.startsWith("https://")) {
        return value;
    }
    const normalized = value.startsWith("/") ? value : `/${value}`;
    return `${api}${normalized}`;
}

function rasterizeForPdf(blob) {
    return new Promise((resolve) => {
        const objectUrl = URL.createObjectURL(blob);
        const img = new Image();
        img.onload = () => {
            const maxEdge = 1200;
            const sourceWidth = img.naturalWidth || 1;
            const sourceHeight = img.naturalHeight || 1;
            const scale = Math.min(1, maxEdge / Math.max(sourceWidth, sourceHeight));
            const width = Math.max(1, Math.round(sourceWidth * scale));
            const height = Math.max(1, Math.round(sourceHeight * scale));
            const canvas = document.createElement("canvas");
            canvas.width = width;
            canvas.height = height;
            const ctx = canvas.getContext("2d", { alpha: false });
            ctx.fillStyle = "#ffffff";
            ctx.fillRect(0, 0, width, height);
            ctx.drawImage(img, 0, 0, width, height);
            URL.revokeObjectURL(objectUrl);
            resolve({
                base64: canvas.toDataURL("image/jpeg", 0.85),
                width,
                height
            });
        };
        img.onerror = () => {
            URL.revokeObjectURL(objectUrl);
            resolve(null);
        };
        img.src = objectUrl;
    });
}

async function fetchPdfImage(url) {
    const response = await fetch(url);
    if (!response.ok) return null;
    const blob = await response.blob();
    if (blob.type && !blob.type.startsWith("image/")) return null;
    return rasterizeForPdf(blob);
}

/**
 * Loads a sheet image as a JPEG data URL for jsPDF.
 * Tries the API host first, then the public R2 URL.
 */
export async function loadImageForPdf(path) {
    const urls = [...new Set([pdfFetchUrl(path), getMediaUrl(path)].filter(Boolean))];
    for (const url of urls) {
        try {
            const image = await fetchPdfImage(url);
            if (image?.base64) return image;
        } catch {
            // The public R2 host blocks fetch unless its CORS rules allow it.
        }
    }
    return null;
}
