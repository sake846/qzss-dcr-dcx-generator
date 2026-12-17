import { PREAMBLES, SATELLITE_IDS } from './bitstream.js?v=20261217-6';
import { encodeDcr } from './dcr-encoder.js?v=20261217-6';
import { encodeDcx } from './dcx-encoder.js?v=20261217-6';
import {
  PRESETS,
  createDefaultDcrState,
  createDefaultDcxState,
} from './presets.js?v=20261217-6';

const appState = {
  protocol: 'dcr', // 'dcr' | 'dcx'
  useJst: true,
  dcr: createDefaultDcrState(true),
  dcx: createDefaultDcxState(true),
  tables: { dcr: null, dcx: null },
};

function tzLabel() {
  return appState.useJst ? 'JST' : 'UTC';
}

function toggleUseJst(nextJst) {
  if (nextJst === appState.useJst) return;
  shiftAllStateTimes(nextJst);
  appState.useJst = nextJst;
  renderForm();
  updateOutput();
}

function makeJstCheckbox() {
  const cb = el('input', { type: 'checkbox' });
  cb.checked = appState.useJst;
  cb.addEventListener('change', () => toggleUseJst(cb.checked));
  return el('label', {
    className: 'tz-inline-toggle',
    title: 'オン: JST (UTC+9) で入力 / オフ: UTC で入力（すべての時刻入力で共通切替）',
  }, [cb, el('span', { text: 'JST (UTC+9)' })]);
}

function makeTimeFieldLabel(text) {
  return el('div', { className: 'field-label-row' }, [
    el('span', { className: 'field-label-text', text }),
    makeJstCheckbox(),
  ]);
}

const OPTION_MAX_LEN = 42;

function formatOptionLabel(fullText) {
  return fullText.length > OPTION_MAX_LEN ? `${fullText.slice(0, OPTION_MAX_LEN)}…` : fullText;
}

// --- Small DOM helpers (safe, no innerHTML for data) ---
function el(tag, attrs = {}, children = []) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'className') node.className = v;
    else if (k === 'text') node.textContent = v;
    else if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2).toLowerCase(), v);
    else if (v !== undefined && v !== null && v !== false) node.setAttribute(k, v === true ? '' : String(v));
  }
  for (const child of Array.isArray(children) ? children : [children]) {
    if (child === null || child === undefined || child === false) continue;
    node.appendChild(typeof child === 'string' ? document.createTextNode(child) : child);
  }
  return node;
}

function makeField(labelText, inputEl, { full = false, hint = '', labelExtra = null } = {}) {
  const label = labelExtra
    ? el('div', { className: 'field-label-row' }, [
        el('span', { className: 'field-label-text', text: labelText }),
        labelExtra,
      ])
    : el('label', {}, [
        el('span', { text: labelText }),
        hint ? el('span', { className: 'field-hint', text: hint }) : null,
      ]);
  return el('div', { className: full ? 'field full' : 'field' }, [label, inputEl]);
}

function makeSelect(options, currentValue, onChange, { includeNone = false, noneLabel = 'なし (0)' } = {}) {
  const sel = el('select');
  const fullMap = new Map();
  let hasLong = false;

  if (includeNone) {
    fullMap.set('0', noneLabel);
    sel.appendChild(el('option', { value: '0', text: noneLabel, title: noneLabel }));
  }
  for (const [code, text] of options) {
    const codeStr = String(code);
    const fullText = `${codeStr}: ${text}`;
    fullMap.set(codeStr, fullText);
    if (fullText.length > OPTION_MAX_LEN) hasLong = true;
    const opt = el('option', { value: codeStr, text: formatOptionLabel(fullText), title: fullText });
    if (codeStr === String(currentValue)) opt.selected = true;
    sel.appendChild(opt);
  }

  const preview = hasLong
    ? el('div', { className: 'select-full-preview', text: fullMap.get(String(currentValue)) || '' })
    : null;

  sel.addEventListener('change', (e) => {
    if (preview) {
      preview.textContent = fullMap.get(e.target.value) || '';
    }
    onChange(e.target.value);
    updateOutput();
  });

  if (!preview) return sel;
  return el('div', { className: 'search-select-wrap' }, [sel, preview]);
}

/**
 * Filterable select for large code tables (municipalities, epicenters, rivers, etc.)
 */
function makeSearchableSelect(options, currentValue, onChange, { placeholder = 'キーワードまたはコードで絞り込み...' } = {}) {
  const wrap = el('div', { className: 'search-select-wrap' });
  const search = el('input', { type: 'search', className: 'search-filter', placeholder });
  const sel = el('select');
  const hasLong = options.some(([c, t]) => `${c}: ${t}`.length > OPTION_MAX_LEN);
  const preview = hasLong ? el('div', { className: 'select-full-preview' }) : null;

  function updatePreview(val) {
    if (!preview) return;
    const found = options.find(([c]) => String(c) === String(val));
    preview.textContent = found ? `${found[0]}: ${found[1]}` : '';
  }

  function populate(filterText) {
    const q = filterText.trim().toLowerCase();
    const curStr = String(currentValue);
    sel.textContent = '';
    let count = 0;
    let hasCurrent = false;

    for (const [code, text] of options) {
      const codeStr = String(code);
      if (!q || codeStr.includes(q) || text.toLowerCase().includes(q)) {
        const fullText = `${codeStr}: ${text}`;
        const opt = el('option', { value: codeStr, text: formatOptionLabel(fullText), title: fullText });
        if (codeStr === curStr) {
          opt.selected = true;
          hasCurrent = true;
        }
        sel.appendChild(opt);
        count++;
        if (count >= 250) break;
      }
    }
    if (!hasCurrent) {
      const found = options.find(([c]) => String(c) === curStr);
      if (found) {
        const fullText = `${found[0]}: ${found[1]}`;
        const opt = el('option', { value: String(found[0]), text: formatOptionLabel(fullText), title: fullText });
        opt.selected = true;
        sel.insertBefore(opt, sel.firstChild);
      }
    }
    updatePreview(curStr);
  }

  populate('');
  search.addEventListener('input', () => populate(search.value));
  sel.addEventListener('change', (e) => {
    currentValue = e.target.value;
    updatePreview(currentValue);
    onChange(e.target.value);
    updateOutput();
  });

  wrap.appendChild(search);
  wrap.appendChild(sel);
  if (preview) wrap.appendChild(preview);
  return wrap;
}

