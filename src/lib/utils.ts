import type { CurrencyCode } from '../types/index.ts';

export const ASSETS = {
  loginSanctuary: '/src/assets/images/login_sanctuary_1798195971058.jpg',
  avatarSanjana: '/src/assets/images/avatar_sanjana_1798195973075.jpg',
  dashboardBanner: '/src/assets/images/dashboard_banner_1798195973146.jpg',
  galleryTravelCalm: '/src/assets/images/gallery_travel_calm_1798195972317.jpg',
  galleryCozyCafe: '/src/assets/images/gallery_cozy_cafe_1798195974340.jpg',
};

const CURRENCY_LOCALES: Record<CurrencyCode, string> = {
  INR: 'en-IN',
  USD: 'en-US',
  EUR: 'de-DE',
  GBP: 'en-GB',
};

export function formatCurrency(amount: number, currency: CurrencyCode = 'INR'): string {
  try {
    return new Intl.NumberFormat(CURRENCY_LOCALES[currency] || 'en-IN', {
      style: 'currency',
      currency,
      maximumFractionDigits: amount % 1 === 0 ? 0 : 2,
    }).format(amount || 0);
  } catch {
    return `${currency} ${amount.toFixed(2)}`;
  }
}

export function formatDuration(minutes: number): string {
  const hrs = Math.floor(minutes / 60);
  const mins = Math.round(minutes % 60);
  if (hrs === 0) return `${mins}m`;
  if (mins === 0) return `${hrs}h`;
  return `${hrs}h ${mins}m`;
}

export function todayISO(): string {
  return new Date().toISOString().slice(0, 10);
}

export function currentMonthISO(): string {
  return new Date().toISOString().slice(0, 7);
}

export function formatReadableDate(dateStr: string): string {
  if (!dateStr) return '';
  const d = new Date(dateStr.includes('T') ? dateStr : `${dateStr}T00:00:00`);
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

export function getGreeting(hour = new Date().getHours()): string {
  if (hour < 12) return 'Good Morning';
  if (hour < 17) return 'Good Afternoon';
  return 'Good Evening';
}

export function safeHref(url?: string | null): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url.trim());
    return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? parsed.toString() : null;
  } catch {
    return null;
  }
}

export function downloadFile(content: string, filename: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function transactionsToCSV(
  rows: Array<{ date: string; type: string; categoryName: string; amount: number; currency: string; paymentMethod: string; description: string | null }>
): string {
  const header = ['Date', 'Type', 'Category', 'Amount', 'Currency', 'Payment Method', 'Description'];
  const escape = (v: string | number | null) => {
    const str = String(v ?? '');
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  return [
    header.join(','),
    ...rows.map((r) => [r.date, r.type, r.categoryName, r.amount, r.currency, r.paymentMethod, r.description].map(escape).join(',')),
  ].join('\n');
}

// Client-side image compression so uploads are fast and stay under PostgreSQL body limits
export async function compressImageFile(file: File, maxDimension = 1280, quality = 0.82): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!['image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(file.type)) {
      reject(new Error('Please choose a JPEG, PNG, WebP, or GIF image.'));
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the selected image.'));
    reader.onload = () => {
      const dataUrl = String(reader.result);
      if (file.type === 'image/gif' || file.size < 450 * 1024) {
        resolve(dataUrl);
        return;
      }
      const img = new Image();
      img.onerror = () => resolve(dataUrl);
      img.onload = () => {
        const scale = Math.min(1, maxDimension / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(dataUrl);
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  });
}

export async function triggerBrowserNotification(title: string, body: string, tag?: string) {
  if (typeof window === 'undefined' || !('Notification' in window)) return false;
  if (Notification.permission !== 'granted') return false;
  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg) {
        await reg.showNotification(title, { body, tag: tag || 'my-chronicle' });
        return true;
      }
    }
    new Notification(title, { body, tag: tag || 'my-chronicle' });
    return true;
  } catch {
    return false;
  }
}
