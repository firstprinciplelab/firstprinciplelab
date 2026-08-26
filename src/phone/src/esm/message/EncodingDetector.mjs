
'use strict';

const GSM_BASIC = new Set(Array.from('@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !"#¤%&\'()*+,-./0123456789:;<=>?¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà'));
const GSM_EXTENSION = new Set(['^', '{', '}', '\\', '[', '~', ']', '|', '€']);

export class EncodingDetector {
  static detect(text) {
    const value = String(text ?? '');
    let septets = 0;
    for (const character of value) {
      if (GSM_BASIC.has(character)) septets += 1;
      else if (GSM_EXTENSION.has(character)) septets += 2;
      else return { encoding: 'ucs2', unicode: true, units: value.length };
    }
    return { encoding: 'gsm7', unicode: false, units: septets };
  }
}

export default EncodingDetector;
