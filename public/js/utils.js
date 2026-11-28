export function $(selector) {
    return document.querySelector(selector);
}
export function $$(selector) {
    return [...document.querySelectorAll(selector)];
}
export function esc(value = '') {
    return String(value ?? '').replace(/[&<>"']/g, (char) => {
        const map = {
            '&': '&amp;',
            '<': '&lt;',
            '>': '&gt;',
            '"': '&quot;',
            "'": '&#39;'
        };
        return map[char] ?? char;
    });
}
export function note(message, type = '') {
    return `<div class="notice ${esc(type)}">${esc(message)}</div>`;
}
export function setNotice(el, message, type = '') {
    if (el) {
        el.innerHTML = note(message, type);
    }
}
export function money(value) {
    return '₹' + Number(value || 0).toLocaleString('en-IN');
}
export function dateFmt(value) {
    if (!value)
        return 'To be announced';
    const date = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(date.getTime()))
        return 'To be announced';
    try {
        return date.toLocaleString('en-IN', {
            dateStyle: 'medium',
            timeStyle: 'short'
        });
    }
    catch {
        return date.toISOString();
    }
}
export function showModal(title, html) {
    const modalTitle = $('#modalTitle');
    const modalBody = $('#modalBody');
    const modal = $('#modal');
    if (modalTitle)
        modalTitle.textContent = title;
    if (modalBody)
        modalBody.innerHTML = html;
    if (modal)
        modal.classList.remove('hidden');
}
export function closeModal() {
    const modal = $('#modal');
    if (modal)
        modal.classList.add('hidden');
}
export async function withButtonLoading(button, loadingText, action) {
    if (!button)
        return action();
    const originalText = button.textContent ?? '';
    button.disabled = true;
    button.textContent = loadingText;
    try {
        return await action();
    }
    finally {
        button.disabled = false;
        button.textContent = originalText;
    }
}
export function getErrorMessage(err) {
    if (err instanceof Error)
        return err.message;
    if (typeof err === 'object' && err !== null && 'message' in err) {
        return String(err.message);
    }
    return 'An unexpected error occurred.';
}
