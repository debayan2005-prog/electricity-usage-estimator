const copyrightYear = document.getElementById("copyright-year");
if (copyrightYear) copyrightYear.textContent = new Date().getFullYear();

const $ = (selector) => document.querySelector(selector);
const catalogPromise = fetch('/api/config').then(async (response) => {
  if (!response.ok) throw new Error('Could not load appliance and tariff options.');
  return response.json();
});

let config = null;
let currentView = 'dashboard';
let applianceSequence = 0;
const applianceRows = [];
const circuitRows = [];
const diagramComponents = new Map();
const diagramConnections = [];
let diagramSequence = 0;
let diagramMode = 'select';
let diagramSelectedId = null;
let diagramWireStartId = null;
let diagramWireDraft = null;
let diagramDragging = null;
let diagramHistory = [];
let diagramHistoryIndex = -1;
let restoringDiagramHistory = false;
let lastCircuitEstimate = null;
let lastCircuitPayload = null;

function makeSelect(options, value) {
  const select = document.createElement('select');
  for (const option of options) {
    const node = document.createElement('option');
    if (typeof option === 'string') {
      node.value = option;
      node.textContent = option;
    } else {
      node.value = option.value;
      node.textContent = option.label;
    }
    select.append(node);
  }
  if (value !== undefined) select.value = value;
  return select;
}

function makeInput(type, value, attributes = {}) {
  const input = document.createElement('input');
  input.type = type;
  input.value = value;
  for (const [key, val] of Object.entries(attributes)) input[key] = val;
  return input;
}

function makeLabel(text, control) {
  const label = document.createElement('label');
  label.append(document.createTextNode(text));
  label.append(control);
  return label;
}

function addTariffSlabRow(upperUnits = '', rate = '') {
  const row = document.createElement('div');
  row.className = 'tariff-slab-row';
  const upper = makeInput('number', upperUnits, { min: '0.01', max: '1000000', step: '0.01', placeholder: 'No limit' });
  const amount = makeInput('number', rate, { min: '0', max: '100000', step: '0.01', placeholder: 'e.g. 5.20' });
  const remove = document.createElement('button');
  remove.className = 'remove-row';
  remove.type = 'button';
  remove.setAttribute('aria-label', 'Remove tariff slab');
  remove.textContent = '×';
  remove.addEventListener('click', () => {
    if ($('#tariff-slab-rows').children.length > 1) row.remove();
  });
  row.append(upper, amount, remove);
  $('#tariff-slab-rows').append(row);
}

function syncTariffMode() {
  const slabs = $('#rate-mode').value === 'slabs';
  $('#flat-rate-fields').classList.toggle('hidden', slabs);
  $('#slab-rate-fields').classList.toggle('hidden', !slabs);
}

function readTariffSlabs() {
  return [...$('#tariff-slab-rows').querySelectorAll('.tariff-slab-row')].map((row) => {
    const [upper, rate] = row.querySelectorAll('input');
    return {
      upper_units: upper.value.trim() === '' ? null : Number(upper.value),
      rate_rupees_per_unit: Number(rate.value),
    };
  });
}

function addApplianceRow(defaultName = 'Fan') {
  const rowId = applianceSequence++;
  const row = document.createElement('div');
  row.className = 'appliance-row';

  const applianceSelect = makeSelect(Object.keys(config.appliances), defaultName);
  const typeSelect = makeSelect([]);
  const wattsInput = makeInput('number', 0, { min: '0', max: '100000', step: '1' });
  const quantityInput = makeInput('number', 1, { min: '1', max: '1000', step: '1' });
  const hoursInput = makeInput('number', 0, { min: '0', max: '24', step: '0.5' });
  const peakInput = document.createElement('input');
  peakInput.type = 'checkbox';
  peakInput.checked = true;

  const applianceField = makeLabel('Appliance', applianceSelect);
  const typeField = makeLabel('Type', typeSelect);
  const wattsField = makeLabel('Wattage (W)', wattsInput);
  const quantityField = makeLabel('Quantity', quantityInput);
  const hoursField = makeLabel('Hours / day', hoursInput);
  const peakLabel = document.createElement('label');
  peakLabel.className = 'peak-control';
  peakLabel.append(peakInput, document.createTextNode('Include'));
  peakLabel.title = 'Include this appliance in the estimated peak running load.';
  const remove = document.createElement('button');
  remove.className = 'remove-row';
  remove.type = 'button';
  remove.title = 'Remove appliance';
  remove.setAttribute('aria-label', 'Remove appliance');
  remove.textContent = '×';

  row.append(applianceField, typeField, wattsField, quantityField, hoursField, peakLabel, remove);
  $('#appliance-list').append(row);

  function updateVariants() {
    const variants = config.appliances[applianceSelect.value];
    const selectedType = Object.keys(variants)[0];
    typeSelect.replaceChildren();
    for (const variant of Object.keys(variants)) {
      const option = document.createElement('option');
      option.value = variant;
      option.textContent = variant;
      typeSelect.append(option);
    }
    typeSelect.value = selectedType;
    updateWattage();
  }

  function updateWattage() {
    const preset = config.appliances[applianceSelect.value][typeSelect.value];
    wattsInput.value = preset === null ? '' : preset;
    wattsInput.placeholder = preset === null ? 'Enter watts' : '';
  }

  function onChange() {
    updateLoadPreview();
  }

  applianceSelect.addEventListener('change', updateVariants);
  applianceSelect.addEventListener('change', onChange);
  typeSelect.addEventListener('change', updateWattage);
  typeSelect.addEventListener('change', onChange);
  for (const control of [wattsInput, quantityInput, hoursInput, peakInput]) {
    control.addEventListener('input', onChange);
    control.addEventListener('change', onChange);
  }
  remove.addEventListener('click', () => {
    if (applianceRows.length < 2) return;
    const index = applianceRows.findIndex((entry) => entry.row === row);
    if (index >= 0) applianceRows.splice(index, 1);
    row.remove();
    updateLoadPreview();
  });

  applianceRows.push({ row, applianceSelect, typeSelect, wattsInput, quantityInput, hoursInput, peakInput });
  updateVariants();
  updateLoadPreview();
}

