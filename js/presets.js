/**
 * Ready-to-use test/training presets for QZSS DCR (MT=43) and DCX (MT=44).
 * All presets default to Training/Test classification (Rc=7 or A1=0).
 */

export function getCurrentTimeParts(useJst = true) {
  const ms = Date.now() + (useJst ? 9 * 3600 * 1000 : 0);
  const d = new Date(ms);
  return {
    month: d.getUTCMonth() + 1,
    day: d.getUTCDate(),
    hour: d.getUTCHours(),
    minute: d.getUTCMinutes(),
  };
}

export function getCurrentUtcParts() {
  return getCurrentTimeParts(false);
}

export function getCurrentWeekMinute(useJst = true) {
  const ms = Date.now() + (useJst ? 9 * 3600 * 1000 : 0);
  const d = new Date(ms);
  // Monday = 0 .. Sunday = 6
  const mondayBasedDay = (d.getUTCDay() + 6) % 7;
  return mondayBasedDay * 1440 + d.getUTCHours() * 60 + d.getUTCMinutes() + 1;
}

export function getCurrentWeekMinuteUtc() {
  return getCurrentWeekMinute(false);
}

export function createDefaultDcrState(useJst = true) {
  const t = getCurrentTimeParts(useJst);
  return {
    preamble: 0x53,
    satelliteId: 55,
    rc: 7, // 訓練/試験
    dc: 1, // 緊急地震速報
    it: 0, // 発表
    reportTime: { ...t },
    eew: {
      longPeriodLower: 0,
      longPeriodUpper: 0,
      notifications: [0, 0, 0],
      occurrenceTime: { day: t.day, hour: t.hour, minute: t.minute },
      depth: 10,
      magnitude: 6.5,
      epicenter: 350, // 東京都23区
      intensityLower: 6, // 5弱
      intensityUpper: 9, // 6強
      regions: [15, 16, 17, 18], // 埼玉・東京・千葉・神奈川
    },
    hypocenter: {
      notifications: [0, 0, 0],
      occurrenceTime: { day: t.day, hour: t.hour, minute: t.minute },
      depth: 20,
      magnitude: 6.2,
      epicenter: 350,
      coords: { lat: 35.6812, lon: 139.7671 },
    },
    seismicIntensity: {
      occurrenceTime: { day: t.day, hour: t.hour, minute: t.minute },
      entries: [
        { intensity: 5, prefecture: 13 }, // 6弱 東京都
        { intensity: 4, prefecture: 14 }, // 5強 神奈川県
      ],
    },
    nankaiTrough: {
      serialCode: 1,
      text: 'TEST NANKAI INFO',
      pageNumber: 1,
      totalPage: 1,
    },
    tsunami: {
      notifications: [0, 0, 0],
      warningCode: 2, // 津波警報
      entries: [
        { dayOffset: 0, hour: t.hour, minute: (t.minute + 15) % 60, height: 5, region: 330 }, // 相模湾・三浦半島
      ],
    },
    nwPacificTsunami: {
      potential: 1,
      entries: [
        { dayOffset: 0, hour: t.hour, minute: (t.minute + 30) % 60, height: 30, region: 1 },
      ],
    },
    volcano: {
      ambiguity: 0,
      activityTime: { day: t.day, hour: t.hour, minute: t.minute },
      warningCode: 11,
      volcano: 314, // 富士山
      localGovernments: [1310100],
    },
    ashFall: {
      activityTime: { day: t.day, hour: t.hour, minute: t.minute },
      warningType: 1,
      volcano: 314,
      entries: [
        { expectedTime: 1, warningCode: 1, localGovernment: 1310100 },
      ],
    },
    weather: {
      warningState: 1,
      entries: [
        { subCategory: 1, region: 130010 }, // 東京地方
      ],
    },
    flood: {
      entries: [
        { level: 3, region: 830303000101 }, // 利根川上流部
      ],
    },
    typhoon: {
      referenceTime: { day: t.day, hour: t.hour, minute: t.minute },
      referenceTimeType: 1,
      elapsedTime: 0,
      number: 1,
      scale: 1,
      intensity: 2,
      coords: { lat: 30.0, lon: 135.0 },
      pressure: 950,
      maxWind: 45,
      maxGust: 65,
    },
    marine: {
      entries: [
        { warningCode: 1, region: 3000 }, // 関東海域
      ],
    },
  };
}

