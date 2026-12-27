import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  DosageFormKey,
  detectDosageForm,
  getGenericMedicineImageSrc,
} from '../../src/lib/medicineImages';

describe('Dosage-form image detection', () => {
  it('detects all standard medicine examples and abbreviations', () => {
    expect(detectDosageForm({ medicineName: 'Amlodipine tablet' })).toBe('tablet');
    expect(detectDosageForm({ medicineName: 'Ascorbic acid tablet' })).toBe('tablet');
    expect(detectDosageForm({ medicineName: 'Cetirizine tablet' })).toBe('tablet');
    expect(detectDosageForm({ medicineName: 'Clotrimazole cream' })).toBe('cream');
    expect(detectDosageForm({ medicineName: 'Omeprazole capsule' })).toBe('capsule');
    expect(detectDosageForm({ medicineName: 'Povidone iodine solution' })).toBe('solution');
    expect(detectDosageForm({ medicineName: 'Benadryl cough syrup' })).toBe('syrup');
    expect(detectDosageForm({ medicineName: 'Electral ORS powder' })).toBe('ors');
    expect(detectDosageForm({ medicineName: 'Asthalin inhaler' })).toBe('inhaler');

    // Abbreviations
    expect(detectDosageForm({ form: 'Tab' })).toBe('tablet');
    expect(detectDosageForm({ form: 'Cap' })).toBe('capsule');
    expect(detectDosageForm({ form: 'Syp' })).toBe('syrup');
    expect(detectDosageForm({ form: 'Susp' })).toBe('suspension');
    expect(detectDosageForm({ form: 'Inj' })).toBe('injection');
    expect(detectDosageForm({ form: 'Oint' })).toBe('ointment');

    // Ambiguous falls back to 'other'
    expect(detectDosageForm({ medicineName: 'HealthCare Plus Pack' })).toBe('other');
  });

  it('has an existing SVG asset for every supported dosage form', () => {
    const allForms: DosageFormKey[] = [
      'tablet',
      'capsule',
      'syrup',
      'suspension',
      'cream',
      'ointment',
      'gel',
      'injection',
      'eye_drops',
      'ear_drops',
      'nasal_drops',
      'nasal_spray',
      'powder',
      'sachet',
      'ors',
      'inhaler',
      'solution',
      'lotion',
      'spray',
      'insulin_pen',
      'insulin_vial',
      'glucometer',
      'thermometer',
      'bandage',
      'other',
    ];
    for (const f of allForms) {
      const rel = getGenericMedicineImageSrc(f);
      const abs = path.join(process.cwd(), 'public', rel);
      expect(fs.existsSync(abs)).toBe(true);
    }
  });
});
