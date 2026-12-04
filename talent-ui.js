import { TALENT_BOOKS, getDefaultTalentLoadout, normalizeTalentLoadout, getTalentDefinitions } from './talent-data.js';
import { XINFA_ROLES, XINFA_ORDER } from './xinfa-data.js';
import { XINFA_ICONS } from './jx3box-resources.js';

const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const STORAGE = 'mingjian-talents-v1';

export function loadTalentChoices() {
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(STORAGE) || '{}') || {}; } catch { /* Start with the recommended choices. */ }
  return Object.fromEntries(XINFA_ORDER.map(role => [role, normalizeTalentLoadout(role, saved[role])]));
}

function complete(role, choices) {
  const book = TALENT_BOOKS[role];
  return !!book && !!choices && book.core.some(t => t.id === choices.core)
    && Array.isArray(choices.pool) && choices.pool.length === 3 && new Set(choices.pool).size === 3
    && choices.pool.every(id => book.pool.some(t => t.id === id));
}

export function talentInfoMarkup(role, choices) {
  if (!choices || !TALENT_BOOKS[role]) return '';
  const selected = getTalentDefinitions(role, choices);
  return '<section class="info-talents"><h3>本局奇穴</h3>' + selected.map(t =>
    '<article class="info-talent' + (t.id === choices.core ? ' core' : '') + '"><strong>' + esc(t.name)
    + (t.id === choices.core ? '<small>核心</small>' : '') + '</strong><p>' + esc(t.description) + '</p></article>'
  ).join('') + '</section>';
}

export function createTalentEditor({ getChoices, onSave, onClose }) {
  const $ = id => document.getElementById(id);
  const dialog = $('talent-dialog');
  let roles = [], role = null, section = 'core', draft = {}, notice = '';

  function render() {
    const book = TALENT_BOOKS[role], choice = draft[role];
    $('talent-title').textContent = XINFA_ROLES[role].fullName + ' · 奇穴';
    $('talent-role-tabs').innerHTML = roles.map(id => '<button type="button" data-talent-role="' + id
      + '" role="tab" aria-selected="' + (id === role) + '" class="' + (!complete(id,draft[id]) ? 'incomplete' : '')
      + '"><img src="' + XINFA_ICONS[id] + '" alt=""><span>' + XINFA_ROLES[id].name + '</span>'
      + (!complete(id,draft[id]) ? '<i aria-label="尚未选满"></i>' : '') + '</button>').join('');
    for (const button of dialog.querySelectorAll('[data-talent-section]')) {
      const core = button.dataset.talentSection === 'core';
      button.setAttribute('aria-selected', String(button.dataset.talentSection === section));
      button.innerHTML = '<span>' + (core ? '核心' : '混池') + '</span><strong>'
        + (core ? (choice.core ? '1' : '0') + '/1' : choice.pool.length + '/3') + '</strong>';
    }
    const pool = section === 'core' ? book.core : book.pool;
    $('talent-options').className = 'talent-options ' + section;
    $('talent-options').setAttribute('aria-label', section === 'core' ? '三个核心奇穴选一个' : '九个奇穴任选三个');
    $('talent-options').innerHTML = pool.map(t => {
      const selected = section === 'core' ? choice.core === t.id : choice.pool.includes(t.id);
      return '<button type="button" class="talent-option' + (selected ? ' selected' : '') + '" data-talent-option="' + t.id
        + '" aria-pressed="' + selected + '" title="' + esc(t.description) + '"><span class="talent-option-head"><strong>'
        + esc(t.name) + '</strong><span class="talent-check" aria-hidden="true">' + (selected ? '✓' : '')
        + '</span></span><span class="talent-effect">' + esc(t.description) + '</span></button>';
    }).join('');
    $('talent-selection').innerHTML = '<span class="talent-selected-core">' + esc(book.core.find(t=>t.id===choice.core)?.name || '未选核心')
      + '</span>' + choice.pool.map(id => '<span>' + esc(book.pool.find(t=>t.id===id)?.name || '') + '</span>').join('');
    const invalid = roles.filter(id => !complete(id, draft[id]));
    $('talent-save').disabled = invalid.length > 0;
    $('talent-notice').textContent = notice || (invalid.length ? invalid.map(id=>XINFA_ROLES[id].name).join('、') + '还没选满' : '');
    $('talent-source-link').href = book.sourceUrl || 'https://www.jx3box.com/talent/';
  }

  function close(save = false) {
    if (save) {
      if (roles.some(id => !complete(id, draft[id]))) return;
      const choices = structuredClone(getChoices());
      for (const id of roles) choices[id] = structuredClone(draft[id]);
      try { localStorage.setItem(STORAGE, JSON.stringify(choices)); } catch { /* The choice still applies to this session. */ }
      onSave(choices);
    }
    dialog.close();
    onClose();
  }

  dialog.addEventListener('click', event => {
    const roleButton = event.target.closest('[data-talent-role]');
    if (roleButton) { role = roleButton.dataset.talentRole; notice = ''; render(); return; }
    const sectionButton = event.target.closest('[data-talent-section]');
    if (sectionButton) { section = sectionButton.dataset.talentSection; notice = ''; render(); return; }
    const option = event.target.closest('[data-talent-option]');
    if (!option) return;
    const id = option.dataset.talentOption, choice = draft[role];
    notice = '';
    if (section === 'core') choice.core = id;
    else if (choice.pool.includes(id)) choice.pool = choice.pool.filter(value => value !== id);
    else if (choice.pool.length < 3) choice.pool.push(id);
    else notice = '已选三个，先取消一个再换。';
    render();
  });
  $('talent-recommend').addEventListener('click', () => { draft[role] = structuredClone(getDefaultTalentLoadout(role)); notice = ''; render(); });
  $('talent-save').addEventListener('click', () => close(true));
  $('talent-back').addEventListener('click', () => close(false));
  dialog.addEventListener('cancel', event => { event.preventDefault(); close(false); });

  return {
    open(activeRole, rosterRoles) {
      roles = [...new Set(rosterRoles)].filter(id => !!TALENT_BOOKS[id]);
      if (!roles.length) return;
      role = roles.includes(activeRole) ? activeRole : roles[0];
      section = 'core'; notice = '';
      draft = Object.fromEntries(roles.map(id => [id, structuredClone(getChoices()[id] || getDefaultTalentLoadout(id))]));
      $('roster-dialog').close();
      render(); dialog.showModal();
    },
  };
}
