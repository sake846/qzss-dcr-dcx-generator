/**
 * QZSS DCX (Message Type 44 / IS-QZSS-DCX / CAMF) bit-level encoder.
 * Supports J-Alert, L-Alert, Local Government (自治体情報), Outside Japan, and Null Message.
 */
import { L1sFrameBuilder } from './bitstream.js?v=20261217-7';

function lookupLabel(pairs, code, fallback = '') {
  if (!pairs) return fallback || String(code);
  const found = pairs.find(([k]) => k === Number(code));
  return found ? found[1] : (fallback || `Code ${code}`);
}

/**
 * Convert semi-axis length in km to 5-bit CAMF factor (0..31).
 */
export function kmToSemiAxisCode(km) {
  const meters = Math.max(216.2, Math.min(2500000, Number(km) * 1000));
  const minLog = Math.log10(216.2);
  const maxLog = Math.log10(2500000);
  const ratio = (Math.log10(meters) - minLog) / (maxLog - minLog);
  return Math.max(0, Math.min(31, Math.round(ratio * 31)));
}

/**
 * Convert 5-bit CAMF factor (0..31) back to km for display.
 */
export function semiAxisCodeToKm(code) {
  const c = Math.max(0, Math.min(31, Number(code) || 0));
  const minLog = Math.log10(216.2);
  const maxLog = Math.log10(2500000);
  return Math.pow(10, minLog + (c * (maxLog - minLog)) / 31) / 1000;
}

export function encodeCamfLat(lat) {
  const clamped = Math.max(-90, Math.min(90, Number(lat) || 0));
  return Math.max(0, Math.min(0xffff, Math.round(((clamped + 90) / 180) * 0xffff)));
}

export function encodeCamfLon(lon) {
  const clamped = Math.max(-180, Math.min(180, Number(lon) || 0));
  return Math.max(0, Math.min(0x1ffff, Math.round(((clamped + 180) / 360) * 0x1ffff)));
}

export function encodeCamfAzimuth(deg) {
  const clamped = Math.max(-90, Math.min(87.1875, Number(deg) || 0));
  return Math.max(0, Math.min(63, Math.round(((clamped + 90) / 180) * 64)));
}

export function encodeEx3Lat(lat) {
  const clamped = Math.max(-90, Math.min(90, Number(lat) || 0));
  return Math.max(0, Math.min(0x1ffff, Math.round(((clamped + 90) / 180) * 0x1ffff)));
}

export function encodeEx4Lon(lon) {
  // Ex4 longitude covers [45, 225] degrees (Japan / Asia-Pacific)
  const clamped = Math.max(45, Math.min(225, Number(lon) || 135));
  return Math.max(0, Math.min(0x1ffff, Math.round(((clamped - 45) / 180) * 0x1ffff)));
}

export function encodeEx7Azimuth(deg) {
  const clamped = Math.max(-90, Math.min(88.59375, Number(deg) || 0));
  return Math.max(0, Math.min(127, Math.round(((clamped + 90) / 180) * 128)));
}

/**
 * Encode a DCX (MT=44) configuration into a complete 250-bit L1S frame.
 * @param {object} state - DCX form state
 * @param {object} tables - Loaded data/dcx-tables.json
 * @param {object} [options] - Optional settings ({ useJst })
 */
