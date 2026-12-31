const setup = document.querySelector('#setup');
const label = setup.querySelector('span');
const promptField = document.querySelector('#prompt');
const feedback = document.querySelector('#feedback');
const defaultLabel = label.textContent;
let reset;

setup.hidden = false;
setup.addEventListener('click', async () => {
  clearTimeout(reset);
  try {
    await navigator.clipboard.writeText(promptField.value);
    label.textContent = 'Prompt copied';
    feedback.textContent = 'Copied. Paste into Claude Code, Codex or your agent.';
    reset = setTimeout(() => {
      label.textContent = defaultLabel;
      feedback.textContent = '';
    }, 5000);
  } catch {
    label.textContent = defaultLabel;
    feedback.textContent = 'Automatic copying is unavailable. Copy the selected prompt.';
    document.querySelector('#agent').open = true;
    promptField.focus();
    promptField.select();
    promptField.setSelectionRange(0, promptField.value.length);
  }
});