function addCircuitElementRow(defaultName = 'Light') {
  const row = document.createElement('div');
  row.className = 'circuit-row';
  const roomInput = makeInput('text', '', { maxlength: '40', required: true, placeholder: 'e.g. Bedroom, Living room, Office' });
  const circuitInput = makeInput('text', defaultName === 'Light' ? 'Lighting circuit' : 'General circuit', { maxlength: '40', required: true });
  const applianceSelect = makeSelect(Object.keys(config.appliances), defaultName);
  const typeSelect = makeSelect([]);
  const wattsInput = makeInput('number', 9, { min: '1', max: '100000', step: '1' });
  const quantityInput = makeInput('number', 1, { min: '1', max: '1000', step: '1' });
  const lengthInput = makeInput('number', 10, { min: '1', max: '500', step: '1' });
  const remove = document.createElement('button');
  remove.className = 'remove-row';
  remove.type = 'button';
  remove.title = 'Remove element';
  remove.setAttribute('aria-label', 'Remove element');
  remove.textContent = '×';
  row.append(
    makeLabel('Room', roomInput), makeLabel('Circuit name', circuitInput),
    makeLabel('Appliance', applianceSelect), makeLabel('Type', typeSelect),
    makeLabel('Watts each', wattsInput), makeLabel('Quantity', quantityInput),
    makeLabel('Route (m)', lengthInput), remove,
  );
  $('#circuit-elements').append(row);

  function updateVariants() {
    const variants = config.appliances[applianceSelect.value];
    typeSelect.replaceChildren();
    for (const variant of Object.keys(variants)) {
      const option = document.createElement('option');
      option.value = variant;
      option.textContent = variant;
      typeSelect.append(option);
    }
    typeSelect.selectedIndex = 0;
    updateWattage();
  }
  function updateWattage() {
    const preset = config.appliances[applianceSelect.value][typeSelect.value];
    wattsInput.value = preset === null ? '' : preset;
    wattsInput.placeholder = preset === null ? 'Enter watts' : '';
  }
  applianceSelect.addEventListener('change', updateVariants);
  typeSelect.addEventListener('change', updateWattage);
  remove.addEventListener('click', () => {
    if (circuitRows.length < 2) return;
    const index = circuitRows.findIndex((entry) => entry.row === row);
    if (index >= 0) circuitRows.splice(index, 1);
    row.remove();
  });
  circuitRows.push({ row, roomInput, circuitInput, applianceSelect, typeSelect, wattsInput, quantityInput, lengthInput });
  updateVariants();
}

function getAppliances() {
  return applianceRows.map((entry) => ({
    appliance: entry.applianceSelect.value,
    variant: entry.typeSelect.value,
    watts: Number(entry.wattsInput.value || 0),
    quantity: Number(entry.quantityInput.value || 1),
    hours_per_day: Number(entry.hoursInput.value || 0),
    counts_in_peak: entry.peakInput.checked,
  }));
}

function localSummary() {
  const appliances = getAppliances();
  const connected = appliances.reduce((sum, item) => sum + item.watts * item.quantity, 0) / 1000;
  const peak = appliances.filter((item) => item.counts_in_peak).reduce((sum, item) => sum + item.watts * item.quantity, 0) / 1000;
  const suggested = peak ? Math.ceil(peak * 1.2 * 2) / 2 : 0;
  const kwh = appliances.reduce((sum, item) => sum + item.watts * item.quantity * item.hours_per_day * 30 / 1000, 0);
  return { connected, peak, suggested, kva: suggested / 0.9, kwh };
}

function updateLoadPreview() {
  const summary = localSummary();
  $('#connected-load').innerHTML = `${summary.connected.toFixed(2)} <small>kW</small>`;
  $('#peak-load').innerHTML = `${summary.peak.toFixed(2)} <small>kW</small>`;
  $('#suggested-load').innerHTML = `${summary.suggested.toFixed(1)} <small>kW</small>`;
  $('#suggested-kva').innerHTML = `${summary.kva.toFixed(2)} <small>kVA</small>`;
}

function setStatus(message = '', isError = false) {
  const status = $('#status-message');
  status.textContent = message;
  status.classList.toggle('hidden', !message);
  status.classList.toggle('error', isError);
}

function setDiagramStatus(message) {
  $('#diagram-status').textContent = message;
}

function setDiagramMode(mode) {
  diagramMode = mode;
  if (diagramWireDraft) diagramWireDraft.line.remove();
  diagramWireDraft = null;
  diagramWireStartId = null;
  document.querySelectorAll('.diagram-node').forEach((node) => node.classList.remove('diagram-wire-start'));
  $('#diagram-place').classList.toggle('toolbar-active', mode === 'place');
  $('#diagram-wire').classList.toggle('toolbar-active', mode === 'wire');
  $('#diagram-select').classList.toggle('toolbar-active', mode === 'select');
  if (mode === 'place') setDiagramStatus('Click an open spot on the canvas to place the selected symbol.');
  else if (mode === 'wire') setDiagramStatus('Click the first symbol, then the second symbol to connect them.');
  else setDiagramStatus('Select and drag symbols to arrange them.');
}

function diagramPoint(event) {
  const bounds = $('#diagram-canvas').getBoundingClientRect();
  return {
    x: Math.max(20, Math.min(940, Math.round(((event.clientX - bounds.left) * 960 / bounds.width) / 20) * 20)),
    y: Math.max(20, Math.min(540, Math.round(((event.clientY - bounds.top) * 560 / bounds.height) / 20) * 20)),
  };
}

function svgElement(name, attributes = {}) {
  const element = document.createElementNS('http://www.w3.org/2000/svg', name);
  for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value);
  return element;
}

const diagramSymbolNames = {
  light: 'Light', fan: 'Fan', exhaust_fan: 'Exhaust fan', switch: 'Switch', regulator: 'Fan regulator',
  socket6: '6A socket', socket16: '16A socket', ac_point: 'AC point', geyser: 'Geyser point',
  bell_push: 'Bell push', bell: 'Bell', main_switch: 'Main switch', mcb: 'MCB', rccb: 'RCCB',
  fuse: 'Fuse', meter: 'Energy meter', db: 'Distribution board', inverter: 'Inverter',
  changeover: 'Changeover switch', junction: 'Junction box', earth: 'Earth terminal', neutral: 'Neutral link',
};