export function encodeDcx(state, tables, options = {}) {
  const frame = new L1sFrameBuilder();
  const useJst = Boolean(options.useJst);

  const preamble = Number(state.preamble ?? 0x53);
  const mode = state.mode || 'j_alert'; // 'j_alert' | 'l_alert' | 'local_gov' | 'outside_japan' | 'null_msg'
  const sdmt = state.sdmt ? 1 : 0;
  const sdm = Math.max(0, Math.min(0x1ff, Number(state.sdm ?? 0)));

  frame.write(0, 8, preamble, {
    name: 'PAB',
    label: 'プリアンブル',
    group: 'header',
    display: `0x${preamble.toString(16).toUpperCase().padStart(2, '0')}`,
  });
  frame.write(8, 6, 44, {
    name: 'MT',
    label: 'メッセージタイプ',
    group: 'header',
    display: '44 (DCX / 拡張災危通報)',
  });
  frame.write(14, 1, sdmt, {
    name: 'SDMT',
    label: '衛星指定マスク種別',
    group: 'header',
    display: sdmt === 0 ? '0: 日本国内/国外向け区分' : '1: MT44送信状態',
  });
  frame.write(15, 9, sdm, {
    name: 'SDM',
    label: '衛星指定マスク (9衛星)',
    group: 'header',
    display: `0b${sdm.toString(2).padStart(9, '0')}`,
  });

  if (mode === 'null_msg') {
    // Null Message: A2 = 111 (Japan), all other CAMF/Ex/Vn fields = 0
    frame.write(26, 9, 111, {
      name: 'A2',
      label: '国・地域コード (Null Message)',
      group: 'camf',
      display: '111: Japan (Nullメッセージ)',
    });
    frame.write(214, 6, 0, {
      name: 'Vn',
      label: 'バージョン番号',
      group: 'header',
      display: '0 (Nullメッセージ)',
    });
    return frame.finalize(state.satelliteId ?? 55);
  }

  // Determine A2 & A3 based on mode
  let a2 = Number(state.a2 ?? 111);
  let a3 = Number(state.a3 ?? 2);
  if (mode === 'j_alert') {
    a2 = 111;
    a3 = (a3 === 2 || a3 === 3) ? a3 : 2;
  } else if (mode === 'l_alert') {
    a2 = 111;
    a3 = 1;
  } else if (mode === 'local_gov') {
    a2 = 111;
    a3 = 4;
  } else if (mode === 'outside_japan') {
    if (a2 === 111) a2 = 10; // Australia default if Japan was selected
  }

  const a1 = Number(state.a1 ?? 0);
  const a4 = Number(state.a4 ?? 36);
  const a5 = Number(state.a5 ?? 2);
  const a6 = Number(state.a6 ?? 0);
  const rawA7 = Math.max(0, Math.min(10080, Number(state.a7 ?? 0)));
  const a7 = (useJst && rawA7 >= 1 && rawA7 <= 10080)
    ? ((rawA7 - 1 - 540 + 10080) % 10080) + 1
    : rawA7;
  const a8 = Number(state.a8 ?? 1);
  const a9 = Number(state.a9 ?? (a2 === 111 ? 1 : 0));
  const a10 = Math.max(0, Math.min(7, Number(state.a10 ?? 0)));

  let a11 = 0;
  let a11Display = '';
  if (a9 === 1 && a2 === 111) {
    a11 = Math.max(0, Math.min(1023, Number(state.a11Ja ?? 1)));
    a11Display = `${a11}: ${lookupLabel(tables.a11_ja, a11)}`;
  } else {
    const listA = Math.max(0, Math.min(31, Number(state.a11IntlA ?? 1)));
    const listB = Math.max(0, Math.min(31, Number(state.a11IntlB ?? 0)));
    a11 = (listA << 5) | listB;
    a11Display = `A=${listA} (${lookupLabel(tables.a11_intl_a, listA)}) / B=${listB} (${lookupLabel(tables.a11_intl_b, listB)})`;
  }

  const a3Table = tables.a3_map?.[String(a2)];

  frame.write(24, 2, a1, { name: 'A1', label: 'メッセージ種別', group: 'camf', display: `${a1}: ${lookupLabel(tables.a1, a1)}` });
  frame.write(26, 9, a2, { name: 'A2', label: '国・地域', group: 'camf', display: `${a2}: ${lookupLabel(tables.a2, a2)}` });
  frame.write(35, 5, a3, { name: 'A3', label: '配信機関ID', group: 'camf', display: `${a3}: ${lookupLabel(a3Table, a3)}` });
  frame.write(40, 7, a4, { name: 'A4', label: '災害カテゴリ・種別', group: 'camf', display: `${a4}: ${lookupLabel(tables.a4, a4)}` });
  frame.write(47, 2, a5, { name: 'A5', label: '深刻度 (Severity)', group: 'camf', display: `${a5}: ${lookupLabel(tables.a5, a5)}` });
  frame.write(49, 1, a6, { name: 'A6', label: '発生週 (Onset Week)', group: 'camf', display: `${a6}: ${lookupLabel(tables.a6, a6)}` });
  frame.write(50, 14, a7, {
    name: 'A7',
    label: '発生時刻 (週内経過分)',
    group: 'camf',
    display: a7 === 0 ? '0 (未使用 / NOT USED)' : `${a7}分 (月曜00:00 UTC起点)`,
  });
  frame.write(64, 2, a8, { name: 'A8', label: '継続時間 (Duration)', group: 'camf', display: `${a8}: ${lookupLabel(tables.a8, a8)}` });
  frame.write(66, 1, a9, { name: 'A9', label: 'ライブラリ種別', group: 'camf', display: `${a9}: ${lookupLabel(tables.a9, a9)}` });
  frame.write(67, 3, a10, { name: 'A10', label: 'ライブラリバージョン', group: 'camf', display: `${a10}: ${lookupLabel(tables.a10, a10)}` });
  frame.write(70, 10, a11, { name: 'A11', label: '避難行動指示', group: 'camf', display: a11Display });

  // Main ellipse (A12..A16) — used in L-Alert (optional), Local Gov, Outside Japan; ignored in J-Alert
  const useMainEllipse =
    mode === 'outside_japan' ||
    mode === 'local_gov' ||
    (mode === 'l_alert' && Boolean(state.lAlertUseEllipse));

  if (useMainEllipse) {
    const el = state.ellipse || {};
    const a12 = encodeCamfLat(el.lat ?? 35.6812);
    const a13 = encodeCamfLon(el.lon ?? 139.7671);
    const a14 = kmToSemiAxisCode(el.semiMajorKm ?? 10);
    const a15 = kmToSemiAxisCode(el.semiMinorKm ?? 5);
    const a16 = encodeCamfAzimuth(el.azimuth ?? 0);

    frame.write(80, 16, a12, { name: 'A12', label: '主楕円 中心緯度', group: 'geo', display: `${Number(el.lat ?? 35.6812).toFixed(4)}° (code ${a12})` });
    frame.write(96, 17, a13, { name: 'A13', label: '主楕円 中心経度', group: 'geo', display: `${Number(el.lon ?? 139.7671).toFixed(4)}° (code ${a13})` });
    frame.write(113, 5, a14, { name: 'A14', label: '主楕円 長半径', group: 'geo', display: `${semiAxisCodeToKm(a14).toFixed(2)} km (code ${a14})` });
    frame.write(118, 5, a15, { name: 'A15', label: '主楕円 短半径', group: 'geo', display: `${semiAxisCodeToKm(a15).toFixed(2)} km (code ${a15})` });
    frame.write(123, 6, a16, { name: 'A16', label: '主楕円 方位角', group: 'geo', display: `${(-90 + (180 / 64) * a16).toFixed(1)}° (code ${a16})` });
  }

  // Specific settings (A17..A18) — ignored in J-Alert
  if (mode !== 'j_alert') {
    const a17 = Number(state.a17 ?? 0);
    frame.write(129, 2, a17, { name: 'A17', label: '詳細設定種別', group: 'camf', display: `${a17}: ${lookupLabel(tables.a17, a17)}` });
    const a18Raw = Math.max(0, Math.min(0x7fff, Number(state.a18Raw ?? 0)));
    frame.write(131, 15, a18Raw, { name: 'A18', label: '詳細設定値 (15bit)', group: 'camf', display: `0x${a18Raw.toString(16).toUpperCase().padStart(4, '0')} (${a18Raw})` });
  }

  // Extended Message (bits 146..213)
  if (mode === 'j_alert') {
    const ex8 = state.jAlertListType === 'city' ? 1 : 0;
    frame.write(146, 1, ex8, {
      name: 'Ex8',
      label: '対象地域リスト種別',
      group: 'geo',
      display: ex8 === 0 ? '0: 都道府県ビットマスク' : '1: 市町村コード (最大4件)',
    });

    if (ex8 === 0) {
      const selectedBits = (state.jAlertPrefectures || []).map(Number);
      let prefMask = 0n;
      for (const bit of selectedBits) {
        if (bit >= 0 && bit < 47) {
          prefMask |= 1n << BigInt(bit);
        }
      }
      const ex9 = prefMask << 17n;
      const prefNames = selectedBits
        .map((b) => tables.ex9_prefs?.find(([bit]) => bit === b)?.[1])
        .filter(Boolean);
      frame.write(147, 64, ex9, {
        name: 'Ex9',
        label: '対象都道府県 (64bit)',
        group: 'geo',
        display: prefNames.length ? `${prefNames.length}件: ${prefNames.slice(0, 4).join('、')}${prefNames.length > 4 ? ' ほか' : ''}` : '選択なし',
      });
    } else {
      const cities = (state.jAlertCities || []).filter((c) => Number(c) > 0).slice(0, 4);
      for (let i = 0; i < 4; i++) {
        const code = Number(cities[i] || 0);
        frame.write(147 + i * 16, 16, code, {
          name: `Ex9_${i + 1}`,
          label: `対象市町村 ${i + 1}`,
          group: 'geo',
          display: code ? `${code}: ${lookupLabel(tables.ex1_ja, code)}` : '未使用 (0)',
        });
      }
    }
  } else if (mode === 'l_alert') {
    if (!useMainEllipse) {
      const ex1 = Number(state.ex1 ?? 13101);
      frame.write(146, 16, ex1, {
        name: 'Ex1',
        label: '対象地域コード (L-Alert)',
        group: 'geo',
        display: `${ex1}: ${lookupLabel(tables.ex1_ja, ex1)}`,
      });
    }
  } else if (mode === 'local_gov') {
    const ex1 = Number(state.ex1 ?? 13101);
    frame.write(146, 16, ex1, {
      name: 'Ex1',
      label: '対象地域コード (自治体)',
      group: 'geo',
      display: `${ex1}: ${lookupLabel(tables.ex1_ja, ex1)}`,
    });

    if (state.localGovUseAdditionalEllipse) {
      const add = state.additionalEllipse || {};
      const ex2 = Number(add.evacuateDirection ?? 1);
      const ex3 = encodeEx3Lat(add.lat ?? 35.6895);
      const ex4 = encodeEx4Lon(add.lon ?? 139.6917);
      const ex5 = kmToSemiAxisCode(add.semiMajorKm ?? 3);
      const ex6 = kmToSemiAxisCode(add.semiMinorKm ?? 2);
      const ex7 = encodeEx7Azimuth(add.azimuth ?? 0);

      frame.write(162, 1, ex2, { name: 'Ex2', label: '避難方向種別', group: 'geo', display: `${ex2}: ${lookupLabel(tables.ex2, ex2)}` });
      frame.write(163, 17, ex3, { name: 'Ex3', label: '追加楕円 中心緯度', group: 'geo', display: `${Number(add.lat ?? 35.6895).toFixed(4)}°` });
      frame.write(180, 17, ex4, { name: 'Ex4', label: '追加楕円 中心経度', group: 'geo', display: `${Number(add.lon ?? 139.6917).toFixed(4)}°` });
      frame.write(197, 5, ex5, { name: 'Ex5', label: '追加楕円 長半径', group: 'geo', display: `${semiAxisCodeToKm(ex5).toFixed(2)} km` });
      frame.write(202, 5, ex6, { name: 'Ex6', label: '追加楕円 短半径', group: 'geo', display: `${semiAxisCodeToKm(ex6).toFixed(2)} km` });
      frame.write(207, 7, ex7, { name: 'Ex7', label: '追加楕円 方位角', group: 'geo', display: `${(-90 + (180 / 128) * ex7).toFixed(1)}°` });
    }
  }

  // Version (Vn = 1 at bit 214..219)
  frame.write(214, 6, 1, {
    name: 'Vn',
    label: 'バージョン番号',
    group: 'header',
    display: '1 (IS-QZSS-DCX)',
  });

  return frame.finalize(state.satelliteId ?? 55);
}
