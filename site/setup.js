const setup = document.querySelector('#setup');
const label = setup.querySelector('span');
const agent = document.querySelector('#agent');
const promptField = document.querySelector('#prompt');
const feedback = document.querySelector('#feedback');
const defaultLabel = label.textContent;
let reset, scrollBeforePrompt;

function clearFeedback() {
  clearTimeout(reset);
  setup.classList.remove('copied');
  label.textContent = defaultLabel;
  feedback.textContent = agent.open ? 'For Antigravity, Claude Code or Codex.' : '';
}

agent.addEventListener('toggle', () => {
  if (!agent.open || !feedback.textContent) clearFeedback();
  if (!agent.open) {
    if (scrollBeforePrompt !== undefined) window.scrollTo({ top: scrollBeforePrompt, behavior: 'instant' });
  } else {
    scrollBeforePrompt = window.scrollY;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    promptField.scrollIntoView({ block: 'nearest', behavior: reduced ? 'instant' : 'smooth' });
  }
});

async function copySetup(event) {
  const name = event.currentTarget.dataset.agent;
  clearFeedback();
  try {
    await navigator.clipboard.writeText(promptField.value);
    setup.classList.add('copied');
    label.textContent = 'Prompt copied';
    document.dispatchEvent(new Event('leporo:copied'));
    feedback.textContent = 'Paste it into ' + (name || 'your coding agent') + '.';
    reset = setTimeout(clearFeedback, 5000);
  } catch {
    feedback.textContent = 'Copy the selected prompt manually.';
    agent.open = true;
    promptField.focus({ preventScroll: true });
    promptField.select();
    promptField.setSelectionRange(0, promptField.value.length);
  }
}

for (const button of document.querySelectorAll('#setup, [data-agent]')) {
  button.disabled = false;
  button.addEventListener('click', copySetup);
}
