const CONTACT_PATTERN = /(1\d{10}|微信|vx|v信|qq\s*[:：]?\s*\d{5,}|https?:\/\/|@\w+)/i;
const CRISIS_PATTERN = /(自杀|轻生|不想活|结束生命|伤害自己|伤害他人)/;

export function inspectContent(text) {
  const value = String(text || '').trim();
  return {
    value,
    contactWarning: CONTACT_PATTERN.test(value),
    crisisWarning: CRISIS_PATTERN.test(value),
    valid: value.length >= 1 && value.length <= 200,
  };
}

export function validateText(text, { min = 1, max = 200 } = {}) {
  const value = String(text || '').trim();
  if (value.length < min) return `请至少写 ${min} 个字。`;
  if (value.length > max) return `最多可以写 ${max} 个字。`;
  return '';
}
