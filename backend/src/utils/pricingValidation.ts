type PricingIssueType =
  | 'negative_price'
  | 'exceeds_mrp'
  | 'missing_mrp'
  | 'missing_selling_price'
  | 'missing_both_prices';

export interface MedicinePricingValidationResult {
  isValid: boolean;
  issueType: PricingIssueType | null;
  reason: string | null;
  invalidMrp: boolean;
  invalidSellingPrice: boolean;
}

/**
 * Shared pricing validation rules for weekly review, bulk stock updates, and publication.
 * - Draft medicines (`isPublished === false`) are excluded from publication pricing validation.
 * - Out-of-stock medicines (`availableQuantity <= 0`) with missing prices do not block verification.
 * - Medicines available for sale (`availableQuantity > 0`) require valid MRP > 0 and sellingPrice > 0.
 * - Selling price cannot exceed MRP, and negative prices are always rejected.
 */
export function validateMedicinePricing(input: {
  isPublished?: boolean;
  mrpPaise: number;
  sellingPricePaise: number;
  availableQuantity: number;
}): MedicinePricingValidationResult {
  const { isPublished = true, mrpPaise, sellingPricePaise, availableQuantity } = input;

  if (!Number.isFinite(mrpPaise) || !Number.isFinite(sellingPricePaise)) {
    return {
      isValid: false,
      issueType: 'negative_price',
      reason: 'Enter valid numeric prices',
      invalidMrp: !Number.isFinite(mrpPaise),
      invalidSellingPrice: !Number.isFinite(sellingPricePaise),
    };
  }

  if (mrpPaise < 0 || sellingPricePaise < 0) {
    return {
      isValid: false,
      issueType: 'negative_price',
      reason: 'Price cannot be negative',
      invalidMrp: mrpPaise < 0,
      invalidSellingPrice: sellingPricePaise < 0,
    };
  }

  if (isPublished === false) {
    return {
      isValid: true,
      issueType: null,
      reason: null,
      invalidMrp: false,
      invalidSellingPrice: false,
    };
  }

  if (sellingPricePaise > mrpPaise) {
    return {
      isValid: false,
      issueType: 'exceeds_mrp',
      reason: 'Selling price cannot exceed MRP',
      invalidMrp: mrpPaise <= 0,
      invalidSellingPrice: true,
    };
  }

  if (availableQuantity > 0) {
    const missingMrp = mrpPaise <= 0;
    const missingSelling = sellingPricePaise <= 0;
    if (missingMrp && missingSelling) {
      return {
        isValid: false,
        issueType: 'missing_both_prices',
        reason: 'Missing MRP and selling price',
        invalidMrp: true,
        invalidSellingPrice: true,
      };
    }
    if (missingMrp) {
      return {
        isValid: false,
        issueType: 'missing_mrp',
        reason: 'Missing MRP',
        invalidMrp: true,
        invalidSellingPrice: false,
      };
    }
    if (missingSelling) {
      return {
        isValid: false,
        issueType: 'missing_selling_price',
        reason: 'Missing selling price',
        invalidMrp: false,
        invalidSellingPrice: true,
      };
    }
  }

  return {
    isValid: true,
    issueType: null,
    reason: null,
    invalidMrp: false,
    invalidSellingPrice: false,
  };
}

export function formatPriceIssuesSummary(count: number): string {
  return count === 1
    ? '1 medicine requires price correction.'
    : `${count} medicines require price correction.`;
}