function makeNumberInput(value, { min, max, step = 1 }, onChange) {
  const input = el('input', {
    type: 'number',
    value: String(value),
    min: min !== undefined ? String(min) : undefined,
    max: max !== undefined ? String(max) : undefined,
    step: String(step),
  });
  input.addEventListener('input', (e) => {
    const num = Number(e.target.value);
    if (!Number.isNaN(num)) {
      onChange(num);
      updateOutput();
    }
  });
  return input;
}

function makeCamfOnsetInputs(stateObj) {
  const isUnused = !stateObj.a7 || stateObj.a7 <= 0 || stateObj.a7 > 10080;
  const zeroBased = isUnused ? 0 : stateObj.a7 - 1;
  let curDay = isUnused ? -1 : Math.floor(zeroBased / 1440);
  let curHour = isUnused ? 0 : Math.floor((zeroBased % 1440) / 60);
  let curMinute = isUnused ? 0 : zeroBased % 60;

  const dayOptions = [
    [-1, '未使用 (A7=0)'],
    [0, '月曜日'],
    [1, '火曜日'],
    [2, '水曜日'],
    [3, '木曜日'],
    [4, '金曜日'],
    [5, '土曜日'],
    [6, '日曜日'],
  ];

  const daySel = el('select');
  for (const [val, label] of dayOptions) {
    const opt = el('option', { value: String(val), text: label });
    if (val === curDay) opt.selected = true;
    daySel.appendChild(opt);
  }

  const hourInput = el('input', { type: 'number', value: String(curHour), min: '0', max: '23', step: '1' });
  const minInput = el('input', { type: 'number', value: String(curMinute), min: '0', max: '59', step: '1' });
  hourInput.disabled = isUnused;
  minInput.disabled = isUnused;

  const syncA7 = () => {
    if (curDay < 0) {
      stateObj.a7 = 0;
      hourInput.disabled = true;
      minInput.disabled = true;
    } else {
      hourInput.disabled = false;
      minInput.disabled = false;
      const h = Math.max(0, Math.min(23, Math.trunc(curHour) || 0));
      const m = Math.max(0, Math.min(59, Math.trunc(curMinute) || 0));
      stateObj.a7 = curDay * 1440 + h * 60 + m + 1;
    }
    updateOutput();
  };

  daySel.addEventListener('change', (e) => {
    curDay = Number(e.target.value);
    syncA7();
  });
  hourInput.addEventListener('input', (e) => {
    const v = Number(e.target.value);
    if (!Number.isNaN(v)) {
      curHour = v;
      syncA7();
    }
  });
  minInput.addEventListener('input', (e) => {
    const v = Number(e.target.value);
    if (!Number.isNaN(v)) {
      curMinute = v;
      syncA7();
    }
  });

  return el('div', { className: 'field full' }, [
    makeTimeFieldLabel(`発生時刻 (A7 / ${tzLabel()} 曜日・時・分)`),
    el('div', { className: 'form-grid-3' }, [
      makeField('曜日', daySel),
      makeField('時 (0-23)', hourInput),
      makeField('分 (0-59)', minInput),
    ]),
  ]);
}

function makeDhmInputs(dhmObj, labelPrefix) {
  return el('div', { className: 'field full' }, [
    makeTimeFieldLabel(`${labelPrefix} (${tzLabel()} 日・時・分)`),
    el('div', { className: 'form-grid-3' }, [
      makeField('日 (1-31)', makeNumberInput(dhmObj.day, { min: 0, max: 31 }, (v) => { dhmObj.day = v; })),
      makeField('時 (0-23)', makeNumberInput(dhmObj.hour, { min: 0, max: 31 }, (v) => { dhmObj.hour = v; })),
      makeField('分 (0-59)', makeNumberInput(dhmObj.minute, { min: 0, max: 63 }, (v) => { dhmObj.minute = v; })),
    ]),
  ]);
}

function makeCoordInputs(coordsObj, labelPrefix) {
  return el('div', { className: 'field full' }, [
    el('label', { text: `${labelPrefix} 座標 (10進緯度・経度)` }),
    el('div', { className: 'form-grid' }, [
      makeField('緯度 (-90〜90°)', makeNumberInput(coordsObj.lat, { min: -90, max: 90, step: 0.0001 }, (v) => { coordsObj.lat = v; })),
      makeField('経度 (-180〜180°)', makeNumberInput(coordsObj.lon, { min: -180, max: 180, step: 0.0001 }, (v) => { coordsObj.lon = v; })),
    ]),
  ]);
}

function makeNotificationsSelector(notificationsArr, tables) {
  const row = el('div', { className: 'form-grid-3' });
  for (let i = 0; i < 3; i++) {
    const idx = i;
    row.appendChild(
      makeField(
        `付加情報 ${i + 1}`,
        makeSelect(tables.notification, notificationsArr[idx] || 0, (v) => { notificationsArr[idx] = Number(v); }, {
          includeNone: true,
          noneLabel: '0: なし',
        })
      )
    );
  }
  return el('div', { className: 'field full' }, [
    el('label', { text: '防災気象情報付加情報 (Co1〜Co3 / 任意)' }),
    row,
  ]);
}

