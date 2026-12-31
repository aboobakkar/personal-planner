/** The choices in Settings. Amounts are stored in hundredths, whatever the currency; changing it converts nothing. */
export const CURRENCIES: Record<string, string> = {
  AED: "UAE dirham", AUD: "Australian dollar", BDT: "Bangladeshi taka", BHD: "Bahraini dinar", BRL: "Brazilian real", CAD: "Canadian dollar",
  CHF: "Swiss franc", CNY: "Chinese yuan", CZK: "Czech koruna", DKK: "Danish krone", EGP: "Egyptian pound", EUR: "Euro", GBP: "British pound",
  HKD: "Hong Kong dollar", IDR: "Indonesian rupiah", ILS: "Israeli shekel", INR: "Indian rupee", JPY: "Japanese yen", KES: "Kenyan shilling",
  KRW: "South Korean won", KWD: "Kuwaiti dinar", LKR: "Sri Lankan rupee", MXN: "Mexican peso", MYR: "Malaysian ringgit", NGN: "Nigerian naira",
  NOK: "Norwegian krone", NPR: "Nepalese rupee", NZD: "New Zealand dollar", OMR: "Omani rial", PHP: "Philippine peso", PKR: "Pakistani rupee",
  PLN: "Polish zloty", QAR: "Qatari riyal", SAR: "Saudi riyal", SEK: "Swedish krona", SGD: "Singapore dollar", THB: "Thai baht",
  TRY: "Turkish lira", USD: "US dollar", VND: "Vietnamese dong", ZAR: "South African rand",
};

export function formatMoney(hundredths: number, currency: string, options?: Intl.NumberFormatOptions) {
  // Rupees are grouped in lakhs and crores.
  return new Intl.NumberFormat(currency === "INR" ? "en-IN" : "en", { style: "currency", currency, ...options }).format(hundredths / 100);
}
