/**
 * QZSS DCR (Message Type 43 / IS-QZSS-DCR) bit-level encoder.
 * Supports all 12 JMA disaster categories (Dc = 1..6, 8..12, 14).
 */
import { L1sFrameBuilder } from './bitstream.js?v=20261217-2';

function lookupLabel(pairs, code, fallback = '') {
  if (!pairs) return fallback || String(code);
  const found = pairs.find(([k]) => k === Number(code));
  return found ? found[1] : (fallback || `Code ${code}`);
}

function convertReportTimeToUtc(rt, useJst) {
  const mo = Math.max(1, Math.min(12, Number(rt?.month ?? 1)));
  const d = Math.max(1, Math.min(31, Number(rt?.day ?? 1)));
  const h = Math.max(0, Math.min(23, Number(rt?.hour ?? 0)));
  const m = Math.max(0, Math.min(59, Number(rt?.minute ?? 0)));
  if (!useJst) return { month: mo, day: d, hour: h, minute: m };

  const year = new Date().getUTCFullYear();
  const utc = new Date(Date.UTC(year, mo - 1, d, h, m) - 9 * 3600 * 1000);
  return {
    month: utc.getUTCMonth() + 1,
    day: utc.getUTCDate(),
    hour: utc.getUTCHours(),
    minute: utc.getUTCMinutes(),
  };
}

function convertDhmToUtc(dhm, baseMonth, useJst) {
  const day = Math.max(0, Math.min(31, Number(dhm?.day ?? 1)));
  const hour = Math.max(0, Math.min(31, Number(dhm?.hour ?? 0)));
  const minute = Math.max(0, Math.min(63, Number(dhm?.minute ?? 0)));
  if (!useJst || day < 1 || day > 31 || hour > 23 || minute > 59) {
    return { day, hour, minute };
  }
  const year = new Date().getUTCFullYear();
  const utc = new Date(Date.UTC(year, baseMonth - 1, day, hour, minute) - 9 * 3600 * 1000);
  return {
    day: utc.getUTCDate(),
    hour: utc.getUTCHours(),
    minute: utc.getUTCMinutes(),
  };
}

function convertArrivalToUtc(entry, useJst) {
  let dayOffset = entry.dayOffset ? 1 : 0;
  let hour = Math.max(0, Math.min(31, Number(entry.hour ?? 0)));
  const minute = Math.max(0, Math.min(63, Number(entry.minute ?? 0)));
  if (!useJst || hour > 23 || minute > 59) {
    return { dayOffset, hour, minute };
  }
  const totalMin = dayOffset * 1440 + hour * 60 + minute - 540;
  if (totalMin < 0) {
    dayOffset = 0;
    hour = Math.floor((totalMin + 1440) / 60);
  } else {
    dayOffset = totalMin >= 1440 ? 1 : 0;
    hour = Math.floor((totalMin % 1440) / 60);
  }
  return { dayOffset, hour, minute };
}

function writeDayHourMin(frame, offset, dhm, namePrefix, labelPrefix, tzOpts = {}) {
  const { day, hour, minute } = convertDhmToUtc(dhm, tzOpts.baseMonth ?? 1, tzOpts.useJst ?? false);
  const display = `${String(day).padStart(2, '0')}日 ${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')} UTC`;
  frame.write(offset, 5, day, { name: `${namePrefix}_D`, label: `${labelPrefix} (日)`, group: 'payload', display: `${day}日` });
  frame.write(offset + 5, 5, hour, { name: `${namePrefix}_H`, label: `${labelPrefix} (時)`, group: 'payload', display: `${hour}時` });
  frame.write(offset + 10, 6, minute, { name: `${namePrefix}_M`, label: `${labelPrefix} (分)`, group: 'payload', display });
}

