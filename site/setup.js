const setup = document.querySelector('#setup');
const label = setup.querySelector('span');
const agent = document.querySelector('#agent');
const promptField = document.querySelector('#prompt');
const feedback = document.querySelector('#feedback');
const defaultLabel = label.textContent;
let reset;

function clearFeedback() {
  clearTimeout(reset);
  setup.classList.remove('copied');
  label.textContent = defaultLabel;
  feedback.textContent = agent.open ? 'For Claude Code, Codex or any agent.' : '';
}

agent.addEventListener('toggle', () => {
  if (!agent.open || !feedback.textContent) clearFeedback();
  if (agent.open) {
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    promptField.scrollIntoView({ block: 'nearest', behavior: reduced ? 'instant' : 'smooth' });
  }
});

setup.disabled = false;
setup.addEventListener('click', async () => {
  clearFeedback();
  try {
    await navigator.clipboard.writeText(promptField.value);
    setup.classList.add('copied');
    label.textContent = 'Prompt copied';
    feedback.textContent = 'Paste it into your coding agent.';
    reset = setTimeout(clearFeedback, 5000);
  } catch {
    feedback.textContent = 'Copy the selected prompt manually.';
    agent.open = true;
    promptField.focus({ preventScroll: true });
    promptField.select();
    promptField.setSelectionRange(0, promptField.value.length);
  }
});