function nextDiagramLabel(symbol) {
  const base = diagramSymbolNames[symbol] || 'Component';
  const used = [...diagramComponents.values()].filter((item) => item.symbol === symbol).map((item) => item.label);
  let suffix = used.length + 1;
  while (used.includes(`${base} ${suffix}`)) suffix += 1;
  return `${base} ${suffix}`;
}

function makeDiagramNode(symbol, x, y, label, restoredId = null) {
  const id = restoredId || `diagram-node-${diagramSequence++}`;
  const node = svgElement('g', { class: 'diagram-node', transform: `translate(${x} ${y})`, 'data-id': id, tabindex: '0' });
  const addShape = (name, attributes) => node.append(svgElement(name, { class: 'diagram-node-shape', ...attributes }));
  const addMark = (name, attributes) => node.append(svgElement(name, attributes));
  if (symbol === 'light') {
    addShape('circle', { cx: '0', cy: '0', r: '18' });
    addMark('path', { d: 'M-10 -10 L10 10 M10 -10 L-10 10', class: 'diagram-mark' });
  } else if (symbol === 'fan' || symbol === 'exhaust_fan') {
    addShape('circle', { cx: '0', cy: '0', r: '19' });
    addMark('circle', { cx: '0', cy: '0', r: '3', class: 'diagram-mark-fill' });
    addMark('path', { d: 'M0 -3 C-8 -20 -2 -21 2 -18 C6 -14 2 -7 0 -3 M3 1 C21 -3 20 4 16 7 C11 10 5 4 3 1 M-2 2 C-13 15 -18 10 -16 5 C-13 0 -5 1 -2 2', class: 'diagram-mark' });
  } else if (symbol === 'switch') {
    addShape('rect', { x: '-22', y: '-14', width: '44', height: '28', rx: '5' });
    addMark('path', { d: 'M-12 4 L8 -7 M10 -7 L13 -7', class: 'diagram-mark' });
  } else if (symbol === 'socket6' || symbol === 'socket16') {
    addShape('circle', { cx: '0', cy: '0', r: '19' });
    addMark('path', { d: 'M-6 -5 L-6 2 M6 -5 L6 2 M-4 9 L4 9', class: 'diagram-mark' });
    const text = svgElement('text', { x: '0', y: '30', 'text-anchor': 'middle', class: 'diagram-small-text' });
    text.textContent = symbol === 'socket6' ? '6A' : '16A';
    node.append(text);
  } else if (symbol === 'mcb' || symbol === 'rccb' || symbol === 'fuse' || symbol === 'meter' || symbol === 'db' || symbol === 'regulator' || symbol === 'ac_point' || symbol === 'geyser' || symbol === 'inverter' || symbol === 'changeover' || symbol === 'main_switch' || symbol === 'bell') {
    const boxText = {
      mcb: 'MCB', rccb: 'RCCB', fuse: 'FUSE', meter: 'METER', db: 'DB', regulator: 'REG',
      ac_point: 'AC', geyser: 'GEYSER', inverter: 'UPS', changeover: 'CO', main_switch: 'DP', bell: 'BELL',
    }[symbol];
    const width = boxText.length > 4 ? 70 : 56;
    addShape('rect', { x: String(-width / 2), y: '-18', width: String(width), height: '36', rx: '5' });
    const text = svgElement('text', { x: '0', y: '4', 'text-anchor': 'middle', class: 'diagram-symbol-text' });
    text.textContent = boxText;
    node.append(text);
  } else if (symbol === 'bell_push') {
    addShape('rect', { x: '-22', y: '-14', width: '44', height: '28', rx: '5' });
    const text = svgElement('text', { x: '0', y: '4', 'text-anchor': 'middle', class: 'diagram-symbol-text' });
    text.textContent = 'BP';
    node.append(text);
  } else if (symbol === 'earth') {
    addShape('path', { d: 'M0 -19 L0 3 M-14 3 L14 3 M-9 9 L9 9 M-4 15 L4 15' });
  } else if (symbol === 'neutral') {
    addShape('rect', { x: '-24', y: '-13', width: '48', height: '26', rx: '4' });
    const text = svgElement('text', { x: '0', y: '4', 'text-anchor': 'middle', class: 'diagram-symbol-text' });
    text.textContent = 'N';
    node.append(text);
  } else if (symbol === 'junction') {
    addShape('circle', { cx: '0', cy: '0', r: '8' });
    addMark('circle', { cx: '0', cy: '0', r: '4', class: 'diagram-mark-fill' });
  }
  const labelText = svgElement('text', { x: '0', y: '38', 'text-anchor': 'middle', class: 'diagram-node-label' });
  labelText.textContent = label || symbol;
  node.append(labelText);
  diagramComponents.set(id, { id, node, x, y, symbol, label: label || symbol });
  $('#diagram-nodes').append(node);
  selectDiagramNode(id);
  return id;
}

function selectDiagramNode(id) {
  diagramSelectedId = id;
  document.querySelectorAll('.diagram-node').forEach((node) => node.classList.toggle('diagram-selected', node.dataset.id === id));
}

function updateDiagramWires() {
  for (const connection of diagramConnections) {
    const from = diagramComponents.get(connection.from);
    const to = diagramComponents.get(connection.to);
    if (!from || !to) continue;
    const points = [{ x: from.x, y: from.y }, ...(connection.via || []), { x: to.x, y: to.y }];
    connection.line.setAttribute('points', points.map((point) => `${point.x},${point.y}`).join(' '));
  }
  if (diagramWireDraft) {
    const from = diagramComponents.get(diagramWireDraft.from);
    if (from) {
      const points = [{ x: from.x, y: from.y }, ...diagramWireDraft.via];
      if (diagramWireDraft.preview) points.push(diagramWireDraft.preview);
      if (points.length === 1) points.push(points[0]);
      diagramWireDraft.line.setAttribute('points', points.map((point) => `${point.x},${point.y}`).join(' '));
    }
  }
}

