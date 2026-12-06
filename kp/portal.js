const proposals = new Map([
  ['obryady2027', 'proposal/index.html'],
]);

const form = document.querySelector('#proposal-access');
const input = document.querySelector('#proposal-code');
const status = document.querySelector('#code-status');

function clearError() {
  input.removeAttribute('aria-invalid');
  status.textContent = '';
}

input.addEventListener('input', clearError);

form.addEventListener('submit', (event) => {
  event.preventDefault();
  const code = input.value.trim().toLowerCase();
  const path = proposals.get(code);

  if (path) {
    clearError();
    window.location.assign(path);
    return;
  }

  input.setAttribute('aria-invalid', 'true');
  status.textContent = code ? 'Проверьте код предложения.' : 'Введите код предложения.';
  input.focus();
});