function writeLatLon(frame, offset, coords, labelPrefix) {
  const latDeg = Number(coords?.lat ?? 35.6812);
  const lonDeg = Number(coords?.lon ?? 139.7671);

  const latNs = latDeg < 0 ? 1 : 0; // 0: North, 1: South
  const absLat = Math.min(90, Math.abs(latDeg));
  const latD = Math.floor(absLat);
  const latMFloat = (absLat - latD) * 60;
  const latM = Math.floor(latMFloat);
  const latS = Math.min(59, Math.round((latMFloat - latM) * 60));

  const lonEw = lonDeg < 0 ? 1 : 0; // 0: East, 1: West
  const absLon = Math.min(180, Math.abs(lonDeg));
  const lonD = Math.floor(absLon);
  const lonMFloat = (absLon - lonD) * 60;
  const lonM = Math.floor(lonMFloat);
  const lonS = Math.min(59, Math.round((lonMFloat - lonM) * 60));

  frame.write(offset, 1, latNs, { name: 'Lat_NS', label: `${labelPrefix} 緯度(N/S)`, group: 'geo', display: latNs ? '南緯(S)' : '北緯(N)' });
  frame.write(offset + 1, 7, latD, { name: 'Lat_D', label: `${labelPrefix} 緯度(度)`, group: 'geo', display: `${latD}°` });
  frame.write(offset + 8, 6, latM, { name: 'Lat_M', label: `${labelPrefix} 緯度(分)`, group: 'geo', display: `${latM}'` });
  frame.write(offset + 14, 6, latS, { name: 'Lat_S', label: `${labelPrefix} 緯度(秒)`, group: 'geo', display: `${latS}"` });

  frame.write(offset + 20, 1, lonEw, { name: 'Lon_EW', label: `${labelPrefix} 経度(E/W)`, group: 'geo', display: lonEw ? '西経(W)' : '東経(E)' });
  frame.write(offset + 21, 8, lonD, { name: 'Lon_D', label: `${labelPrefix} 経度(度)`, group: 'geo', display: `${lonD}°` });
  frame.write(offset + 29, 6, lonM, { name: 'Lon_M', label: `${labelPrefix} 経度(分)`, group: 'geo', display: `${lonM}'` });
  frame.write(offset + 35, 6, lonS, { name: 'Lon_S', label: `${labelPrefix} 経度(秒)`, group: 'geo', display: `${lonS}"` });
}

function writeNotifications(frame, offset, notifications, tables) {
  const list = (notifications || []).filter((c) => Number(c) > 0).slice(0, 3);
  for (let i = 0; i < 3; i++) {
    const code = Number(list[i] || 0);
    frame.write(offset + i * 9, 9, code, {
      name: `Co${i + 1}`,
      label: `防災気象情報付加情報 ${i + 1}`,
      group: 'payload',
      display: code ? `${code}: ${lookupLabel(tables.notification, code)}` : 'なし (0)',
    });
  }
}

/**
 * Encode a DCR (MT=43) configuration into a complete 250-bit L1S frame.
 * @param {object} state - DCR form state
 * @param {object} tables - Loaded data/dcr-tables.json
 * @param {object} [options] - Optional settings ({ useJst })
 */