function diagramSnapshot() {
  return JSON.stringify({
    sequence: diagramSequence,
    nodes: [...diagramComponents.values()].map(({ id, x, y, symbol, label }) => ({ id, x, y, symbol, label })),
    connections: diagramConnections.map(({ from, to, via }) => ({ from, to, via })),
  });
}

function persistDiagram() {
  try {
    localStorage.setItem('wattwise-household-diagram-v1', diagramSnapshot());
    setDiagramStatus('Design saved in this browser. It will be available on this device and browser.');
  } catch (error) {
    setDiagramStatus('Could not save this design in browser storage. Download the SVG to keep a copy.');
  }
}

function updateDiagramHistoryButtons() {
  $('#diagram-undo').disabled = diagramHistoryIndex <= 0;
  $('#diagram-redo').disabled = diagramHistoryIndex >= diagramHistory.length - 1;
}

function saveDiagramHistory() {
  if (restoringDiagramHistory) return;
  const snapshot = diagramSnapshot();
  if (diagramHistory[diagramHistoryIndex] === snapshot) return;
  diagramHistory = diagramHistory.slice(0, diagramHistoryIndex + 1);
  diagramHistory.push(snapshot);
  if (diagramHistory.length > 100) diagramHistory.shift();
  diagramHistoryIndex = diagramHistory.length - 1;
  updateDiagramHistoryButtons();
  try { localStorage.setItem('wattwise-household-diagram-v1', snapshot); } catch (_) { /* Storage can be disabled; editing remains available. */ }
}

function restoreDiagramSnapshot(snapshot) {
  const state = JSON.parse(snapshot);
  restoringDiagramHistory = true;
  diagramComponents.clear();
  diagramConnections.length = 0;
  $('#diagram-nodes').replaceChildren();
  $('#diagram-wires').replaceChildren();
  diagramSequence = state.sequence;
  diagramSelectedId = null;
  for (const node of state.nodes) makeDiagramNode(node.symbol, node.x, node.y, node.label, node.id);
  diagramSelectedId = null;
  document.querySelectorAll('.diagram-node').forEach((node) => node.classList.remove('diagram-selected', 'diagram-wire-start'));
  for (const edge of state.connections) {
    const line = svgElement('polyline', { class: 'diagram-wire' });
    $('#diagram-wires').append(line);
    diagramConnections.push({ from: edge.from, to: edge.to, via: edge.via || [], line });
  }
  updateDiagramWires();
  diagramDragging = null;
  restoringDiagramHistory = false;
  try { localStorage.setItem('wattwise-household-diagram-v1', diagramSnapshot()); } catch (_) { /* The active drawing remains usable without browser storage. */ }
  setDiagramMode('select');
  $('#diagram-label').value = nextDiagramLabel($('#diagram-symbol').value);
  updateDiagramHistoryButtons();
}

function undoDiagramChange() {
  if (diagramHistoryIndex <= 0) return;
  diagramHistoryIndex -= 1;
  restoreDiagramSnapshot(diagramHistory[diagramHistoryIndex]);
  setDiagramStatus('Undid the last diagram change.');
}

function redoDiagramChange() {
  if (diagramHistoryIndex >= diagramHistory.length - 1) return;
  diagramHistoryIndex += 1;
  restoreDiagramSnapshot(diagramHistory[diagramHistoryIndex]);
  setDiagramStatus('Redid the diagram change.');
}

function connectDiagramNodes(firstId, secondId, via = []) {
  if (firstId === secondId || diagramConnections.some((connection) =>
    (connection.from === firstId && connection.to === secondId) || (connection.from === secondId && connection.to === firstId)
  )) return false;
  const line = svgElement('polyline', { class: 'diagram-wire' });
  $('#diagram-wires').append(line);
  diagramConnections.push({ from: firstId, to: secondId, via: [...via], line });
  updateDiagramWires();
  return true;
}

function removeSelectedDiagramNode() {
  if (!diagramSelectedId) return;
  const id = diagramSelectedId;
  diagramComponents.get(id)?.node.remove();
  diagramComponents.delete(id);
  for (let index = diagramConnections.length - 1; index >= 0; index -= 1) {
    if (diagramConnections[index].from === id || diagramConnections[index].to === id) {
      diagramConnections[index].line.remove();
      diagramConnections.splice(index, 1);
    }
  }
  diagramSelectedId = null;
  saveDiagramHistory();
  setDiagramStatus('Selected symbol removed.');
}