// --- DCR Form Builder ---
function renderDcrForm(root) {
  const s = appState.dcr;
  const t = appState.tables.dcr;

  // Card 1: L1S & DCR Common Header
  const headerCard = el('div', { className: 'card' }, [
    el('div', { className: 'card-header-row' }, [
      el('h2', { text: '1. DCR (MT=43) 共通ヘッダ' }),
    ]),
    el('div', { className: 'form-grid' }, [
      makeField(
        'プリアンブル (PAB)',
        makeSelect(PREAMBLES.map((p) => [p.code, p.label]), s.preamble, (v) => { s.preamble = Number(v); })
      ),
      makeField(
        '衛星ID ($QZQSM用)',
        makeSelect(SATELLITE_IDS.map((sat) => [sat.id, sat.label]), s.satelliteId, (v) => { s.satelliteId = Number(v); })
      ),
      makeField(
        '通報区分 (Rc)',
        makeSelect(t.report_classification, s.rc, (v) => { s.rc = Number(v); })
      ),
      makeField(
        '災害種別 (Dc)',
        makeSelect(t.disaster_category, s.dc, (v) => {
          s.dc = Number(v);
          renderForm();
        })
      ),
      makeField(
        '情報タイプ (It)',
        makeSelect(t.information_type, s.it, (v) => { s.it = Number(v); })
      ),
      el('div', { className: 'field full' }, [
        makeTimeFieldLabel(`発表時刻 (At / ${tzLabel()})`),
        el('div', { className: 'form-grid-4' }, [
          makeField('月 (1-12)', makeNumberInput(s.reportTime.month, { min: 1, max: 12 }, (v) => { s.reportTime.month = v; })),
          makeField('日 (1-31)', makeNumberInput(s.reportTime.day, { min: 1, max: 31 }, (v) => { s.reportTime.day = v; })),
          makeField('時 (0-23)', makeNumberInput(s.reportTime.hour, { min: 0, max: 23 }, (v) => { s.reportTime.hour = v; })),
          makeField('分 (0-59)', makeNumberInput(s.reportTime.minute, { min: 0, max: 59 }, (v) => { s.reportTime.minute = v; })),
        ]),
      ]),
    ]),
  ]);

  // Card 2: Disaster-specific fields
  const dcName = t.disaster_category.find(([k]) => k === s.dc)?.[1] || `Dc=${s.dc}`;
  const bodyGrid = el('div', { className: 'form-grid' });

  if (s.dc === 1) {
    const eew = s.eew;
    bodyGrid.appendChild(makeField('長周期地震動階級 下限 (LgLl)', makeSelect(t.long_period_lower, eew.longPeriodLower, (v) => { eew.longPeriodLower = Number(v); })));
    bodyGrid.appendChild(makeField('長周期地震動階級 上限 (LgUl)', makeSelect(t.long_period_upper, eew.longPeriodUpper, (v) => { eew.longPeriodUpper = Number(v); })));
    bodyGrid.appendChild(makeField('震源の深さ (De / km)', makeNumberInput(eew.depth, { min: 0, max: 511 }, (v) => { eew.depth = v; }), { hint: '511=不明' }));
    bodyGrid.appendChild(makeField('マグニチュード (Ma)', makeNumberInput(eew.magnitude, { min: 0, max: 12.7, step: 0.1 }, (v) => { eew.magnitude = v; }), { hint: '0.1刻み' }));
    bodyGrid.appendChild(makeField('震央地名 (Ep)', makeSearchableSelect(t.epicenter, eew.epicenter, (v) => { eew.epicenter = Number(v); }), { full: true }));
    bodyGrid.appendChild(makeField('予測震度 下限 (Ll)', makeSelect(t.seismic_intensity_lower, eew.intensityLower, (v) => { eew.intensityLower = Number(v); })));
    bodyGrid.appendChild(makeField('予測震度 上限 (Ul)', makeSelect(t.seismic_intensity_upper, eew.intensityUpper, (v) => { eew.intensityUpper = Number(v); })));
    bodyGrid.appendChild(makeDhmInputs(eew.occurrenceTime, '地震発生時刻 (Ot)'));
    bodyGrid.appendChild(makeNotificationsSelector(eew.notifications, t));

    // EEW 80-bit region selector
    const selectedSet = new Set(eew.regions);
    const regionGrid = el('div', { className: 'check-grid' });
    for (const [id, name] of t.eew_forecast_region) {
      const cb = el('input', { type: 'checkbox' });
      cb.checked = selectedSet.has(id);
      cb.addEventListener('change', () => {
        if (cb.checked) selectedSet.add(id);
        else selectedSet.delete(id);
        eew.regions = [...selectedSet].sort((a, b) => a - b);
        updateOutput();
      });
      regionGrid.appendChild(el('label', { className: 'check-item' }, [cb, el('span', { text: `${id}: ${name}` })]));
    }
    const clearBtn = el('button', {
      type: 'button',
      className: 'btn-small',
      text: '選択をすべて解除',
      onClick: () => {
        eew.regions = [];
        renderForm();
        updateOutput();
      },
    });
    bodyGrid.appendChild(el('div', { className: 'field full' }, [
      el('div', { className: 'card-header-row' }, [
        el('label', { text: '緊急地震速報 予報区 (Pl / 複数選択可)' }),
        clearBtn,
      ]),
      regionGrid,
    ]));
  } else if (s.dc === 2) {
    const h = s.hypocenter;
    bodyGrid.appendChild(makeField('震源の深さ (De / km)', makeNumberInput(h.depth, { min: 0, max: 511 }, (v) => { h.depth = v; })));
    bodyGrid.appendChild(makeField('マグニチュード (Ma)', makeNumberInput(h.magnitude, { min: 0, max: 12.7, step: 0.1 }, (v) => { h.magnitude = v; })));
    bodyGrid.appendChild(makeField('震央地名 (Ep)', makeSearchableSelect(t.epicenter, h.epicenter, (v) => { h.epicenter = Number(v); }), { full: true }));
    bodyGrid.appendChild(makeCoordInputs(h.coords, '震源'));
    bodyGrid.appendChild(makeDhmInputs(h.occurrenceTime, '地震発生時刻 (Ot)'));
    bodyGrid.appendChild(makeNotificationsSelector(h.notifications, t));
  } else if (s.dc === 3) {
    const si = s.seismicIntensity;
    bodyGrid.appendChild(makeDhmInputs(si.occurrenceTime, '地震発生時刻 (Ot)'));
    bodyGrid.appendChild(renderRepeatableEntries({
      title: '観測震度・都道府県リスト (最大16件)',
      entries: si.entries,
      max: 16,
      createNew: () => ({ intensity: 3, prefecture: 13 }),
      renderRow: (entry) => el('div', { className: 'form-grid' }, [
        makeField('震度 (Es)', makeSelect(t.seismic_intensity, entry.intensity, (v) => { entry.intensity = Number(v); })),
        makeField('都道府県 (Pl)', makeSelect(t.prefecture, entry.prefecture, (v) => { entry.prefecture = Number(v); })),
      ]),
    }));
  } else if (s.dc === 4) {
    const nt = s.nankaiTrough;
    bodyGrid.appendChild(makeField('情報番号コード (Ie)', makeSelect(t.information_serial_code, nt.serialCode, (v) => { nt.serialCode = Number(v); }), { full: true }));
    const textInput = el('input', { type: 'text', value: nt.text, maxlength: '18', placeholder: 'ASCII / 最大18バイト' });
    textInput.addEventListener('input', (e) => {
      nt.text = e.target.value;
      updateOutput();
    });
    bodyGrid.appendChild(makeField('テキスト情報 (Te / 最大18バイト)', textInput, { full: true }));
    bodyGrid.appendChild(makeField('ページ番号 (Pn)', makeNumberInput(nt.pageNumber, { min: 1, max: 63 }, (v) => { nt.pageNumber = v; })));
    bodyGrid.appendChild(makeField('総ページ数 (Pm)', makeNumberInput(nt.totalPage, { min: 1, max: 63 }, (v) => { nt.totalPage = v; })));
  } else if (s.dc === 5) {
    const ts = s.tsunami;
    bodyGrid.appendChild(makeField('津波警報コード (Dw)', makeSelect(t.tsunami_warning_code, ts.warningCode, (v) => { ts.warningCode = Number(v); }), { full: true }));
    bodyGrid.appendChild(makeNotificationsSelector(ts.notifications, t));
    bodyGrid.appendChild(renderRepeatableEntries({
      title: '津波予報区・到達予想時刻・高さ (最大5件)',
      entries: ts.entries,
      max: 5,
      createNew: () => ({ dayOffset: 0, hour: 0, minute: 30, height: 5, region: 330 }),
      renderRow: (entry) => el('div', { className: 'form-grid' }, [
        makeField('津波予報区 (Pl)', makeSearchableSelect(t.tsunami_forecast_region, entry.region, (v) => { entry.region = Number(v); }), { full: true }),
        makeField('予想津波高さ (Th)', makeSelect(t.tsunami_height, entry.height, (v) => { entry.height = Number(v); })),
        makeField('到達日区分', makeSelect([[0, '当日'], [1, '翌日']], entry.dayOffset, (v) => { entry.dayOffset = Number(v); })),
        makeField(`到達予想 時 (${tzLabel()} 0-23 / 31=到達済等)`, makeNumberInput(entry.hour, { min: 0, max: 31 }, (v) => { entry.hour = v; }), { labelExtra: makeJstCheckbox() }),
        makeField('到達予想 分 (0-59 / 63=不明等)', makeNumberInput(entry.minute, { min: 0, max: 63 }, (v) => { entry.minute = v; })),
      ]),
    }));
  } else if (s.dc === 6) {
    const nwp = s.nwPacificTsunami;
    bodyGrid.appendChild(makeField('津波発生可能性 (Tp)', makeSelect(t.tsunamigenic_potential, nwp.potential, (v) => { nwp.potential = Number(v); }), { full: true }));
    bodyGrid.appendChild(renderRepeatableEntries({
      title: 'Coastal Regions (最大5件)',
      entries: nwp.entries,
      max: 5,
      createNew: () => ({ dayOffset: 0, hour: 1, minute: 0, height: 20, region: 1 }),
      renderRow: (entry) => el('div', { className: 'form-grid' }, [
        makeField('Coastal Region (Pl)', makeSearchableSelect(t.coastal_region, entry.region, (v) => { entry.region = Number(v); }), { full: true }),
        makeField('Wave Height Code (Th / 0.1m単位, 508=Huge)', makeNumberInput(entry.height, { min: 0, max: 511 }, (v) => { entry.height = v; })),
        makeField('Day Offset', makeSelect([[0, 'Same day'], [1, 'Next day']], entry.dayOffset, (v) => { entry.dayOffset = Number(v); })),
        makeField(`Hour (${tzLabel()})`, makeNumberInput(entry.hour, { min: 0, max: 31 }, (v) => { entry.hour = v; }), { labelExtra: makeJstCheckbox() }),
        makeField('Minute (UTC)', makeNumberInput(entry.minute, { min: 0, max: 63 }, (v) => { entry.minute = v; })),
      ]),
    }));
  } else if (s.dc === 8) {
    const vol = s.volcano;
    bodyGrid.appendChild(makeField('活動時刻の曖昧さ (Td)', makeSelect(t.ambiguity_of_activity_time, vol.ambiguity, (v) => { vol.ambiguity = Number(v); })));
    bodyGrid.appendChild(makeField('噴火警報コード (Dw)', makeSelect(t.volcanic_warning_code, vol.warningCode, (v) => { vol.warningCode = Number(v); })));
    bodyGrid.appendChild(makeField('火山名 (Vo)', makeSearchableSelect(t.volcano_name, vol.volcano, (v) => { vol.volcano = Number(v); }), { full: true }));
    bodyGrid.appendChild(makeDhmInputs(vol.activityTime, '火山活動時刻 (Ot)'));
    const lgEntries = vol.localGovernments.map((code) => ({ code }));
    bodyGrid.appendChild(renderRepeatableEntries({
      title: '対象市町村 (Lg / 最大5件)',
      entries: lgEntries,
      max: 5,
      createNew: () => ({ code: 1310100 }),
      onMutate: () => { vol.localGovernments = lgEntries.map((x) => x.code); },
      renderRow: (entry) => makeField(
        '市町村 (Lg)',
        makeSearchableSelect(t.local_government, entry.code, (v) => {
          entry.code = Number(v);
          vol.localGovernments = lgEntries.map((x) => x.code);
        })
      ),
    }));
  } else if (s.dc === 9) {
    const af = s.ashFall;
    bodyGrid.appendChild(makeField('降灰予報種別 (Dw1)', makeSelect(t.ash_fall_warning_type, af.warningType, (v) => { af.warningType = Number(v); })));
    bodyGrid.appendChild(makeField('火山名 (Vo)', makeSearchableSelect(t.volcano_name, af.volcano, (v) => { af.volcano = Number(v); })));
    bodyGrid.appendChild(makeDhmInputs(af.activityTime, '噴火時刻 (Ot)'));
    bodyGrid.appendChild(renderRepeatableEntries({
      title: '降灰対象市町村 (最大4件)',
      entries: af.entries,
      max: 4,
      createNew: () => ({ expectedTime: 1, warningCode: 1, localGovernment: 1310100 }),
      renderRow: (entry) => el('div', { className: 'form-grid' }, [
        makeField('予想時間 (Ho)', makeSelect(t.expected_ash_fall_time, entry.expectedTime, (v) => { entry.expectedTime = Number(v); })),
        makeField('降灰量階級 (Dw2)', makeSelect(t.ash_fall_warning_code, entry.warningCode, (v) => { entry.warningCode = Number(v); })),
        makeField('市町村 (Lg)', makeSearchableSelect(t.local_government, entry.localGovernment, (v) => { entry.localGovernment = Number(v); }), { full: true }),
      ]),
    }));
  } else if (s.dc === 10) {
    const wx = s.weather;
    bodyGrid.appendChild(makeField('発表/解除区分 (Ar)', makeSelect(t.weather_warning_state, wx.warningState, (v) => { wx.warningState = Number(v); }), { full: true }));
    bodyGrid.appendChild(renderRepeatableEntries({
      title: '気象災害種別・予報区 (最大6件)',
      entries: wx.entries,
      max: 6,
      createNew: () => ({ subCategory: 1, region: 130010 }),
      renderRow: (entry) => el('div', { className: 'form-grid' }, [
        makeField('気象災害種別 (Ww)', makeSelect(t.weather_sub_category, entry.subCategory, (v) => { entry.subCategory = Number(v); })),
        makeField('気象予報区 (Pl)', makeSearchableSelect(t.weather_forecast_region, entry.region, (v) => { entry.region = Number(v); })),
      ]),
    }));
  } else if (s.dc === 11) {
    const fl = s.flood;
    bodyGrid.appendChild(renderRepeatableEntries({
      title: '洪水警報レベル・指定河川 (最大3件)',
      entries: fl.entries,
      max: 3,
      createNew: () => ({ level: 3, region: 830303000101 }),
      renderRow: (entry) => el('div', { className: 'form-grid' }, [
        makeField('警報レベル (Lv)', makeSelect(t.flood_warning_level, entry.level, (v) => { entry.level = Number(v); })),
        makeField('洪水予報河川 (Pl)', makeSearchableSelect(t.flood_forecast_region, entry.region, (v) => { entry.region = Number(v); }), { full: true }),
      ]),
    }));
  } else if (s.dc === 12) {
    const ty = s.typhoon;
    bodyGrid.appendChild(makeDhmInputs(ty.referenceTime, '基準時刻 (Rt)'));
    bodyGrid.appendChild(makeField('基準時刻種別 (Dt)', makeSelect(t.typhoon_reference_time_type, ty.referenceTimeType, (v) => { ty.referenceTimeType = Number(v); })));
    bodyGrid.appendChild(makeField('経過時間 (Du / 時間)', makeNumberInput(ty.elapsedTime, { min: 0, max: 127 }, (v) => { ty.elapsedTime = v; })));
    bodyGrid.appendChild(makeField('台風番号 (Tn)', makeNumberInput(ty.number, { min: 1, max: 99 }, (v) => { ty.number = v; })));
    bodyGrid.appendChild(makeField('大きさ階級 (Sr)', makeSelect(t.typhoon_scale_category, ty.scale, (v) => { ty.scale = Number(v); })));
    bodyGrid.appendChild(makeField('強さ階級 (Lc)', makeSelect(t.typhoon_intensity_category, ty.intensity, (v) => { ty.intensity = Number(v); })));
    bodyGrid.appendChild(makeField('中心気圧 (Pr / hPa)', makeNumberInput(ty.pressure, { min: 0, max: 1100 }, (v) => { ty.pressure = v; })));
    bodyGrid.appendChild(makeField('最大風速 (W1 / m/s)', makeNumberInput(ty.maxWind, { min: 0, max: 105 }, (v) => { ty.maxWind = v; })));
    bodyGrid.appendChild(makeField('最大瞬間風速 (W2 / m/s)', makeNumberInput(ty.maxGust, { min: 0, max: 105 }, (v) => { ty.maxGust = v; })));
    bodyGrid.appendChild(makeCoordInputs(ty.coords, '台風中心'));
  } else if (s.dc === 14) {
    const mr = s.marine;
    bodyGrid.appendChild(renderRepeatableEntries({
      title: '海上警報・予報区 (最大8件)',
      entries: mr.entries,
      max: 8,
      createNew: () => ({ warningCode: 1, region: 3000 }),
      renderRow: (entry) => el('div', { className: 'form-grid' }, [
        makeField('海上警報コード (Dw)', makeSelect(t.marine_warning_code, entry.warningCode, (v) => { entry.warningCode = Number(v); })),
        makeField('海上予報区 (Pl)', makeSearchableSelect(t.marine_forecast_region, entry.region, (v) => { entry.region = Number(v); })),
      ]),
    }));
  }

  const detailCard = el('div', { className: 'card' }, [
    el('div', { className: 'card-header-row' }, [
      el('h2', { text: `2. ${dcName} 詳細パラメータ` }),
    ]),
    bodyGrid,
  ]);

  root.appendChild(headerCard);
  root.appendChild(detailCard);
}

