'use client';

import React, { useEffect, useState } from 'react';
import Image from 'next/image';
import {
  detectDosageForm,
  getGenericMedicineImageSrc,
  getPastelBgForForm,
} from '@/lib/medicineImages';

interface MedicineImageProps {
  imageUrl?: string | null;
  medicineName: string;
  form?: string | null;
  packSize?: string | null;
  unit?: string | null;
  variant?: 'card' | 'thumb' | 'detail';
  size?: number;
  showIllustrativeLabel?: boolean;
  illustrativeText?: string;
  className?: string;
}

/**
 * Centralized medicine image component:
 * Priority 1: Admin-uploaded Cloudinary image (with broken-URL error fallback)
 * Priority 2: Automatic 3D-style dosage form illustration
 * Priority 3: Neutral pharmaceutical package illustration
 */
export const MedicineImage = React.memo(function MedicineImage({
  imageUrl,
  medicineName,
  form,
  packSize,
  unit,
  variant = 'thumb',
  size = 44,
  showIllustrativeLabel = false,
  illustrativeText = 'Illustrative image',
  className = '',
}: MedicineImageProps) {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [imageUrl]);

  const formKey = detectDosageForm({ form, medicineName, packSize, unit });
  const hasRealImage = Boolean(imageUrl && imageUrl.trim() && !imgFailed);
  const src = hasRealImage ? imageUrl!.trim() : getGenericMedicineImageSrc(formKey);
  const pastelBg = getPastelBgForForm(formKey);

  if (variant === 'thumb') {
    return (
      <div
        className={`rounded-lg border border-[#E5EBE9] flex items-center justify-center overflow-hidden shrink-0 ${className}`}
        style={{
          width: size,
          height: size,
          backgroundColor: hasRealImage ? '#FFFFFF' : pastelBg,
        }}
      >
        <Image
          src={src}
          alt={medicineName}
          width={size}
          height={size}
          unoptimized
          loading="lazy"
          onError={() => {
            if (hasRealImage) setImgFailed(true);
          }}
          className="w-full h-full object-contain p-1"
        />
      </div>
    );
  }

  if (variant === 'detail') {
    return (
      <div
        className={`relative rounded-2xl border border-[#E5EBE9] flex items-center justify-center overflow-hidden ${className}`}
        style={{ backgroundColor: hasRealImage ? '#FFFFFF' : pastelBg }}
      >
        <Image
          src={src}
          alt={medicineName}
          width={320}
          height={320}
          unoptimized
          loading="lazy"
          onError={() => {
            if (hasRealImage) setImgFailed(true);
          }}
          className="w-full h-full object-contain p-4"
        />
        {!hasRealImage && showIllustrativeLabel && (
          <span className="absolute bottom-2 left-2.5 text-[11px] font-medium text-[#657572] bg-white/85 px-2 py-0.5 rounded-md">
            {illustrativeText}
          </span>
        )}
      </div>
    );
  }

  // variant === 'card'
  return (
    <div
      className={`relative w-full h-[120px] md:h-[164px] rounded-xl border border-[#E5EBE9]/70 flex items-center justify-center overflow-hidden ${className}`}
      style={{ backgroundColor: hasRealImage ? '#FFFFFF' : pastelBg }}
    >
      <Image
        src={src}
        alt={medicineName}
        width={240}
        height={180}
        unoptimized
        loading="lazy"
        onError={() => {
          if (hasRealImage) setImgFailed(true);
        }}
        className="w-full h-full object-contain p-3"
      />
      {!hasRealImage && showIllustrativeLabel && (
        <span className="absolute bottom-1.5 left-2 text-[10px] font-medium text-[#657572] bg-white/80 px-1.5 py-0.5 rounded">
          {illustrativeText}
        </span>
      )}
    </div>
  );
});