function initializeDiagramEditor() {
  const canvas = $('#diagram-canvas');
  canvas.addEventListener('click', (event) => {
    if (diagramMode === 'wire' && diagramWireStartId && !event.target.closest('.diagram-node')) {
      const point = diagramPoint(event);
      const last = diagramWireDraft?.via.at(-1);
      if (!last || last.x !== point.x || last.y !== point.y) diagramWireDraft.via.push(point);
      diagramWireDraft.preview = null;
      updateDiagramWires();
      setDiagramStatus(`Bend point ${diagramWireDraft.via.length} added. Click another point or the destination symbol.`);
      return;
    }
    if (diagramMode !== 'place' || event.target.closest('.diagram-node')) return;
    const point = diagramPoint(event);
    const symbol = $('#diagram-symbol').value;
    makeDiagramNode(symbol, point.x, point.y, $('#diagram-label').value.trim() || nextDiagramLabel(symbol));
    saveDiagramHistory();
    $('#diagram-label').value = nextDiagramLabel(symbol);
    setDiagramStatus('Symbol placed. Click again to place another; press Esc or choose another tool to stop.');
  });
  canvas.addEventListener('pointerdown', (event) => {
    const node = event.target.closest('.diagram-node');
    if (!node) return;
    const id = node.dataset.id;
    if (diagramMode === 'wire') {
      if (!diagramWireStartId) {
        diagramWireStartId = id;
        diagramWireDraft = { from: id, via: [], preview: null, line: svgElement('polyline', { class: 'diagram-wire diagram-wire-draft' }) };
        $('#diagram-wires').append(diagramWireDraft.line);
        updateDiagramWires();
        node.classList.add('diagram-wire-start');
        setDiagramStatus('Start selected. Click the canvas to add bend points, then click the destination symbol.');
      } else {
        const via = diagramWireDraft?.via || [];
        const draftLine = diagramWireDraft?.line;
        const added = connectDiagramNodes(diagramWireStartId, id, via);
        draftLine?.remove();
        diagramWireDraft = null;
        if (added) saveDiagramHistory();
        setDiagramMode('wire');
        setDiagramStatus(added ? 'Routed wire added. Click a new start symbol to draw another.' : 'That connection already exists. Click a start symbol to draw another wire.');
      }
      event.preventDefault();
      return;
    }
    if (diagramMode !== 'select') return;
    selectDiagramNode(id);
    const item = diagramComponents.get(id);
    diagramDragging = { id, startX: item.x, startY: item.y, offsetX: diagramPoint(event).x - item.x, offsetY: diagramPoint(event).y - item.y };
    node.setPointerCapture(event.pointerId);
    event.preventDefault();
  });
  canvas.addEventListener('pointermove', (event) => {
    if (!diagramDragging) {
      if (diagramWireDraft) {
        diagramWireDraft.preview = diagramPoint(event);
        updateDiagramWires();
      }
      return;
    }
    const item = diagramComponents.get(diagramDragging.id);
    if (!item) return;
    const point = diagramPoint(event);
    item.x = Math.max(20, Math.min(940, point.x - diagramDragging.offsetX));
    item.y = Math.max(20, Math.min(540, point.y - diagramDragging.offsetY));
    item.node.setAttribute('transform', `translate(${item.x} ${item.y})`);
    updateDiagramWires();
  });
  canvas.addEventListener('pointerup', () => {
    if (diagramDragging) {
      const item = diagramComponents.get(diagramDragging.id);
      if (item && (item.x !== diagramDragging.startX || item.y !== diagramDragging.startY)) saveDiagramHistory();
    }
    diagramDragging = null;
  });
  $('#diagram-place').addEventListener('click', () => setDiagramMode('place'));
  $('#diagram-symbol').addEventListener('change', (event) => {
    $('#diagram-label').value = nextDiagramLabel(event.target.value);
  });
  $('#diagram-wire').addEventListener('click', () => setDiagramMode('wire'));
  $('#diagram-select').addEventListener('click', () => setDiagramMode('select'));
  $('#diagram-undo').addEventListener('click', undoDiagramChange);
  $('#diagram-redo').addEventListener('click', redoDiagramChange);
  $('#diagram-delete').addEventListener('click', removeSelectedDiagramNode);
  $('#diagram-clear').addEventListener('click', () => {
    diagramComponents.clear();
    diagramConnections.length = 0;
    diagramSelectedId = null;
    $('#diagram-nodes').replaceChildren();
    $('#diagram-wires').replaceChildren();
    $('#diagram-label').value = nextDiagramLabel($('#diagram-symbol').value);
    saveDiagramHistory();
    setDiagramMode('select');
    setDiagramStatus('Drawing cleared.');
  });
  $('#diagram-download').addEventListener('click', () => {
    const serialized = new XMLSerializer().serializeToString(canvas);
    const file = URL.createObjectURL(new Blob([serialized], { type: 'image/svg+xml;charset=utf-8' }));
    const anchor = document.createElement('a');
    anchor.href = file;
    anchor.download = 'wattwise-household-wiring-diagram.svg';
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(file), 1000);
    setDiagramStatus('SVG diagram downloaded.');
  });
  $('#diagram-save').addEventListener('click', persistDiagram);
  $('#diagram-run-circuit').addEventListener('click', runCircuitWorksheetFromDiagram);
  $('#design-report').addEventListener('click', downloadDesignReport);
  $('#diagram-label').value = nextDiagramLabel($('#diagram-symbol').value);
  document.addEventListener('keydown', (event) => {
    if (currentView !== 'diagram') return;
    if (event.key === 'Escape') {
      event.preventDefault();
      setDiagramMode('select');
      diagramSelectedId = null;
      diagramDragging = null;
      document.querySelectorAll('.diagram-node').forEach((node) => node.classList.remove('diagram-selected'));
      setDiagramStatus('Placement or wire mode ended; selection cleared.');
      return;
    }
    if (!(event.ctrlKey || event.metaKey)) return;
    if (event.target.closest('input, select, textarea')) return;
    if (event.key.toLowerCase() === 'z' && !event.shiftKey) {
      event.preventDefault();
      undoDiagramChange();
    } else if (event.key.toLowerCase() === 'y' || (event.key.toLowerCase() === 'z' && event.shiftKey)) {
      event.preventDefault();
      redoDiagramChange();
    }
  });
  try {
    const saved = localStorage.getItem('wattwise-household-diagram-v1');
    if (saved) {
      const state = JSON.parse(saved);
      if (state && Array.isArray(state.nodes) && Array.isArray(state.connections)) {
        restoreDiagramSnapshot(saved);
        diagramHistory = [saved];
        diagramHistoryIndex = 0;
        updateDiagramHistoryButtons();
        setDiagramStatus('Restored the design saved in this browser.');
      } else {
        saveDiagramHistory();
      }
    } else {
      saveDiagramHistory();
    }
  } catch (_) {
    setDiagramStatus('A saved design could not be read. Start a new drawing or download a backup.');
  }
}

async function runCircuitWorksheetFromDiagram() {
  const payload = getCircuitPayload();
  if (!validCircuitPayload(payload)) {
    setDiagramStatus('Check the room, circuit, wattage and route fields, plus voltage, power factor and correction factor.', true);
    return;
  }
  const button = $('#diagram-run-circuit');
  const returnView = currentView;
  button.disabled = true;
  button.textContent = 'Running worksheet…';
  currentView = 'circuits';
  const succeeded = await calculate();
  currentView = returnView;
  button.disabled = false;
  button.textContent = '▶ Run circuit worksheet';
  const currentPayload = getCircuitPayload();
  if (succeeded && circuitPayloadMatches(lastCircuitPayload, currentPayload)) {
    setDiagramStatus(`Worksheet complete for “${payload.run_name}”. You can now download the named design report.`);
  } else {
    setDiagramStatus($('#status-message').textContent || 'The worksheet could not be calculated. Check the circuit inputs and retry.', true);
  }
}