// --- Repeatable entry helper ---
function renderRepeatableEntries({ title, entries, max, createNew, renderRow, onMutate }) {
  const container = el('div', { className: 'field full' });
  const addBtn = el('button', {
    type: 'button',
    className: 'btn-small',
    text: `+ 項目を追加 (${entries.length}/${max})`,
    onClick: () => {
      if (entries.length >= max) return;
      entries.push(createNew());
      if (onMutate) onMutate();
      renderForm();
      updateOutput();
    },
  });
  if (entries.length >= max) addBtn.disabled = true;

  const list = el('div', { className: 'entry-list' });
  entries.forEach((entry, idx) => {
    const removeBtn = el('button', {
      type: 'button',
      className: 'btn-danger-small',
      text: '削除',
      onClick: () => {
        entries.splice(idx, 1);
        if (onMutate) onMutate();
        renderForm();
        updateOutput();
      },
    });
    list.appendChild(
      el('div', { className: 'entry-row' }, [
        el('div', { className: 'entry-row-head' }, [
          el('span', { text: `#${idx + 1}` }),
          removeBtn,
        ]),
        renderRow(entry, idx),
      ])
    );
  });

  container.appendChild(el('div', { className: 'card-header-row' }, [el('label', { text: title }), addBtn]));
  container.appendChild(list);
  return container;
}

