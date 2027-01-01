// 檢查碼與 CRC（逐位元計算，方便對照教科書）。

export function sum8(bytes) {
  let s = 0;
  for (const b of bytes) s = (s + b) & 0xff;
  return s;
}

export function xor8(bytes) {
  let s = 0;
  for (const b of bytes) s ^= b & 0xff;
  return s;
}

// 偶同位：資料中 1 的個數為奇數時，同位位元為 1。
export function parity8(byte) {
  let p = 0;
  for (let v = byte & 0xff; v; v >>= 1) p ^= v & 1;
  return p;
}

// CRC-8（多項式 0x07，初值 0，即 CRC-8/SMBUS）。
export function crc8(bytes) {
  let crc = 0;
  for (const b of bytes) {
    crc ^= b & 0xff;
    for (let i = 0; i < 8; i++) {
      crc = crc & 0x80 ? ((crc << 1) ^ 0x07) & 0xff : (crc << 1) & 0xff;
    }
  }
  return crc;
}

// CRC-16/CCITT-FALSE（多項式 0x1021，初值 0xFFFF）。
export function crc16ccitt(bytes) {
  let crc = 0xffff;
  for (const b of bytes) {
    crc ^= (b & 0xff) << 8;
    for (let i = 0; i < 8; i++) {
      crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
    }
  }
  return crc;
}

// CRC-32（IEEE 802.3，反射式，多項式 0xEDB88320）。
export function crc32(bytes) {
  let crc = 0xffffffff;
  for (const b of bytes) {
    crc ^= b & 0xff;
    for (let i = 0; i < 8; i++) {
      crc = crc & 1 ? (crc >>> 1) ^ 0xedb88320 : crc >>> 1;
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

export const hex = (v, digits = 2) =>
  "0x" + (v >>> 0).toString(16).toUpperCase().padStart(digits, "0");
