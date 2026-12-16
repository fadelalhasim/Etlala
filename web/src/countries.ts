/** A text in both languages. */
export interface Bi { ar: string; en: string }

/** Dial codes offered with the phone field, and the time zones that choose one for the visitor. */
export const COUNTRIES: { code: string; name: Bi; zones: string[] }[] = [
  { code: '970', name: { ar: 'فلسطين', en: 'Palestine' }, zones: ['Asia/Gaza', 'Asia/Hebron'] },
  { code: '972', name: { ar: 'القدس والداخل', en: 'Jerusalem and the 48 areas' }, zones: [] },
  { code: '962', name: { ar: 'الأردن', en: 'Jordan' }, zones: ['Asia/Amman'] },
  { code: '20', name: { ar: 'مصر', en: 'Egypt' }, zones: ['Africa/Cairo'] },
  { code: '966', name: { ar: 'السعودية', en: 'Saudi Arabia' }, zones: ['Asia/Riyadh'] },
  { code: '971', name: { ar: 'الإمارات', en: 'United Arab Emirates' }, zones: ['Asia/Dubai'] },
  { code: '974', name: { ar: 'قطر', en: 'Qatar' }, zones: ['Asia/Qatar'] },
  { code: '965', name: { ar: 'الكويت', en: 'Kuwait' }, zones: ['Asia/Kuwait'] },
  { code: '973', name: { ar: 'البحرين', en: 'Bahrain' }, zones: ['Asia/Bahrain'] },
  { code: '968', name: { ar: 'عُمان', en: 'Oman' }, zones: ['Asia/Muscat'] },
  { code: '961', name: { ar: 'لبنان', en: 'Lebanon' }, zones: ['Asia/Beirut'] },
  { code: '963', name: { ar: 'سوريا', en: 'Syria' }, zones: ['Asia/Damascus'] },
  { code: '964', name: { ar: 'العراق', en: 'Iraq' }, zones: ['Asia/Baghdad'] },
  { code: '967', name: { ar: 'اليمن', en: 'Yemen' }, zones: ['Asia/Aden'] },
  { code: '249', name: { ar: 'السودان', en: 'Sudan' }, zones: ['Africa/Khartoum'] },
  { code: '218', name: { ar: 'ليبيا', en: 'Libya' }, zones: ['Africa/Tripoli'] },
  { code: '216', name: { ar: 'تونس', en: 'Tunisia' }, zones: ['Africa/Tunis'] },
  { code: '213', name: { ar: 'الجزائر', en: 'Algeria' }, zones: ['Africa/Algiers'] },
  { code: '212', name: { ar: 'المغرب', en: 'Morocco' }, zones: ['Africa/Casablanca'] },
];

/** The visitor's country by the clock of their device. Nothing is looked up or sent. */
export function hereCode(zone = Intl.DateTimeFormat().resolvedOptions().timeZone) {
  return (COUNTRIES.find((country) => country.zones.includes(zone)) ?? COUNTRIES[0]).code;
}

/** A number the shop can call or message from anywhere. One typed with its own country code is kept. */
export function fullNumber(typed: string, code: string) {
  const text = typed.replace(/[^+\d]/g, '');
  if (text.startsWith('+')) return `+${text.replace(/\+/g, '')}`;
  if (text.startsWith('00')) return `+${text.slice(2)}`;
  const digits = text.replace(/\+/g, '');
  // Typed with the country code but without the plus sign.
  if (digits.startsWith(code) && digits.length >= code.length + 8) return `+${digits}`;
  return `+${code}${digits.replace(/^0/, '')}`;
}