// --- DCX Form Builder ---
function renderDcxForm(root) {
  const s = appState.dcx;
  const t = appState.tables.dcx;

  const dcxModes = [
    ['j_alert', 'J-Alert (国民保護・緊急情報 / A2=111, A3=2or3)'],
    ['l_alert', 'L-Alert (災害情報共有・避難指示 / A2=111, A3=1)'],
    ['local_gov', '自治体情報 (MT情報 + 追加楕円 / A2=111, A3=4)'],
    ['outside_japan', '国外向け (Outside Japan / 国際CAMF)'],
    ['null_msg', 'Null メッセージ (空きフレーム / 試験用)'],
  ];

  // Card 1: L1S & DCX Mode
  const headerCard = el('div', { className: 'card' }, [
    el('div', { className: 'card-header-row' }, [
      el('h2', { text: '1. DCX (MT=44) フレーム & 配信モード' }),
    ]),
    el('div', { className: 'form-grid' }, [
      makeField('配信モード', makeSelect(dcxModes, s.mode, (v) => {
        s.mode = v;
        if (v === 'j_alert') { s.a2 = 111; s.a3 = 2; s.a9 = 1; }
        else if (v === 'l_alert') { s.a2 = 111; s.a3 = 1; s.a9 = 1; }
        else if (v === 'local_gov') { s.a2 = 111; s.a3 = 4; s.a9 = 1; }
        else if (v === 'outside_japan') { if (s.a2 === 111) s.a2 = 10; s.a3 = 1; s.a9 = 0; }
        renderForm();
      }), { full: true }),
      makeField('プリアンブル (PAB)', makeSelect(PREAMBLES.map((p) => [p.code, p.label]), s.preamble, (v) => { s.preamble = Number(v); })),
      makeField('衛星ID ($QZQSM用)', makeSelect(SATELLITE_IDS.map((sat) => [sat.id, sat.label]), s.satelliteId, (v) => { s.satelliteId = Number(v); })),
      makeField('衛星指定マスク種別 (SDMT)', makeSelect([[0, '日本国内/国外向け区分'], [1, 'MT44送信状態']], s.sdmt, (v) => { s.sdmt = Number(v); })),
      makeField('衛星指定マスク (SDM / 0-511)', makeNumberInput(s.sdm, { min: 0, max: 511 }, (v) => { s.sdm = v; }), { hint: '9衛星ビットマスク' }),
    ]),
  ]);

  root.appendChild(headerCard);

  if (s.mode === 'null_msg') {
    root.appendChild(el('div', { className: 'card' }, [
      el('h2', { text: 'Null メッセージ' }),
      el('p', {
        className: 'card-desc',
        text: 'Null メッセージでは国コード A2=111 (Japan) のみ設定され、その他の CAMF・拡張フィールド・バージョンはすべて 0 で生成されます。',
      }),
    ]));
    return;
  }

  // Card 2: CAMF A1..A11
  const camfGrid = el('div', { className: 'form-grid' });
  camfGrid.appendChild(makeField('メッセージ種別 (A1)', makeSelect(t.a1, s.a1, (v) => { s.a1 = Number(v); })));

  if (s.mode === 'outside_japan') {
    camfGrid.appendChild(makeField('国・地域 (A2)', makeSearchableSelect(t.a2, s.a2, (v) => {
      s.a2 = Number(v);
      renderForm();
    })));
    const a3Table = t.a3_map[String(s.a2)];
    if (a3Table) {
      camfGrid.appendChild(makeField('配信機関ID (A3)', makeSelect(a3Table, s.a3, (v) => { s.a3 = Number(v); })));
    } else {
      camfGrid.appendChild(makeField('配信機関ID (A3 / 0-31)', makeNumberInput(s.a3, { min: 0, max: 31 }, (v) => { s.a3 = v; })));
    }
  } else if (s.mode === 'j_alert') {
    camfGrid.appendChild(makeField('配信機関ID (A3)', makeSelect([
      [2, '消防庁 (FDMA)'],
      [3, '関係省庁 (Related Ministries)'],
    ], s.a3, (v) => { s.a3 = Number(v); })));
  }

  camfGrid.appendChild(makeField('災害カテゴリ・種別 (A4)', makeSearchableSelect(t.a4, s.a4, (v) => { s.a4 = Number(v); }), { full: true }));
  camfGrid.appendChild(makeField('深刻度 (A5)', makeSelect(t.a5, s.a5, (v) => { s.a5 = Number(v); })));
  camfGrid.appendChild(makeField('継続時間 (A8)', makeSelect(t.a8, s.a8, (v) => { s.a8 = Number(v); })));
  camfGrid.appendChild(makeField('発生週 (A6)', makeSelect(t.a6, s.a6, (v) => { s.a6 = Number(v); })));
  camfGrid.appendChild(makeCamfOnsetInputs(s));
  camfGrid.appendChild(makeField('ライブラリ種別 (A9)', makeSelect(t.a9, s.a9, (v) => {
    s.a9 = Number(v);
    renderForm();
  })));
  camfGrid.appendChild(makeField('ライブラリバージョン (A10)', makeSelect(t.a10, s.a10, (v) => { s.a10 = Number(v); })));

  if (s.a9 === 1 && s.a2 === 111) {
    camfGrid.appendChild(makeField('避難行動指示 日本語ライブラリ (A11)', makeSearchableSelect(t.a11_ja, s.a11Ja, (v) => { s.a11Ja = Number(v); }), { full: true }));
  } else {
    camfGrid.appendChild(makeField('国際ライブラリ List A (A11 上位5bit)', makeSelect(t.a11_intl_a, s.a11IntlA, (v) => { s.a11IntlA = Number(v); }), { full: true }));
    camfGrid.appendChild(makeField('国際ライブラリ List B (A11 下位5bit)', makeSelect(t.a11_intl_b, s.a11IntlB, (v) => { s.a11IntlB = Number(v); }), { full: true }));
  }

  root.appendChild(el('div', { className: 'card' }, [
    el('div', { className: 'card-header-row' }, [
      el('h2', { text: '2. CAMF 基本情報 (A1〜A11)' }),
    ]),
    camfGrid,
  ]));

  // Card 3: Target Area / Geometry / Extended fields
  const geoGrid = el('div', { className: 'form-grid' });

  if (s.mode === 'j_alert') {
    geoGrid.appendChild(makeField(
      '対象地域リスト種別 (Ex8)',
      makeSelect([
        ['pref', '都道府県ビットマスク (47都道府県から複数選択)'],
        ['city', '市町村コード指定 (最大4件)'],
      ], s.jAlertListType, (v) => {
        s.jAlertListType = v;
        renderForm();
      }),
      { full: true }
    ));

    if (s.jAlertListType === 'pref') {
      const selected = new Set(s.jAlertPrefectures);
      const prefGrid = el('div', { className: 'check-grid' });
      for (const [bit, name] of t.ex9_prefs) {
        const cb = el('input', { type: 'checkbox' });
        cb.checked = selected.has(bit);
        cb.addEventListener('change', () => {
          if (cb.checked) selected.add(bit);
          else selected.delete(bit);
          s.jAlertPrefectures = [...selected].sort((a, b) => a - b);
          updateOutput();
        });
        prefGrid.appendChild(el('label', { className: 'check-item' }, [cb, el('span', { text: name })]));
      }
      const clearBtn = el('button', {
        type: 'button',
        className: 'btn-small',
        text: '選択をすべて解除',
        onClick: () => {
          s.jAlertPrefectures = [];
          renderForm();
          updateOutput();
        },
      });
      geoGrid.appendChild(el('div', { className: 'field full' }, [
        el('div', { className: 'card-header-row' }, [
          el('label', { text: '対象都道府県 (Ex9)' }),
          clearBtn,
        ]),
        prefGrid,
      ]));
    } else {
      const cityEntries = s.jAlertCities.map((code) => ({ code }));
      geoGrid.appendChild(renderRepeatableEntries({
        title: '対象市町村コード (Ex9 / 最大4件)',
        entries: cityEntries,
        max: 4,
        createNew: () => ({ code: 13101 }),
        onMutate: () => { s.jAlertCities = cityEntries.map((x) => x.code); },
        renderRow: (entry) => makeField(
          '市町村コード',
          makeSearchableSelect(t.ex1_ja, entry.code, (v) => {
            entry.code = Number(v);
            s.jAlertCities = cityEntries.map((x) => x.code);
          })
        ),
      }));
    }
  } else {
    // L-Alert / Local Gov / Outside Japan
    if (s.mode === 'l_alert') {
      const cb = el('input', { type: 'checkbox' });
      cb.checked = Boolean(s.lAlertUseEllipse);
      cb.addEventListener('change', () => {
        s.lAlertUseEllipse = cb.checked;
        renderForm();
        updateOutput();
      });
      geoGrid.appendChild(el('div', { className: 'field full' }, [
        el('label', { className: 'toggle-line' }, [cb, el('span', { text: '対象地域に主楕円 (A12〜A16) を使用する（オフ時は Ex1 市町村コードを使用）' })]),
      ]));
    }

    if ((s.mode === 'l_alert' && !s.lAlertUseEllipse) || s.mode === 'local_gov') {
      geoGrid.appendChild(makeField(
        '対象地域コード (Ex1)',
        makeSearchableSelect(t.ex1_ja, s.ex1, (v) => { s.ex1 = Number(v); }),
        { full: true }
      ));
    }

    const showMainEllipse = s.mode === 'outside_japan' || s.mode === 'local_gov' || (s.mode === 'l_alert' && s.lAlertUseEllipse);
    if (showMainEllipse) {
      const elp = s.ellipse;
      geoGrid.appendChild(makeField('主楕円 中心緯度 (A12 / -90〜90°)', makeNumberInput(elp.lat, { min: -90, max: 90, step: 0.0001 }, (v) => { elp.lat = v; })));
      geoGrid.appendChild(makeField('主楕円 中心経度 (A13 / -180〜180°)', makeNumberInput(elp.lon, { min: -180, max: 180, step: 0.0001 }, (v) => { elp.lon = v; })));
      geoGrid.appendChild(makeField('主楕円 長半径 (A14 / km)', makeNumberInput(elp.semiMajorKm, { min: 0.22, max: 2500, step: 0.5 }, (v) => { elp.semiMajorKm = v; })));
      geoGrid.appendChild(makeField('主楕円 短半径 (A15 / km)', makeNumberInput(elp.semiMinorKm, { min: 0.22, max: 2500, step: 0.5 }, (v) => { elp.semiMinorKm = v; })));
      geoGrid.appendChild(makeField('主楕円 方位角 (A16 / -90〜87°)', makeNumberInput(elp.azimuth, { min: -90, max: 87, step: 1 }, (v) => { elp.azimuth = v; })));
    }

    if (s.mode === 'local_gov') {
      const addCb = el('input', { type: 'checkbox' });
      addCb.checked = Boolean(s.localGovUseAdditionalEllipse);
      addCb.addEventListener('change', () => {
        s.localGovUseAdditionalEllipse = addCb.checked;
        renderForm();
        updateOutput();
      });
      geoGrid.appendChild(el('div', { className: 'field full' }, [
        el('label', { className: 'toggle-line' }, [addCb, el('span', { text: '追加楕円・避難方向 (Ex2〜Ex7) を設定する' })]),
      ]));

      if (s.localGovUseAdditionalEllipse) {
        const add = s.additionalEllipse;
        geoGrid.appendChild(makeField('避難方向種別 (Ex2)', makeSelect(t.ex2, add.evacuateDirection, (v) => { add.evacuateDirection = Number(v); }), { full: true }));
        geoGrid.appendChild(makeField('追加楕円 中心緯度 (Ex3)', makeNumberInput(add.lat, { min: -90, max: 90, step: 0.0001 }, (v) => { add.lat = v; })));
        geoGrid.appendChild(makeField('追加楕円 中心経度 (Ex4 / 45〜225°)', makeNumberInput(add.lon, { min: 45, max: 225, step: 0.0001 }, (v) => { add.lon = v; })));
        geoGrid.appendChild(makeField('追加楕円 長半径 (Ex5 / km)', makeNumberInput(add.semiMajorKm, { min: 0.22, max: 2500, step: 0.5 }, (v) => { add.semiMajorKm = v; })));
        geoGrid.appendChild(makeField('追加楕円 短半径 (Ex6 / km)', makeNumberInput(add.semiMinorKm, { min: 0.22, max: 2500, step: 0.5 }, (v) => { add.semiMinorKm = v; })));
        geoGrid.appendChild(makeField('追加楕円 方位角 (Ex7 / -90〜88°)', makeNumberInput(add.azimuth, { min: -90, max: 88, step: 1 }, (v) => { add.azimuth = v; })));
      }
    }

    geoGrid.appendChild(makeField('詳細設定種別 (A17)', makeSelect(t.a17, s.a17, (v) => { s.a17 = Number(v); })));
    geoGrid.appendChild(makeField('詳細設定値 (A18 / 0-32767)', makeNumberInput(s.a18Raw, { min: 0, max: 32767 }, (v) => { s.a18Raw = v; })));
  }

  root.appendChild(el('div', { className: 'card' }, [
    el('div', { className: 'card-header-row' }, [
      el('h2', { text: '3. 対象地域・楕円・拡張メッセージ' }),
    ]),
    geoGrid,
  ]));
}

