/**
 * QZSS L1S 250-bit frame builder, CRC-24Q calculator, and NMEA $QZQSM formatter.
 */

export const PREAMBLES = [
  { code: 0x53, label: 'Preamble A (0x53 / 01010011)' },
  { code: 0x9a, label: 'Preamble B (0x9A / 10011010)' },
  { code: 0xc6, label: 'Preamble C (0xC6 / 11000110)' },
];

export const SATELLITE_IDS = [
  { id: 55, label: '55 (PRN 183 / QZS-1R)' },
  { id: 56, label: '56 (PRN 184 / QZS-2)' },
  { id: 57, label: '57 (PRN 185 / QZS-3)' },
  { id: 58, label: '58 (PRN 186 / QZS-4)' },
  { id: 59, label: '59 (PRN 187 / QZS-6)' },
  { id: 60, label: '60 (PRN 188 / QZS-5)' },
  { id: 61, label: '61 (PRN 189 / QZS-7)' },
];

/**
 * Compute 24-bit CRC-24Q over the first 226 bits of an L1S message.
 * Polynomial: 0x1864CFB (MSB first, initial value 0).
 * @param {Uint8Array} bytes - 32-byte buffer containing bits 0..225
 * @returns {number} 24-bit unsigned integer
 */
export function computeCrc24q(bytes) {
  let crc = 0;
  let remaining = 226;
  for (let i = 0; i < 29; i++) {
    const byte = i === 28 ? (bytes[28] & 0xc0) : bytes[i];
    crc ^= byte << 16;
    for (let b = 0; b < 8; b++) {
      crc <<= 1;
      if (crc & 0x1000000) {
        crc ^= 0x1864cfb;
      }
      remaining -= 1;
      if (remaining === 0) break;
    }
  }
  return crc & 0xffffff;
}

/**
 * Compute standard NMEA 0183 XOR checksum (excludes leading '$' and trailing '*').
 * @param {string} sentenceWithoutDollar
 * @returns {string} 2-char uppercase hex
 */
export function computeNmeaChecksum(sentenceWithoutDollar) {
  let sum = 0;
  for (let i = 0; i < sentenceWithoutDollar.length; i++) {
    sum ^= sentenceWithoutDollar.charCodeAt(i);
  }
  return sum.toString(16).toUpperCase().padStart(2, '0');
}

export class L1sFrameBuilder {
  constructor() {
    this.bytes = new Uint8Array(32); // 256 bits; bits 250..255 stay 0
    this.fields = [];
  }

  /**
   * Write an unsigned integer (Number or BigInt) into [offset, offset + length).
   */
  write(offset, length, value, meta = null) {
    if (length <= 0) return;
    const bigVal = typeof value === 'bigint' ? value : BigInt(Math.max(0, Math.trunc(Number(value) || 0)));
    const mask = (1n << BigInt(length)) - 1n;
    const clamped = bigVal & mask;

    for (let i = 0; i < length; i++) {
      const bitIndex = offset + i;
      const shift = BigInt(length - 1 - i);
      const bit = Number((clamped >> shift) & 1n);
      const byteIdx = bitIndex >> 3;
      const bitInByte = 7 - (bitIndex & 7);
      if (bit) {
        this.bytes[byteIdx] |= 1 << bitInByte;
      } else {
        this.bytes[byteIdx] &= ~(1 << bitInByte);
      }
    }

    if (meta) {
      this.fields.push({
        name: meta.name,
        label: meta.label || meta.name,
        group: meta.group || 'payload',
        start: offset,
        length,
        end: offset + length - 1,
        value: clamped,
        binary: clamped.toString(2).padStart(length, '0'),
        display: meta.display !== undefined ? String(meta.display) : clamped.toString(10),
      });
    }
  }

  /**
   * Extract an unsigned BigInt from [offset, offset + length).
   */
  read(offset, length) {
    let acc = 0n;
    for (let i = 0; i < length; i++) {
      const bitIndex = offset + i;
      const byteIdx = bitIndex >> 3;
      const bitInByte = 7 - (bitIndex & 7);
      const bit = (this.bytes[byteIdx] >> bitInByte) & 1;
      acc = (acc << 1n) | BigInt(bit);
    }
    return acc;
  }

  /**
   * Compute CRC-24Q over bits 0..225, write it to bits 226..249, and format all outputs.
   * @param {number} satelliteId - 2-digit NMEA satellite ID (default 55 = PRN 183)
   */
  finalize(satelliteId = 55) {
    const crc = computeCrc24q(this.bytes);
    const crcHex = crc.toString(16).toUpperCase().padStart(6, '0');
    this.write(226, 24, crc, {
      name: 'CRC-24Q',
      label: 'CRC-24Q チェックサム',
      group: 'crc',
      display: `0x${crcHex}`,
    });

    const hexBytes = [];
    for (let i = 0; i < 32; i++) {
      hexBytes.push(this.bytes[i].toString(16).toUpperCase().padStart(2, '0'));
    }
    const hex64 = hexBytes.join('');
    const hexSpaced = hexBytes.join(' ');
    const hex63 = hex64.slice(0, 63);

    let binary250 = '';
    for (let i = 0; i < 250; i++) {
      const bit = (this.bytes[i >> 3] >> (7 - (i & 7))) & 1;
      binary250 += bit ? '1' : '0';
    }

    const satStr = String(Math.max(0, Math.min(99, Math.trunc(Number(satelliteId) || 55)))).padStart(2, '0');
    const body = `QZQSM,${satStr},${hex63}`;
    const nmeaChecksum = computeNmeaChecksum(body);
    const nmea = `$${body}*${nmeaChecksum}`;

    const sortedFields = [...this.fields].sort((a, b) => a.start - b.start);

    return {
      bytes: new Uint8Array(this.bytes),
      hex63,
      hex64,
      hexSpaced,
      binary250,
      crc,
      crcHex,
      nmea,
      nmeaChecksum,
      satelliteId: satStr,
      fields: sortedFields,
    };
  }
}