export function encodeDcr(state, tables, options = {}) {
  const frame = new L1sFrameBuilder();
  const useJst = Boolean(options.useJst);

  const preamble = Number(state.preamble ?? 0x53);
  const rc = Number(state.rc ?? 7);
  const dc = Number(state.dc ?? 1);
  const it = Number(state.it ?? 0);
  const inputMonth = Math.max(1, Math.min(12, Number(state.reportTime?.month ?? 1)));
  const { month: atMo, day: atD, hour: atH, minute: atMi } = convertReportTimeToUtc(state.reportTime, useJst);
  const tzOpts = { baseMonth: inputMonth, useJst };

  // Header
  frame.write(0, 8, preamble, {
    name: 'PAB',
    label: 'プリアンブル',
    group: 'header',
    display: `0x${preamble.toString(16).toUpperCase().padStart(2, '0')}`,
  });
  frame.write(8, 6, 43, {
    name: 'MT',
    label: 'メッセージタイプ',
    group: 'header',
    display: '43 (DCR / 気象庁災危通報)',
  });
  frame.write(14, 3, rc, {
    name: 'Rc',
    label: '通報区分',
    group: 'header',
    display: `${rc}: ${lookupLabel(tables.report_classification, rc)}`,
  });
  frame.write(17, 4, dc, {
    name: 'Dc',
    label: '災害種別',
    group: 'header',
    display: `${dc}: ${lookupLabel(tables.disaster_category, dc)}`,
  });
  frame.write(21, 4, atMo, { name: 'At_Mo', label: '発表時刻 (月)', group: 'header', display: `${atMo}月` });
  frame.write(25, 5, atD, { name: 'At_D', label: '発表時刻 (日)', group: 'header', display: `${atD}日` });
  frame.write(30, 5, atH, { name: 'At_H', label: '発表時刻 (時)', group: 'header', display: `${atH}時` });
  frame.write(35, 6, atMi, { name: 'At_Mi', label: '発表時刻 (分)', group: 'header', display: `${atMi}分 (UTC)` });
  frame.write(41, 2, it, {
    name: 'It',
    label: '情報タイプ',
    group: 'header',
    display: `${it}: ${lookupLabel(tables.information_type, it)}`,
  });

  // Disaster-specific payload
  if (dc === 1) {
    // Earthquake Early Warning
    const eew = state.eew || {};
    const lgll = Number(eew.longPeriodLower ?? 0);
    const lgul = Number(eew.longPeriodUpper ?? 0);
    frame.write(47, 3, lgll, { name: 'LgLl', label: '長周期地震動階級(下限)', group: 'payload', display: lookupLabel(tables.long_period_lower, lgll) });
    frame.write(50, 3, lgul, { name: 'LgUl', label: '長周期地震動階級(上限)', group: 'payload', display: lookupLabel(tables.long_period_upper, lgul) });
    writeNotifications(frame, 53, eew.notifications, tables);
    writeDayHourMin(frame, 80, eew.occurrenceTime, 'Ot', '地震発生時刻', tzOpts);

    const depth = Math.max(0, Math.min(511, Number(eew.depth ?? 10)));
    frame.write(96, 9, depth, { name: 'De', label: '震源の深さ', group: 'payload', display: depth === 511 ? '不明 (511)' : `${depth} km` });

    const mag = Math.max(0, Math.min(127, Math.round(Number(eew.magnitude ?? 6.5) * 10)));
    frame.write(105, 7, mag, { name: 'Ma', label: 'マグニチュード', group: 'payload', display: mag === 127 ? '不明 (127)' : `M ${(mag / 10).toFixed(1)}` });

    const ep = Number(eew.epicenter ?? 350);
    frame.write(112, 10, ep, { name: 'Ep', label: '震央地名', group: 'payload', display: `${ep}: ${lookupLabel(tables.epicenter, ep)}` });

    const ll = Number(eew.intensityLower ?? 6);
    const ul = Number(eew.intensityUpper ?? 7);
    frame.write(122, 4, ll, { name: 'Ll', label: '予測震度(下限)', group: 'payload', display: lookupLabel(tables.seismic_intensity_lower, ll) });
    frame.write(126, 4, ul, { name: 'Ul', label: '予測震度(上限)', group: 'payload', display: lookupLabel(tables.seismic_intensity_upper, ul) });

    const selected = new Set((eew.regions || []).map(Number));
    let bitmap = 0n;
    for (let i = 0; i < 80; i++) {
      if (selected.has(i + 1)) {
        bitmap |= 1n << BigInt(79 - i);
      }
    }
    const regionNames = [...selected].sort((a, b) => a - b).map((id) => lookupLabel(tables.eew_forecast_region, id));
    frame.write(130, 80, bitmap, {
      name: 'Pl',
      label: '緊急地震速報 予報区 (80bit)',
      group: 'geo',
      display: regionNames.length ? `${regionNames.length}地域: ${regionNames.slice(0, 4).join('、')}${regionNames.length > 4 ? ' ほか' : ''}` : '選択なし',
    });
  } else if (dc === 2) {
    // Hypocenter
    const hypo = state.hypocenter || {};
    writeNotifications(frame, 53, hypo.notifications, tables);
    writeDayHourMin(frame, 80, hypo.occurrenceTime, 'Ot', '地震発生時刻', tzOpts);
    const depth = Math.max(0, Math.min(511, Number(hypo.depth ?? 10)));
    frame.write(96, 9, depth, { name: 'De', label: '震源の深さ', group: 'payload', display: depth === 511 ? '不明 (511)' : `${depth} km` });
    const mag = Math.max(0, Math.min(127, Math.round(Number(hypo.magnitude ?? 6.0) * 10)));
    frame.write(105, 7, mag, { name: 'Ma', label: 'マグニチュード', group: 'payload', display: mag === 127 ? '不明 (127)' : `M ${(mag / 10).toFixed(1)}` });
    const ep = Number(hypo.epicenter ?? 350);
    frame.write(112, 10, ep, { name: 'Ep', label: '震央地名', group: 'payload', display: `${ep}: ${lookupLabel(tables.epicenter, ep)}` });
    writeLatLon(frame, 122, hypo.coords, '震源');
  } else if (dc === 3) {
    // Seismic Intensity
    const si = state.seismicIntensity || {};
    writeDayHourMin(frame, 53, si.occurrenceTime, 'Ot', '地震発生時刻', tzOpts);
    const entries = (si.entries || []).slice(0, 16);
    entries.forEach((entry, idx) => {
      const es = Number(entry.intensity || 0);
      const pl = Number(entry.prefecture || 0);
      if (es === 0 && pl === 0) return;
      const off = 69 + idx * 9;
      frame.write(off, 3, es, { name: `Es${idx + 1}`, label: `震度 ${idx + 1}`, group: 'payload', display: lookupLabel(tables.seismic_intensity, es) });
      frame.write(off + 3, 6, pl, { name: `Pl${idx + 1}`, label: `都道府県 ${idx + 1}`, group: 'geo', display: lookupLabel(tables.prefecture, pl) });
    });
  } else if (dc === 4) {
    // Nankai Trough Earthquake
    const nt = state.nankaiTrough || {};
    const ie = Number(nt.serialCode ?? 1);
    frame.write(53, 4, ie, { name: 'Ie', label: '情報番号コード', group: 'payload', display: `${ie}: ${lookupLabel(tables.information_serial_code, ie)}` });

    const textStr = String(nt.text || '');
    const encoded = new TextEncoder().encode(textStr);
    const bytes18 = new Uint8Array(18);
    bytes18.set(encoded.slice(0, 18));
    let hexPreview = '';
    for (let i = 0; i < 18; i++) {
      frame.write(57 + i * 8, 8, bytes18[i], i === 0 ? {
        name: 'Te',
        label: 'テキスト情報 (18バイト)',
        group: 'payload',
        display: textStr ? `"${textStr.slice(0, 18)}"` : '(空)',
      } : null);
      hexPreview += bytes18[i].toString(16).toUpperCase().padStart(2, '0');
    }
    // Replace Te span length so breakdown shows all 144 bits cleanly
    const teField = frame.fields.find((f) => f.name === 'Te');
    if (teField) {
      teField.length = 144;
      teField.end = 57 + 143;
      teField.binary = hexPreview;
    }

    const pn = Math.max(1, Math.min(63, Number(nt.pageNumber ?? 1)));
    const pm = Math.max(1, Math.min(63, Number(nt.totalPage ?? 1)));
    frame.write(201, 6, pn, { name: 'Pn', label: 'ページ番号', group: 'payload', display: `${pn}` });
    frame.write(207, 6, pm, { name: 'Pm', label: '総ページ数', group: 'payload', display: `${pm}` });
  } else if (dc === 5) {
    // Tsunami
    const ts = state.tsunami || {};
    writeNotifications(frame, 53, ts.notifications, tables);
    const dw = Number(ts.warningCode ?? 2);
    frame.write(80, 4, dw, { name: 'Dw', label: '津波警報コード', group: 'payload', display: `${dw}: ${lookupLabel(tables.tsunami_warning_code, dw)}` });
    const entries = (ts.entries || []).slice(0, 5);
    entries.forEach((entry, idx) => {
      const off = 84 + idx * 26;
      const { dayOffset: day, hour, minute } = convertArrivalToUtc(entry, useJst);
      const th = Number(entry.height ?? 5);
      const pl = Number(entry.region ?? 320);
      frame.write(off, 1, day, { name: `Ta${idx + 1}_D`, label: `到達予想時刻${idx + 1}(翌日フラグ)`, group: 'payload', display: day ? '翌日' : '当日' });
      frame.write(off + 1, 5, hour, { name: `Ta${idx + 1}_H`, label: `到達予想時刻${idx + 1}(時)`, group: 'payload', display: `${hour}時` });
      frame.write(off + 6, 6, minute, { name: `Ta${idx + 1}_M`, label: `到達予想時刻${idx + 1}(分)`, group: 'payload', display: `${minute}分` });
      frame.write(off + 12, 4, th, { name: `Th${idx + 1}`, label: `予想津波高さ ${idx + 1}`, group: 'payload', display: lookupLabel(tables.tsunami_height, th) });
      frame.write(off + 16, 10, pl, { name: `Pl${idx + 1}`, label: `津波予報区 ${idx + 1}`, group: 'geo', display: `${pl}: ${lookupLabel(tables.tsunami_forecast_region, pl)}` });
    });
  } else if (dc === 6) {
    // Northwest Pacific Tsunami
    const nwp = state.nwPacificTsunami || {};
    const tp = Number(nwp.potential ?? 1);
    frame.write(53, 3, tp, { name: 'Tp', label: '津波発生可能性 (Potential)', group: 'payload', display: `${tp}: ${lookupLabel(tables.tsunamigenic_potential, tp)}` });
    const entries = (nwp.entries || []).slice(0, 5);
    entries.forEach((entry, idx) => {
      const off = 56 + idx * 28;
      const { dayOffset: day, hour, minute } = convertArrivalToUtc(entry, useJst);
      const th = Math.max(0, Math.min(511, Number(entry.height ?? 10)));
      const pl = Number(entry.region ?? 1);
      frame.write(off, 1, day, { name: `Ta${idx + 1}_D`, label: `Arrival Day ${idx + 1}`, group: 'payload', display: day ? '+1 day' : 'Same day' });
      frame.write(off + 1, 5, hour, { name: `Ta${idx + 1}_H`, label: `Arrival Hour ${idx + 1}`, group: 'payload', display: `${hour}h` });
      frame.write(off + 6, 6, minute, { name: `Ta${idx + 1}_M`, label: `Arrival Min ${idx + 1}`, group: 'payload', display: `${minute}m` });
      frame.write(off + 12, 9, th, { name: `Th${idx + 1}`, label: `Wave Height ${idx + 1}`, group: 'payload', display: th === 508 ? 'Huge' : th === 509 ? 'High' : th === 511 ? 'Unknown' : `${(th * 0.1).toFixed(1)} m` });
      frame.write(off + 21, 7, pl, { name: `Pl${idx + 1}`, label: `Coastal Region ${idx + 1}`, group: 'geo', display: `${pl}: ${lookupLabel(tables.coastal_region, pl)}` });
    });
  } else if (dc === 8) {
    // Volcano
    const vol = state.volcano || {};
    const td = Number(vol.ambiguity ?? 0);
    frame.write(50, 3, td, { name: 'Td', label: '活動時刻の曖昧さ', group: 'payload', display: `${td}: ${lookupLabel(tables.ambiguity_of_activity_time, td)}` });
    writeDayHourMin(frame, 53, vol.activityTime, 'Ot', '火山活動時刻', tzOpts);
    const dw = Number(vol.warningCode ?? 11);
    frame.write(69, 7, dw, { name: 'Dw', label: '噴火警報コード', group: 'payload', display: `${dw}: ${lookupLabel(tables.volcanic_warning_code, dw)}` });
    const vo = Number(vol.volcano ?? 314);
    frame.write(76, 12, vo, { name: 'Vo', label: '火山名', group: 'payload', display: `${vo}: ${lookupLabel(tables.volcano_name, vo)}` });
    const lgs = (vol.localGovernments || []).filter((c) => Number(c) > 0).slice(0, 5);
    lgs.forEach((lg, idx) => {
      const code = Number(lg);
      frame.write(88 + idx * 23, 23, code, {
        name: `Lg${idx + 1}`,
        label: `対象市町村 ${idx + 1}`,
        group: 'geo',
        display: `${code}: ${lookupLabel(tables.local_government, code)}`,
      });
    });
  } else if (dc === 9) {
    // Ash Fall
    const af = state.ashFall || {};
    writeDayHourMin(frame, 53, af.activityTime, 'Ot', '噴火時刻', tzOpts);
    const dw1 = Number(af.warningType ?? 1);
    frame.write(69, 2, dw1, { name: 'Dw1', label: '降灰予報種別', group: 'payload', display: `${dw1}: ${lookupLabel(tables.ash_fall_warning_type, dw1)}` });
    const vo = Number(af.volcano ?? 506);
    frame.write(71, 12, vo, { name: 'Vo', label: '火山名', group: 'payload', display: `${vo}: ${lookupLabel(tables.volcano_name, vo)}` });
    const entries = (af.entries || []).slice(0, 4);
    entries.forEach((entry, idx) => {
      const off = 83 + idx * 29;
      const ho = Number(entry.expectedTime ?? 1);
      const dw2 = Number(entry.warningCode ?? 1);
      const lg = Number(entry.localGovernment ?? 0);
      if (ho === 0 && dw2 === 0 && lg === 0) return;
      frame.write(off, 3, ho, { name: `Ho${idx + 1}`, label: `降灰予想時間 ${idx + 1}`, group: 'payload', display: lookupLabel(tables.expected_ash_fall_time, ho) });
      frame.write(off + 3, 3, dw2, { name: `Dw2_${idx + 1}`, label: `降灰量階級 ${idx + 1}`, group: 'payload', display: lookupLabel(tables.ash_fall_warning_code, dw2) });
      frame.write(off + 6, 23, lg, { name: `Lg${idx + 1}`, label: `対象市町村 ${idx + 1}`, group: 'geo', display: `${lg}: ${lookupLabel(tables.local_government, lg)}` });
    });
  } else if (dc === 10) {
    // Weather
    const wx = state.weather || {};
    const ar = Number(wx.warningState ?? 1);
    frame.write(53, 3, ar, { name: 'Ar', label: '発表/解除区分', group: 'payload', display: `${ar}: ${lookupLabel(tables.weather_warning_state, ar)}` });
    const entries = (wx.entries || []).slice(0, 6);
    entries.forEach((entry, idx) => {
      const off = 56 + idx * 24;
      const ww = Number(entry.subCategory ?? 0);
      const pl = Number(entry.region ?? 0);
      if (ww === 0 && pl === 0) return;
      frame.write(off, 5, ww, { name: `Ww${idx + 1}`, label: `気象災害種別 ${idx + 1}`, group: 'payload', display: lookupLabel(tables.weather_sub_category, ww) });
      frame.write(off + 5, 19, pl, { name: `Pl${idx + 1}`, label: `気象予報区 ${idx + 1}`, group: 'geo', display: `${pl}: ${lookupLabel(tables.weather_forecast_region, pl)}` });
    });
  } else if (dc === 11) {
    // Flood
    const fl = state.flood || {};
    const entries = (fl.entries || []).slice(0, 3);
    entries.forEach((entry, idx) => {
      const off = 53 + idx * 44;
      const lv = Number(entry.level ?? 0);
      const pl = BigInt(entry.region || 0);
      if (lv === 0 && pl === 0n) return;
      frame.write(off, 4, lv, { name: `Lv${idx + 1}`, label: `洪水警報レベル ${idx + 1}`, group: 'payload', display: lookupLabel(tables.flood_warning_level, lv) });
      frame.write(off + 4, 40, pl, { name: `Pl${idx + 1}`, label: `洪水予報河川 ${idx + 1}`, group: 'geo', display: `${pl}: ${lookupLabel(tables.flood_forecast_region, Number(pl))}` });
    });
  } else if (dc === 12) {
    // Typhoon
    const ty = state.typhoon || {};
    writeDayHourMin(frame, 53, ty.referenceTime, 'Rt', '基準時刻', tzOpts);
    const dt = Number(ty.referenceTimeType ?? 1);
    frame.write(69, 3, dt, { name: 'Dt', label: '基準時刻種別', group: 'payload', display: lookupLabel(tables.typhoon_reference_time_type, dt) });
    const du = Math.max(0, Math.min(127, Number(ty.elapsedTime ?? 0)));
    frame.write(80, 7, du, { name: 'Du', label: '経過時間', group: 'payload', display: du === 0 ? '実況 (0時間)' : `${du}時間後` });
    const tn = Math.max(0, Math.min(99, Number(ty.number ?? 1)));
    frame.write(87, 7, tn, { name: 'Tn', label: '台風番号', group: 'payload', display: `台風第${tn}号` });
    const sr = Number(ty.scale ?? 1);
    frame.write(94, 4, sr, { name: 'Sr', label: '大きさ階級', group: 'payload', display: lookupLabel(tables.typhoon_scale_category, sr) });
    const lc = Number(ty.intensity ?? 2);
    frame.write(98, 4, lc, { name: 'Lc', label: '強さ階級', group: 'payload', display: lookupLabel(tables.typhoon_intensity_category, lc) });
    writeLatLon(frame, 102, ty.coords, '台風中心');
    const pr = Math.max(0, Math.min(1100, Number(ty.pressure ?? 960)));
    frame.write(143, 11, pr, { name: 'Pr', label: '中心気圧', group: 'payload', display: `${pr} hPa` });
    const w1 = Math.max(0, Math.min(105, Number(ty.maxWind ?? 40)));
    frame.write(154, 7, w1, { name: 'W1', label: '最大風速', group: 'payload', display: `${w1} m/s` });
    const w2 = Math.max(0, Math.min(105, Number(ty.maxGust ?? 55)));
    frame.write(161, 7, w2, { name: 'W2', label: '最大瞬間風速', group: 'payload', display: `${w2} m/s` });
  } else if (dc === 14) {
    // Marine
    const mr = state.marine || {};
    const entries = (mr.entries || []).slice(0, 8);
    entries.forEach((entry, idx) => {
      const off = 53 + idx * 19;
      const dw = Number(entry.warningCode ?? 0);
      const pl = Number(entry.region ?? 0);
      if (dw === 0 && pl === 0) return;
      frame.write(off, 5, dw, { name: `Dw${idx + 1}`, label: `海上警報コード ${idx + 1}`, group: 'payload', display: lookupLabel(tables.marine_warning_code, dw) });
      frame.write(off + 5, 14, pl, { name: `Pl${idx + 1}`, label: `海上予報区 ${idx + 1}`, group: 'geo', display: `${pl}: ${lookupLabel(tables.marine_forecast_region, pl)}` });
    });
  }

  // Version (Vn = 1 at bit 214..219)
  frame.write(214, 6, 1, {
    name: 'Vn',
    label: 'バージョン番号',
    group: 'header',
    display: '1 (IS-QZSS-DCR)',
  });

  return frame.finalize(state.satelliteId ?? 55);
}