// --- Render Form & Live Output ---
function renderForm() {
  const root = document.getElementById('form-root');
  root.textContent = '';
  if (!appState.tables.dcr || !appState.tables.dcx) return;

  if (appState.protocol === 'dcr') {
    renderDcrForm(root);
  } else {
    renderDcxForm(root);
  }
}

function renderBitMap(fields) {
  const bar = document.getElementById('bit-bar');
  const hoverInfo = document.getElementById('bit-hover-info');
  const tbody = document.getElementById('field-tbody');
  bar.textContent = '';
  tbody.textContent = '';

  // Build gap-filled segments across 0..249
  let cursor = 0;
  const segments = [];
  for (const f of fields) {
    if (f.start > cursor) {
      segments.push({
        start: cursor,
        end: f.start - 1,
        length: f.start - cursor,
        group: 'unused',
        name: 'Spare/Rsv',
        label: '未使用 / 予備ビット (0埋め)',
        display: '0',
      });
    }
    if (f.start >= cursor) {
      segments.push(f);
      cursor = f.end + 1;
    }
  }
  if (cursor < 250) {
    segments.push({
      start: cursor,
      end: 249,
      length: 250 - cursor,
      group: 'unused',
      name: 'Rsv',
      label: '予備ビット',
      display: '0',
    });
  }

  for (const seg of segments) {
    const div = el('div', {
      className: `bit-seg group-${seg.group}`,
      title: `[${seg.start}..${seg.end}] ${seg.name}: ${seg.display}`,
    });
    div.style.width = `${(seg.length / 250) * 100}%`;
    div.addEventListener('mouseenter', () => {
      hoverInfo.textContent = `Bit ${seg.start}–${seg.end} (${seg.length}bit) | ${seg.name} (${seg.label}): ${seg.display}`;
    });
    bar.appendChild(div);
  }

  for (const f of fields) {
    const binPreview = f.binary.length > 24 ? `${f.binary.slice(0, 24)}…` : f.binary;
    tbody.appendChild(
      el('tr', {}, [
        el('td', { text: `${f.start}–${f.end} (${f.length}b)` }),
        el('td', { text: f.name }),
        el('td', {}, [
          el('div', { text: `${f.label}: ${f.display}` }),
          el('span', { className: 'field-sub-bin', text: binPreview }),
        ]),
      ])
    );
  }
}