export function createDefaultDcxState(useJst = true) {
  return {
    preamble: 0x53,
    satelliteId: 55,
    mode: 'j_alert', // 'j_alert' | 'l_alert' | 'local_gov' | 'outside_japan' | 'null_msg'
    sdmt: 0,
    sdm: 0,
    a1: 0, // Test
    a2: 111, // Japan
    a3: 2, // FDMA (J-Alert)
    a4: 8, // CBRNE - Missile attack
    a5: 3, // Extreme
    a6: 0, // Current week
    a7: getCurrentWeekMinute(useJst),
    a8: 1, // < 6H
    a9: 1, // Country/region library
    a10: 0, // Version 0
    a11Ja: 126, // これは、DCX のテストです。
    a11IntlA: 1,
    a11IntlB: 0,
    lAlertUseEllipse: false,
    ellipse: {
      lat: 35.6812,
      lon: 139.7671,
      semiMajorKm: 15,
      semiMinorKm: 10,
      azimuth: 0,
    },
    a17: 0,
    a18Raw: 0,
    jAlertListType: 'pref', // 'pref' | 'city'
    jAlertPrefectures: [12, 13], // 東京都, 神奈川県
    jAlertCities: [13101], // 東京都千代田区
    ex1: 13101, // 東京都千代田区
    localGovUseAdditionalEllipse: false,
    additionalEllipse: {
      evacuateDirection: 1,
      lat: 35.6895,
      lon: 139.6917,
      semiMajorKm: 3,
      semiMinorKm: 2,
      azimuth: 0,
    },
  };
}

export const PRESETS = [
  {
    id: 'dcr-eew',
    protocol: 'dcr',
    label: 'DCR: 緊急地震速報 (訓練)',
    apply: (useJst = true) => createDefaultDcrState(useJst),
  },
  {
    id: 'dcr-tsunami',
    protocol: 'dcr',
    label: 'DCR: 津波警報 (訓練)',
    apply: (useJst = true) => {
      const s = createDefaultDcrState(useJst);
      s.dc = 5;
      return s;
    },
  },
  {
    id: 'dcr-weather',
    protocol: 'dcr',
    label: 'DCR: 気象特別警報 (訓練)',
    apply: (useJst = true) => {
      const s = createDefaultDcrState(useJst);
      s.dc = 10;
      return s;
    },
  },
  {
    id: 'dcr-typhoon',
    protocol: 'dcr',
    label: 'DCR: 台風情報 (訓練)',
    apply: (useJst = true) => {
      const s = createDefaultDcrState(useJst);
      s.dc = 12;
      return s;
    },
  },
  {
    id: 'dcx-jalert',
    protocol: 'dcx',
    label: 'DCX: J-Alert 試験電文',
    apply: (useJst = true) => createDefaultDcxState(useJst),
  },
  {
    id: 'dcx-lalert',
    protocol: 'dcx',
    label: 'DCX: L-Alert 避難指示 (試験)',
    apply: (useJst = true) => {
      const s = createDefaultDcxState(useJst);
      s.mode = 'l_alert';
      s.a3 = 1;
      s.a4 = 74; // MET - Rainfall
      s.a5 = 2;
      s.a11Ja = 126;
      s.ex1 = 13101;
      return s;
    },
  },
  {
    id: 'dcx-localgov',
    protocol: 'dcx',
    label: 'DCX: 自治体情報 + 楕円 (試験)',
    apply: (useJst = true) => {
      const s = createDefaultDcxState(useJst);
      s.mode = 'local_gov';
      s.a3 = 4;
      s.a4 = 68; // MET - Flood
      s.a5 = 2;
      s.a11Ja = 126;
      s.localGovUseAdditionalEllipse = true;
      return s;
    },
  },
  {
    id: 'dcx-null',
    protocol: 'dcx',
    label: 'DCX: Null メッセージ',
    apply: (useJst = true) => {
      const s = createDefaultDcxState(useJst);
      s.mode = 'null_msg';
      return s;
    },
  },
];
