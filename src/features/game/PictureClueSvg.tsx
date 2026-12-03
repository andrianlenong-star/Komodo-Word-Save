import React from 'react';

interface PictureClueSvgProps {
  imageKey?: string | null;
  category?: string;
}

export const PictureClueSvg: React.FC<PictureClueSvgProps> = ({ imageKey, category }) => {
  if (!imageKey) return null;

  const key = imageKey.toLowerCase();

  return (
    <div className="mx-auto mb-4 flex w-fit flex-col items-center rounded-2xl border border-[#D4DCE8] bg-[#EEF2F7] px-5 py-3 shadow-xs">
      {key === 'elephant' && (
        <svg viewBox="0 0 120 80" className="h-24 w-36" aria-label="Ilustrasi Gajah">
          <rect width="120" height="80" rx="12" fill="#E0F2FE" />
          <ellipse cx="58" cy="48" rx="26" ry="20" fill="#64748B" />
          <circle cx="82" cy="36" r="14" fill="#64748B" />
          <ellipse cx="72" cy="34" rx="9" ry="12" fill="#94A3B8" />
          <path d="M94 38 Q106 42 102 58 Q100 62 96 58 Q96 48 89 46" fill="#64748B" />
          <rect x="40" y="60" width="8" height="14" rx="3" fill="#475569" />
          <rect x="64" y="60" width="8" height="14" rx="3" fill="#475569" />
          <circle cx="86" cy="33" r="2.2" fill="#0F172A" />
          <path d="M91 44 Q98 48 100 43" stroke="#F8FAFC" strokeWidth="2.5" fill="none" strokeLinecap="round" />
        </svg>
      )}

      {key === 'pineapple' && (
        <svg viewBox="0 0 120 80" className="h-24 w-36" aria-label="Ilustrasi Nanas">
          <rect width="120" height="80" rx="12" fill="#FEF3C7" />
          <path d="M60 8 L50 28 L70 28 Z" fill="#15803D" />
          <path d="M60 12 L42 26 L56 28 Z" fill="#16A34A" />
          <path d="M60 12 L78 26 L64 28 Z" fill="#16A34A" />
          <ellipse cx="60" cy="49" rx="18" ry="22" fill="#F59E0B" />
          <path d="M46 38 L74 58 M44 48 L68 67 M74 38 L46 58 M76 48 L52 67" stroke="#B45309" strokeWidth="1.5" />
        </svg>
      )}

      {key === 'train' && (
        <svg viewBox="0 0 120 80" className="h-24 w-36" aria-label="Ilustrasi Kereta Api">
          <rect width="120" height="80" rx="12" fill="#E0F2FE" />
          <line x1="10" y1="68" x2="110" y2="68" stroke="#475569" strokeWidth="3" />
          <rect x="20" y="34" width="38" height="24" rx="4" fill="#172A46" />
          <rect x="62" y="28" width="36" height="30" rx="6" fill="#C2410C" />
          <rect x="68" y="34" width="14" height="10" rx="2" fill="#FEF3C7" />
          <rect x="26" y="40" width="10" height="8" rx="1" fill="#E0F2FE" />
          <rect x="42" y="40" width="10" height="8" rx="1" fill="#E0F2FE" />
          <circle cx="32" cy="61" r="5" fill="#1E293B" />
          <circle cx="48" cy="61" r="5" fill="#1E293B" />
          <circle cx="72" cy="61" r="5" fill="#1E293B" />
          <circle cx="88" cy="61" r="5" fill="#1E293B" />
        </svg>
      )}

      {key === 'butterfly' && (
        <svg viewBox="0 0 120 80" className="h-24 w-36" aria-label="Ilustrasi Kupu-kupu">
          <rect width="120" height="80" rx="12" fill="#FFF7ED" />
          <ellipse cx="42" cy="34" rx="18" ry="14" fill="#F59E0B" />
          <ellipse cx="78" cy="34" rx="18" ry="14" fill="#F59E0B" />
          <ellipse cx="46" cy="52" rx="13" ry="11" fill="#FBBF24" />
          <ellipse cx="74" cy="52" rx="13" ry="11" fill="#FBBF24" />
          <rect x="57" y="24" width="6" height="38" rx="3" fill="#1E293B" />
          <path d="M58 24 Q50 14 45 16 M62 24 Q70 14 75 16" stroke="#1E293B" strokeWidth="2" fill="none" />
        </svg>
      )}

      {key === 'airplane' && (
        <svg viewBox="0 0 120 80" className="h-24 w-36" aria-label="Ilustrasi Pesawat">
          <rect width="120" height="80" rx="12" fill="#E0F2FE" />
          <path d="M22 44 L92 44 Q102 44 102 40 Q102 36 88 35 L32 35 L20 22 L14 22 L20 38 Z" fill="#0284C7" />
          <path d="M48 38 L66 18 L74 18 L64 38 Z" fill="#38BDF8" />
          <path d="M48 44 L66 62 L74 62 L64 44 Z" fill="#0369A1" />
        </svg>
      )}

      {key === 'triangle' && (
        <svg viewBox="0 0 120 80" className="h-24 w-36" aria-label="Ilustrasi Bangun Datar Segitiga">
          <rect width="120" height="80" rx="12" fill="#FEF3C7" />
          <polygon points="60,12 24,66 96,66" fill="#172A46" stroke="#0F172A" strokeWidth="3" />
          <circle cx="60" cy="12" r="3.5" fill="#F59E0B" />
          <circle cx="24" cy="66" r="3.5" fill="#F59E0B" />
          <circle cx="96" cy="66" r="3.5" fill="#F59E0B" />
        </svg>
      )}

      {key === 'cube' && (
        <svg viewBox="0 0 120 80" className="h-24 w-36" aria-label="Ilustrasi Bangun Ruang Kubus">
          <rect width="120" height="80" rx="12" fill="#EFF6FF" />
          <polygon points="60,12 90,26 60,40 30,26" fill="#3B82F6" stroke="#172A46" strokeWidth="2" />
          <polygon points="30,26 60,40 60,70 30,56" fill="#1D4ED8" stroke="#172A46" strokeWidth="2" />
          <polygon points="90,26 60,40 60,70 90,56" fill="#1E3A8A" stroke="#172A46" strokeWidth="2" />
        </svg>
      )}

      {key === 'plant' && (
        <svg viewBox="0 0 120 80" className="h-24 w-36" aria-label="Ilustrasi Tumbuhan Hijau">
          <rect width="120" height="80" rx="12" fill="#ECFDF5" />
          <circle cx="96" cy="18" r="9" fill="#FBBF24" />
          <rect x="57" y="34" width="6" height="36" fill="#15803D" />
          <ellipse cx="44" cy="40" rx="14" ry="8" transform="rotate(-25 44 40)" fill="#22C55E" />
          <ellipse cx="76" cy="36" rx="14" ry="8" transform="rotate(25 76 36)" fill="#16A34A" />
          <rect x="30" y="66" width="60" height="8" rx="3" fill="#92400E" />
        </svg>
      )}

      {key === 'saturn' && (
        <svg viewBox="0 0 120 80" className="h-24 w-36" aria-label="Ilustrasi Planet Bercincin">
          <rect width="120" height="80" rx="12" fill="#0F172A" />
          <circle cx="20" cy="16" r="1.5" fill="#FFF" />
          <circle cx="100" cy="22" r="1.5" fill="#FFF" />
          <circle cx="94" cy="64" r="1.2" fill="#FFF" />
          <circle cx="60" cy="40" r="18" fill="#FBBF24" />
          <ellipse cx="60" cy="40" rx="38" ry="10" transform="rotate(-16 60 40)" fill="none" stroke="#FDE68A" strokeWidth="4" />
        </svg>
      )}

      {key === 'sun' && (
        <svg viewBox="0 0 120 80" className="h-24 w-36" aria-label="Ilustrasi Matahari">
          <rect width="120" height="80" rx="12" fill="#E0F2FE" />
          <circle cx="60" cy="40" r="18" fill="#F59E0B" />
          <circle cx="60" cy="40" r="13" fill="#FBBF24" />
          <path d="M60 12 V20 M60 60 V68 M32 40 H40 M80 40 H88 M40 20 L46 26 M74 54 L80 60 M80 20 L74 26 M46 54 L40 60" stroke="#D97706" strokeWidth="3" strokeLinecap="round" />
        </svg>
      )}

      <span className="mt-1.5 text-xs font-semibold text-[#172A46]">
        Petunjuk Gambar · {category || 'Visual'}
      </span>
    </div>
  );
};