function updateOutput() {
  if (!appState.tables.dcr || !appState.tables.dcx) return;

  const opts = { useJst: appState.useJst };
  const result =
    appState.protocol === 'dcr'
      ? encodeDcr(appState.dcr, appState.tables.dcr, opts)
      : encodeDcx(appState.dcx, appState.tables.dcx, opts);

  document.getElementById('out-nmea').value = result.nmea;
  document.getElementById('out-hex63').value = result.hex63;
  document.getElementById('out-hex64').value = result.hex64;
  document.getElementById('out-hex-spaced').value = result.hexSpaced ?? (result.hex64.match(/.{2}/g)?.join(' ') || '');
  document.getElementById('out-bin250').value = result.binary250;
  document.getElementById('meta-crc').textContent = `0x${result.crcHex}`;
  document.getElementById('meta-nmea-cs').textContent = `*${result.nmeaChecksum}`;

  renderBitMap(result.fields);
}

function setProtocol(protocol) {
  appState.protocol = protocol;
  document.querySelectorAll('.tab-btn').forEach((btn) => {
    const active = btn.dataset.protocol === protocol;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-selected', String(active));
  });
  renderForm();
  updateOutput();
}

function initPresets() {
  const container = document.getElementById('preset-buttons');
  for (const preset of PRESETS) {
    const btn = el('button', {
      type: 'button',
      className: 'preset-chip',
      text: preset.label,
      onClick: () => {
        if (preset.protocol === 'dcr') {
          appState.dcr = preset.apply(appState.useJst);
          setProtocol('dcr');
        } else {
          appState.dcx = preset.apply(appState.useJst);
          setProtocol('dcx');
        }
      },
    });
    container.appendChild(btn);
  }
}

