'use strict';

window.ScrimUtils = (() => {
  const $ = (selector) => document.querySelector(selector);
  const $$ = (selector) => [...document.querySelectorAll(selector)];

  function esc(value = '') {
    return String(value).replace(/[&<>"']/g, (char) => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;'
    }[char]));
  }

  function note(message, type = '') {
    return `<div class="notice ${esc(type)}">${esc(message)}</div>`;
  }

  function setNotice(el, message, type = '') {
    if (el) {
      el.innerHTML = note(message, type);
    }
  }

  function money(value) {
    return '₹' + Number(value || 0).toLocaleString('en-IN');
  }

  function dateFmt(value) {
    if (!value) return 'To be announced';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return 'To be announced';
    try {
      return date.toLocaleString('en-IN', {
        dateStyle: 'medium',
        timeStyle: 'short'
      });
    } catch {
      return date.toISOString();
    }
  }

  function showModal(title, html) {
    $('#modalTitle').textContent = title;
    $('#modalBody').innerHTML = html;
    $('#modal').classList.remove('hidden');
  }

  function closeModal() {
    $('#modal').classList.add('hidden');
  }

  async function withButtonLoading(button, loadingText, action) {
    if (!button) return action();
    const originalText = button.textContent;
    button.disabled = true;
    button.textContent = loadingText;
    try {
      return await action();
    } finally {
      button.disabled = false;
      button.textContent = originalText;
    }
  }

  return {
    $,
    $$,
    esc,
    note,
    setNotice,
    money,
    dateFmt,
    showModal,
    closeModal,
    withButtonLoading
  };
})();
