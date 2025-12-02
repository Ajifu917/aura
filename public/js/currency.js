// Currency Formatter for Aura
// Supports multiple currencies based on language selection

const CurrencyFormatter = {
  // Format number as currency based on current language
  format(amount, language = null) {
    const lang = language || localStorage.getItem('language') || 'en';
    
    if (lang === 'id') {
      // Indonesian Rupiah
      return new Intl.NumberFormat('id-ID', {
        style: 'currency',
        currency: 'IDR',
        minimumFractionDigits: 0,
        maximumFractionDigits: 0
      }).format(amount);
    } else {
      // English - USD
      return new Intl.NumberFormat('en-US', {
        style: 'currency',
        currency: 'USD',
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
      }).format(amount);
    }
  },

  // Get currency symbol
  getSymbol(language = null) {
    const lang = language || localStorage.getItem('language') || 'en';
    return lang === 'id' ? 'Rp' : '$';
  },

  // Get currency code
  getCode(language = null) {
    const lang = language || localStorage.getItem('language') || 'en';
    return lang === 'id' ? 'IDR' : 'USD';
  },

  // Parse formatted currency back to number
  parse(formattedValue) {
    // Remove all non-digit characters except decimal point
    return parseFloat(formattedValue.replace(/[^\d.,]/g, '').replace(/,/g, ''));
  },

  // Format number with thousands separator
  formatNumber(amount, language = null) {
    const lang = language || localStorage.getItem('language') || 'en';
    
    if (lang === 'id') {
      // Indonesian uses period for thousands, comma for decimals
      return new Intl.NumberFormat('id-ID', {
        minimumFractionDigits: 0,
        maximumFractionDigits: 0
      }).format(amount);
    } else {
      // English uses comma for thousands, period for decimals
      return new Intl.NumberFormat('en-US', {
        minimumFractionDigits: 0,
        maximumFractionDigits: 0
      }).format(amount);
    }
  }
};

// Export for use
if (typeof module !== 'undefined' && module.exports) {
  module.exports = CurrencyFormatter;
}