function downloadDesignReport() {
  const currentPayload = getCircuitPayload();
  const estimateIsCurrent = circuitPayloadMatches(lastCircuitPayload, currentPayload);
  if (!estimateIsCurrent) {
    setDiagramStatus('Run the circuit worksheet before downloading. Run it again after changing any circuit inputs.', true);
    return;
  }
  const estimate = lastCircuitEstimate;
  const runName = currentPayload.run_name;
  const safeFileName = runName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'house-wiring-plan';
  const svg = new XMLSerializer().serializeToString($('#diagram-canvas'));
  const branchRows = estimate.branches.map((branch) => `<tr><td>${escapeHtml(branch.room)} — ${escapeHtml(branch.circuit_name)}<br><small>${escapeHtml(branch.elements_summary)}</small></td><td>${branch.load_w} W</td><td>${branch.design_current_a} A</td><td>${branch.mcb_rating_a == null ? 'Not covered' : branch.mcb_rating_a + ' A'}</td><td>${branch.cable_size_mm2 == null ? 'Not covered' : branch.cable_size_mm2 + ' mm²'}</td><td>${branch.estimated_voltage_drop_percent == null ? '—' : branch.estimated_voltage_drop_percent + '%'}</td></tr>`).join('');
  const main = estimate?.main;
  const mainText = `Main: ${main.design_current_a} A · MCB candidate ${main.mcb_rating_a ?? 'not covered'} A · wire reference ${main.cable_size_mm2 ?? 'not covered'} mm² · upstream fuse not assessed`;
  const report = `<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(runName)} | Wattwise design report</title><style>body{font:14px Arial,sans-serif;color:#18283d;margin:28px}h1{font-size:24px}p{line-height:1.5}.summary{padding:12px;background:#f3f6fb;border-radius:8px}table{border-collapse:collapse;width:100%;margin:18px 0}th,td{border:1px solid #d9e0e9;padding:8px;text-align:left;font-size:11px}th{background:#eef3fc}svg{width:100%;height:auto;border:1px solid #d9e0e9}.warning{font-size:11px;color:#735c26}.print-button{padding:10px 14px;background:#3569e8;color:#fff;border:0;border-radius:6px;font-weight:700;cursor:pointer}@media print{body{margin:12mm}.print-button{display:none}}</style></head><body><button class="print-button" onclick="window.print()">Print / Save as PDF</button><h1>Wattwise | ${escapeHtml(runName)}</h1><p>Conceptual household plan and preliminary sizing summary.</p><div class="summary"><b>Whole-house sizing</b><br>${escapeHtml(mainText)}<br>Total connected load: ${estimate.total_connected_load_w} W (${estimate.total_connected_load_kw} kW)</div><h2>Branch circuit recommendations</h2><table><thead><tr><th>Room / circuit</th><th>Load</th><th>Current</th><th>MCB candidate</th><th>Wire reference</th><th>Voltage drop</th></tr></thead><tbody>${branchRows}</tbody></table><h2>Wiring diagram</h2>${svg}<p class="warning">Planning estimate only. This is not an installation specification. A qualified electrician must verify conductor selection, derating, fault protection, earthing, coordination and applicable local requirements.</p></body></html>`;
  const file = URL.createObjectURL(new Blob([report], { type: 'text/html;charset=utf-8' }));
  const anchor = document.createElement('a');
  anchor.href = file;
  anchor.download = `wattwise-${safeFileName}-design-report.html`;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(file), 1000);
  setDiagramStatus(`“${runName}” report downloaded. Open it and choose Print / Save as PDF.`);
}

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character]));
}

function fillCompanyOptions() {
  const state = $('#state-select').value;
  const companies = config.distribution_companies[state] || [];
  $('#company-select').replaceChildren();
  for (const company of companies) {
    const option = document.createElement('option');
    option.value = company;
    option.textContent = company;
    $('#company-select').append(option);
  }
}

function showView(view) {
  currentView = view;
  const dashboard = view === 'dashboard';
  const isCircuit = view === 'circuits';
  const isDiagram = view === 'diagram';
  $('#dashboard-view').classList.toggle('hidden', !dashboard);
  $('#tool-view').classList.toggle('hidden', dashboard || isDiagram);
  $('#diagram-view').classList.toggle('hidden', !isDiagram);
  document.querySelectorAll('[data-view]').forEach((button) => {
    button.classList.toggle('active', button.dataset.view === view);
  });
  $('#breadcrumb-current').textContent = view === 'load' ? 'Load calculator' : view === 'bill' ? 'Bill estimator' : isCircuit ? 'Circuit worksheet' : isDiagram ? 'Wiring diagram' : 'Dashboard';
  setStatus('');
  if (dashboard) return;
  if (isDiagram) {
    setDiagramStatus('Select “Place symbol” and click an open spot on the drawing area.');
    return;
  }

  const isBill = view === 'bill';
  $('#tool-kicker').textContent = isCircuit ? 'ELECTRICIAN WORKSHEET' : isBill ? 'MONTHLY PLANNING' : 'NEW CONNECTION';
  $('#tool-heading').textContent = isCircuit ? 'Circuit sizing worksheet' : isBill ? 'Monthly bill estimator' : 'Load calculator';
  $('#tool-subheading').textContent = isCircuit
    ? 'Estimate current and review preliminary single-phase cable and MCB candidates.'
    : isBill
    ? 'Estimate energy use and cost from your appliance list and electricity rate.'
    : 'Estimate connected load, peak demand, and a practical connection size.';
  $('#page-icon').textContent = isCircuit ? '⌁' : isBill ? '₹' : 'ϟ';
  $('#connection-card').classList.toggle('hidden', !isBill);
  $('#rate-card').classList.toggle('hidden', !isBill);
  $('#circuit-card').classList.toggle('hidden', !isCircuit);
  $('#circuit-results').classList.add('hidden');
  $('#appliance-card').classList.toggle('hidden', isCircuit);
  $('#load-result').classList.toggle('hidden', isCircuit);
  $('#bill-summary').classList.add('hidden');
  $('#action-row').classList.toggle('hidden', false);
  $('#disclaimer').classList.toggle('hidden', !isBill);
  $('#calculate-button').innerHTML = isCircuit ? 'Size this circuit <span>→</span>' : isBill ? 'Estimate my bill <span>→</span>' : 'Calculate my load <span>→</span>';
  $('#estimate-note').textContent = isCircuit ? 'Reference estimate for electrician review' : 'Estimate updates from the details you enter';
  if (!isCircuit) updateLoadPreview();
}