function initCopyButtons() {
  document.querySelectorAll('.btn-copy').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const target = document.getElementById(btn.dataset.copyTarget);
      if (!target) return;
      try {
        await navigator.clipboard.writeText(target.value);
      } catch {
        target.select();
        document.execCommand('copy');
      }
      const prev = btn.textContent;
      btn.textContent = 'コピー完了';
      btn.classList.add('copied');
      setTimeout(() => {
        btn.textContent = prev;
        btn.classList.remove('copied');
      }, 1400);
    });
  });
}

function shiftDhmFields(dhm, baseMonth, deltaHours) {
  if (!dhm || dhm.day < 1 || dhm.day > 31 || dhm.hour > 23 || dhm.minute > 59) return;
  const year = new Date().getUTCFullYear();
  const d = new Date(Date.UTC(year, baseMonth - 1, dhm.day, dhm.hour, dhm.minute) + deltaHours * 3600 * 1000);
  dhm.day = d.getUTCDate();
  dhm.hour = d.getUTCHours();
  dhm.minute = d.getUTCMinutes();
}

function shiftArrivalEntries(entries, deltaHours) {
  for (const e of entries || []) {
    if (e.hour > 23 || e.minute > 59) continue;
    const total = (e.dayOffset ? 1440 : 0) + e.hour * 60 + e.minute + deltaHours * 60;
    if (total < 0) {
      e.dayOffset = 0;
      e.hour = Math.floor((total + 1440) / 60);
    } else {
      e.dayOffset = total >= 1440 ? 1 : 0;
      e.hour = Math.floor((total % 1440) / 60);
    }
  }
}

function shiftAllStateTimes(toJst) {
  const deltaHours = toJst ? 9 : -9;
  const dcr = appState.dcr;
  const rt = dcr.reportTime;
  const baseMonth = rt.month;
  const year = new Date().getUTCFullYear();
  const shiftedRt = new Date(Date.UTC(year, rt.month - 1, rt.day, rt.hour, rt.minute) + deltaHours * 3600 * 1000);
  rt.month = shiftedRt.getUTCMonth() + 1;
  rt.day = shiftedRt.getUTCDate();
  rt.hour = shiftedRt.getUTCHours();
  rt.minute = shiftedRt.getUTCMinutes();

  shiftDhmFields(dcr.eew.occurrenceTime, baseMonth, deltaHours);
  shiftDhmFields(dcr.hypocenter.occurrenceTime, baseMonth, deltaHours);
  shiftDhmFields(dcr.seismicIntensity.occurrenceTime, baseMonth, deltaHours);
  shiftDhmFields(dcr.volcano.activityTime, baseMonth, deltaHours);
  shiftDhmFields(dcr.ashFall.activityTime, baseMonth, deltaHours);
  shiftDhmFields(dcr.typhoon.referenceTime, baseMonth, deltaHours);
  shiftArrivalEntries(dcr.tsunami.entries, deltaHours);
  shiftArrivalEntries(dcr.nwPacificTsunami.entries, deltaHours);

  const a7 = appState.dcx.a7;
  if (a7 >= 1 && a7 <= 10080) {
    appState.dcx.a7 = ((a7 - 1 + deltaHours * 60 + 10080) % 10080) + 1;
  }
}

async function init() {
  document.querySelectorAll('.tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => setProtocol(btn.dataset.protocol));
  });
  initPresets();
  initCopyButtons();

  try {
    const [dcrRes, dcxRes] = await Promise.all([
      fetch('./data/dcr-tables.json'),
      fetch('./data/dcx-tables.json'),
    ]);
    appState.tables.dcr = await dcrRes.json();
    appState.tables.dcx = await dcxRes.json();
    renderForm();
    updateOutput();
  } catch (err) {
    const root = document.getElementById('form-root');
    root.textContent = '';
    root.appendChild(
      el('div', {
        className: 'card',
        text: `仕様データテーブルの読み込みに失敗しました: ${err.message}`,
      })
    );
  }
}

init();
