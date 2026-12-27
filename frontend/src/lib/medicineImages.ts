export type DosageFormKey =
  | 'tablet'
  | 'capsule'
  | 'syrup'
  | 'suspension'
  | 'cream'
  | 'ointment'
  | 'gel'
  | 'injection'
  | 'eye_drops'
  | 'ear_drops'
  | 'nasal_drops'
  | 'nasal_spray'
  | 'powder'
  | 'sachet'
  | 'ors'
  | 'inhaler'
  | 'solution'
  | 'lotion'
  | 'spray'
  | 'insulin_pen'
  | 'insulin_vial'
  | 'glucometer'
  | 'thermometer'
  | 'bandage'
  | 'other';

const EXACT_FORM_MAP: Record<string, DosageFormKey> = {
  tablet: 'tablet',
  tablets: 'tablet',
  tab: 'tablet',
  tabs: 'tablet',
  capsule: 'capsule',
  capsules: 'capsule',
  cap: 'capsule',
  caps: 'capsule',
  syrup: 'syrup',
  syp: 'syrup',
  suspension: 'suspension',
  susp: 'suspension',
  cream: 'cream',
  ointment: 'ointment',
  oint: 'ointment',
  gel: 'gel',
  injection: 'injection',
  inj: 'injection',
  'eye drops': 'eye_drops',
  'eye drop': 'eye_drops',
  'ear drops': 'ear_drops',
  'ear drop': 'ear_drops',
  'nasal drops': 'nasal_drops',
  'nasal drop': 'nasal_drops',
  'nasal spray': 'nasal_spray',
  powder: 'powder',
  sachet: 'sachet',
  ors: 'ors',
  inhaler: 'inhaler',
  solution: 'solution',
  lotion: 'lotion',
  spray: 'spray',
  'insulin pen': 'insulin_pen',
  'insulin vial': 'insulin_vial',
  glucometer: 'glucometer',
  thermometer: 'thermometer',
  bandage: 'bandage',
  other: 'other',
};

const PATTERN_RULES: Array<[RegExp, DosageFormKey]> = [
  [/\binsulin\s*pen\b/i, 'insulin_pen'],
  [/\binsulin\s*vial\b/i, 'insulin_vial'],
  [/\bglucometer\b/i, 'glucometer'],
  [/\bthermometer\b/i, 'thermometer'],
  [/\bbandage\b/i, 'bandage'],
  [/\bnasal\s*spray\b/i, 'nasal_spray'],
  [/\bnasal\s*drops?\b/i, 'nasal_drops'],
  [/\beye\s*drops?\b/i, 'eye_drops'],
  [/\bear\s*drops?\b/i, 'ear_drops'],
  [/\bdrops?\b/i, 'eye_drops'],
  [/\bors\b/i, 'ors'],
  [/\bsachet\b/i, 'sachet'],
  [/\binhaler\b/i, 'inhaler'],
  [/\bsyrup\b|\bsyp\b/i, 'syrup'],
  [/\bsuspension\b|\bsusp\b/i, 'suspension'],
  [/\bsolution\b/i, 'solution'],
  [/\blotion\b/i, 'lotion'],
  [/\bspray\b/i, 'spray'],
  [/\bointment\b|\boint\b/i, 'ointment'],
  [/\bcream\b/i, 'cream'],
  [/\bgel\b/i, 'gel'],
  [/\binjection\b|\binj\b/i, 'injection'],
  [/\bpowder\b/i, 'powder'],
  [/\bcapsules?\b|\bcaps?\b/i, 'capsule'],
  [/\btablets?\b|\btabs?\b/i, 'tablet'],
];

/**
 * Detects dosage form from structured `form` field first, then falls back to
 * unambiguous keyword/abbreviation matching on name, pack size, and unit.
 */
export function detectDosageForm(input: {
  form?: string | null;
  medicineName?: string | null;
  packSize?: string | null;
  unit?: string | null;
}): DosageFormKey {
  const rawForm = (input.form || '').trim().toLowerCase();
  if (rawForm) {
    if (EXACT_FORM_MAP[rawForm]) return EXACT_FORM_MAP[rawForm];
    for (const [re, key] of PATTERN_RULES) {
      if (re.test(rawForm)) return key;
    }
  }

  const combined = `${input.medicineName || ''} ${input.packSize || ''} ${input.unit || ''}`.trim();
  if (!combined) return 'other';

  // ORS powder should map cleanly to ORS / Sachet
  if (/\bors\b/i.test(combined)) return 'ors';
  if (/\bsachet\b/i.test(combined)) return 'sachet';

  for (const [re, key] of PATTERN_RULES) {
    if (re.test(combined)) return key;
  }

  return 'other';
}

export function getGenericMedicineImageSrc(formKey: DosageFormKey): string {
  return `/images/medicines/${formKey}.svg`;
}

export function getPastelBgForForm(formKey: DosageFormKey): string {
  switch (formKey) {
    case 'tablet':
    case 'capsule':
      return '#EDF8F4';
    case 'syrup':
    case 'suspension':
    case 'solution':
    case 'eye_drops':
    case 'ear_drops':
    case 'nasal_drops':
    case 'nasal_spray':
      return '#EEF6FB';
    case 'cream':
    case 'ointment':
    case 'gel':
    case 'lotion':
    case 'ors':
    case 'sachet':
    case 'powder':
      return '#FDF4EE';
    case 'inhaler':
    case 'injection':
    case 'insulin_pen':
    case 'insulin_vial':
    case 'spray':
      return '#F3F2FA';
    default:
      return '#F4F6F8';
  }
}