function getCircuitPayload() {
  return {
    elements: circuitRows.map((entry) => ({
      room: entry.roomInput.value.trim(),
      circuit_name: entry.circuitInput.value.trim(),
      appliance: entry.applianceSelect.value,
      variant: entry.typeSelect.value,
      watts: Number(entry.wattsInput.value || 0),
      quantity: Number(entry.quantityInput.value || 1),
      route_length_m: Number(entry.lengthInput.value || 10),
    })),
    voltage_v: Number($('#circuit-voltage').value),
    power_factor: Number($('#circuit-pf').value),
    main_route_length_m: Number($('#circuit-main-length').value),
    ampacity_correction_factor: Number($('#circuit-derating').value),
    run_name: ($('#diagram-run-name')?.value.trim() || 'House wiring plan'),
  };
}

function validCircuitPayload(payload) {
  return payload.elements.length > 0 && payload.elements.every((element) =>
      element.room.length > 0 && element.circuit_name.length > 0 && element.watts >= 1 && element.route_length_m >= 1 && element.quantity >= 1
  ) && payload.voltage_v >= 200 && payload.voltage_v <= 250
    && payload.power_factor >= 0.5 && payload.power_factor <= 1
    && payload.main_route_length_m >= 1 && payload.main_route_length_m <= 500
    && payload.ampacity_correction_factor > 0 && payload.ampacity_correction_factor <= 1;
}

function circuitPayloadMatches(previous, current) {
  if (!previous || !current) return false;
  const { run_name: previousRunName, ...previousInputs } = previous;
  const { run_name: currentRunName, ...currentInputs } = current;
  return JSON.stringify(previousInputs) === JSON.stringify(currentInputs);
}

async function calculate() {
  setStatus('Calculating your estimate…');
  if (currentView === 'circuits') {
    const payload = getCircuitPayload();
    if (!validCircuitPayload(payload)) {
      setStatus('Check every room, circuit, wattage and route, plus voltage (200–250 V), power factor (0.5–1), and correction factor (>0–1).', true);
      return false;
    }
    try {
      const response = await fetch('/api/estimate/circuit', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.detail || 'Could not size this circuit.');
      const main = result.main;
      lastCircuitEstimate = result;
      lastCircuitPayload = JSON.parse(JSON.stringify(payload));
      $('#circuit-total-load').textContent = `Total connected load: ${result.total_connected_load_w.toLocaleString('en-IN')} W (${result.total_connected_load_kw.toFixed(2)} kW)`;
      $('#circuit-current').innerHTML = `${main.design_current_a.toFixed(2)} <small>A</small>`;
      $('#circuit-mcb').innerHTML = main.mcb_rating_a === null ? '— <small>A</small>' : `${main.mcb_rating_a} <small>A</small>`;
      $('#circuit-wire').innerHTML = main.cable_size_mm2 === null ? 'Not covered <small></small>' : `${main.cable_size_mm2} <small>mm²</small>`;
      $('#circuit-ampacity').textContent = main.cable_reference_ampacity_a === null
        ? 'Outside reference table' : `Base ${main.cable_reference_ampacity_a} A · adjusted ${main.cable_derated_ampacity_a} A`;
      $('#circuit-fuse').textContent = 'Not assessed';
      $('#circuit-drop').innerHTML = main.estimated_voltage_drop_percent === null
        ? '— <small>%</small>' : `${main.estimated_voltage_drop_percent.toFixed(2)} <small>%</small>`;
      const branchContainer = $('#circuit-branch-results');
      branchContainer.replaceChildren();
      for (const branch of result.branches) {
        const row = document.createElement('div');
        row.className = 'branch-result-row';
        const cells = [
          `${branch.room} · ${branch.circuit_name} — ${branch.elements_summary}`,
          `${branch.load_w} W`, `${branch.design_current_a} A`,
          branch.mcb_rating_a === null ? '—' : `${branch.mcb_rating_a} A`,
          branch.cable_size_mm2 === null ? 'Not covered' : `${branch.cable_size_mm2} mm²`,
          branch.estimated_voltage_drop_percent === null ? '—' : `${branch.estimated_voltage_drop_percent}%`,
        ];
        for (const value of cells) {
          const cell = document.createElement('span');
          cell.textContent = value;
          row.append(cell);
        }
        branchContainer.append(row);
      }
      $('#circuit-warning').textContent = result.message;
      $('#circuit-results').classList.remove('hidden');
      setStatus('Circuit worksheet updated. Review the assumptions before using the result.');
      return true;
    } catch (error) {
      setStatus(error.message || 'The circuit estimate could not be calculated.', true);
      return false;
    }
  }
  const appliances = getAppliances();
  const endpoint = currentView === 'bill' ? '/api/estimate/bill' : '/api/estimate/load';
  const payload = { appliances };
  if (currentView === 'bill') {
    if (!$('#state-select').value || !$('#company-select').value) {
      setStatus('Choose your State/UT and distribution company first.', true);
      return;
    }
    payload.state = $('#state-select').value;
    payload.company = $('#company-select').value;
    payload.area = $('#area-select').value;
    payload.phase = $('#phase-select').value;
    if ($('#rate-mode').value === 'slabs') {
      const slabs = readTariffSlabs();
      if ([...$('#tariff-slab-rows').querySelectorAll('.tariff-slab-row')].some((row) => !row.querySelectorAll('input')[1].value.trim())
        || slabs.some((slab) => !Number.isFinite(slab.rate_rupees_per_unit) || slab.rate_rupees_per_unit < 0 || slab.rate_rupees_per_unit > 100000)
        || slabs.some((slab) => slab.upper_units !== null && (!Number.isFinite(slab.upper_units) || slab.upper_units <= 0 || slab.upper_units > 1000000))
        || slabs.slice(0, -1).some((slab) => slab.upper_units === null)
        || slabs[slabs.length - 1].upper_units !== null
        || slabs.some((slab, index) => index > 0 && slab.upper_units !== null && slab.upper_units <= (slabs[index - 1].upper_units ?? 0))) {
        setStatus('Enter a rate in every slab, use increasing unit limits, and leave only the final limit blank.', true);
        return;
      }
      payload.tariff_slabs = slabs;
    } else {
      const rate = Number($('#rate-value').value);
      if (!$('#rate-value').value || !Number.isFinite(rate) || rate < 0 || rate > 100000) {
        setStatus('Enter the flat rupees-per-unit rate from your bill.', true);
        return;
      }
      payload.rate = rate;
    }
    const fixedOverride = $('#fixed-charge-override').value.trim();
    if (fixedOverride !== '') {
      payload.fixed_charge_override_rupees = Number(fixedOverride);
      if (!Number.isFinite(payload.fixed_charge_override_rupees) || payload.fixed_charge_override_rupees < 0) {
        setStatus('Enter a fixed charge of ₹0 or more, or leave it blank.', true);
        return;
      }
    }
    payload.other_charges_rupees = Number($('#other-charges').value || 0);
    payload.days_per_month = Number($('#billing-days').value || 30);
    if (!Number.isFinite(payload.other_charges_rupees) || payload.other_charges_rupees < 0
      || !Number.isFinite(payload.days_per_month)
      || payload.days_per_month < 1 || payload.days_per_month > 31) {
      setStatus('Check other charges and billing days. Charges must be ₹0 or more and billing days must be 1–31.', true);
      return;
    }
  }

  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.detail || 'Could not calculate this estimate.');
    $('#connected-load').innerHTML = `${result.connected_load_kw.toFixed(2)} <small>kW</small>`;
    $('#peak-load').innerHTML = `${result.peak_running_load_kw.toFixed(2)} <small>kW</small>`;
    $('#suggested-load').innerHTML = `${result.suggested_connection_kw.toFixed(1)} <small>kW</small>`;
    $('#suggested-kva').innerHTML = `${result.suggested_connection_kva.toFixed(2)} <small>kVA</small>`;

    if (currentView === 'bill') {
      $('#monthly-energy').textContent = `${result.monthly_kwh.toFixed(2)} kWh`;
      $('#energy-charge').textContent = `₹${result.energy_charge_rupees.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
      $('#fixed-charge').textContent = `₹${result.fixed_charge_rupees.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
      $('#other-charges-result').textContent = `₹${result.other_charges_rupees.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
      $('#estimated-bill').textContent = `₹${result.estimated_bill_rupees.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
      $('#tariff-rule').textContent = `${result.tariff_method} · ${result.fixed_charge_rule} (${result.fixed_charge_source})`;
      const breakdown = $('#slab-breakdown');
      breakdown.replaceChildren();
      if (result.slab_breakdown?.length) {
        const heading = document.createElement('strong');
        heading.textContent = 'Energy charge by slab';
        breakdown.append(heading);
        for (const slab of result.slab_breakdown) {
          const line = document.createElement('div');
          line.textContent = `${slab.from_units}–${slab.to_units ?? 'remaining'} units: ${slab.units_charged} × ₹${slab.rate_rupees_per_unit.toFixed(2)} = ₹${slab.charge_rupees.toFixed(2)}`;
          breakdown.append(line);
        }
        breakdown.classList.remove('hidden');
      } else breakdown.classList.add('hidden');
      $('#bill-summary').classList.remove('hidden');
    }
    setStatus('Estimate updated. Adjust any appliance details to recalculate.');
  } catch (error) {
    setStatus(error.message || 'The estimate could not be calculated. Please try again.', true);
  }
}

