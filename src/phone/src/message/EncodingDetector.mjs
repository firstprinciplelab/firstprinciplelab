'use strict';

const GSM_BASIC = new Set(`@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !\"#¤%&'()*+,-./0123456789:;<=>?¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà`.split(''));
const GSM_EXTENDED = new Set(['^', '{', '}', '\\', '[', '~', ']', '|', '€']);

export function detectEncoding(text) {
  let units = 0;
  for (const char of String(text || '')) {
    if (GSM_BASIC.has(char)) units += 1;
    else if (GSM_EXTENDED.has(char)) units += 2;
    else return { encoding: 'ucs-2', units: Array.from(String(text || '')).length };
  }
  return { encoding: 'gsm-7', units };
}

export default detectEncoding;
