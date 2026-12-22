export function formatPhone(v) {
  let s = v.replace(/[^\d+]/g, ''); if (!s) return '';
  const intl = s[0] === '+'; let d = s.replace(/\D/g, '');
  if (!intl && d[0] === '8') d = '7' + d.slice(1);
  if (!intl && d[0] === '9') d = '7' + d;
  if (!d) return '+';
  if (d[0] !== '7') return '+' + d.slice(0, 15);
  d = d.slice(0, 11);
  let o = '+7'; if (d.length > 1) o += ' ' + d.slice(1, 4); if (d.length > 4) o += ' ' + d.slice(4, 7); if (d.length > 7) o += '-' + d.slice(7, 9); if (d.length > 9) o += '-' + d.slice(9, 11);
  return o;
}
export const phoneOk = (v) => { const d = v.replace(/\D/g, ''); return d[0] === '7' ? /^7[3-9]\d{9}$/.test(d) : d.length >= 10 && d.length <= 15; };