async function initialize() {
  try {
    config = await catalogPromise;
    const stateSelect = $('#state-select');
    for (const state of Object.keys(config.distribution_companies)) {
      const option = document.createElement('option');
      option.value = state;
      option.textContent = state;
      stateSelect.append(option);
    }
    fillCompanyOptions();
    stateSelect.addEventListener('change', fillCompanyOptions);
    addTariffSlabRow(100, '');
    addTariffSlabRow(200, '');
    addTariffSlabRow('', '');
    $('#rate-mode').addEventListener('change', syncTariffMode);
    $('#add-tariff-slab').addEventListener('click', () => {
      const rows = $('#tariff-slab-rows');
      const last = rows.lastElementChild;
      if (last) {
        const finalLimit = last.querySelector('input');
        if (!finalLimit.value) finalLimit.value = String((Number(rows.children[rows.children.length - 2]?.querySelector('input')?.value) || 0) + 100);
      }
      addTariffSlabRow('', '');
    });
    addApplianceRow();
    addCircuitElementRow();
    document.querySelectorAll('[data-view]').forEach((button) => {
      button.addEventListener('click', (event) => {
        event.preventDefault();
        showView(button.dataset.view);
      });
    });
    $('#add-appliance').addEventListener('click', () => addApplianceRow());
    $('#add-appliance-mobile').addEventListener('click', () => addApplianceRow());
    $('#add-circuit-element').addEventListener('click', () => addCircuitElementRow());
    $('#add-circuit-element-mobile').addEventListener('click', () => addCircuitElementRow());
    $('#calculate-button').addEventListener('click', calculate);
    $('#download-wiring-pdf').addEventListener('click', async () => {
      const payload = getCircuitPayload();
      if (!validCircuitPayload(payload)) {
        setStatus('Enter a wattage and branch route length for every element before downloading.', true);
        return;
      }
      setStatus('Preparing your PDF…');
      try {
        const response = await fetch('/api/export/wiring-pdf', {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
        });
        if (!response.ok) {
          const error = await response.json();
          throw new Error(error.detail || 'Could not create the PDF.');
        }
        const file = URL.createObjectURL(await response.blob());
        const anchor = document.createElement('a');
        anchor.href = file;
        anchor.download = 'wattwise-house-wiring-estimate.pdf';
        anchor.click();
        window.setTimeout(() => URL.revokeObjectURL(file), 1000);
        setStatus('Your wiring estimate PDF has been downloaded.');
      } catch (error) {
        setStatus(error.message || 'Could not create the PDF.', true);
      }
    });
    initializeDiagramEditor();
    showView('dashboard');
  } catch (error) {
    setStatus(error.message || 'Unable to connect to the app service.', true);
  }
}

initialize();
