/* The parts of an exercise that are more than text: values, test cases, images and videos. */
import { Icon } from '../Icon';
import { useState } from 'preact/hooks';
import type { Step } from './api';

/** A JSON value. What does not parse yet stays on screen and blocks the form. */
export function Value({ label, value, rows = 1, set }: { label: string; value: unknown; rows?: number; set: (value: any) => void }) {
  const [text, setText] = useState(() => JSON.stringify(value, null, rows > 1 ? 2 : undefined));
  return <label>{label}<textarea class="code" rows={rows} required spellcheck={false} value={text} onInput={e => {
    const field = e.currentTarget;
    setText(field.value);
    try { set(JSON.parse(field.value)); field.setCustomValidity(''); } catch { field.setCustomValidity('Write valid JSON, such as [2, 4], 8 or "hello".'); }
  }} /></label>;
}

export function Cases({ items, set }: { items: NonNullable<Step['cases']>; set: (items: NonNullable<Step['cases']>) => void }) {
  return <fieldset class="rows"><legend>Test cases for <code>solve(value)</code></legend>
    {items.map((item, i) => <div class="row" key={items.length + '/' + i}>
      <Value label="Input" value={item.input} set={input => set(items.with(i, { ...item, input }))} />
      <Value label="Expected result" value={item.expected} set={expected => set(items.with(i, { ...item, expected }))} />
      {items.length > 1 && <button type="button" class="close" aria-label={'Remove test case ' + (i + 1)} onClick={() => set(items.toSpliced(i, 1))}><Icon name="close" /></button>}
    </div>)}
    {items.length < 12 && <button type="button" class="quiet" onClick={() => set([...items, { input: 0, expected: 0 }])}><Icon name="plus" />Add test case</button>}
  </fieldset>;
}

const limits = { speed: ['Speed, m/s', 5, 40], angle: ['Starting angle, °', 5, 85], target: ['Target, m', 1, 160], tolerance: ['Tolerance, m', 1, 10] } as const;
export function Launch({ step, set }: { step: Step; set: (part: Partial<Step>) => void }) {
  return <div class="launch">{Object.entries(limits).map(([key, [label, min, max]]) => <label key={key}>{label}
    <input type="number" inputMode="numeric" name={key} min={min} max={max} step={1} required value={step[key as keyof typeof limits]}
      onInput={e => set({ [key]: Number.isNaN(e.currentTarget.valueAsNumber) ? undefined : e.currentTarget.valueAsNumber })} /></label>)}</div>;
}

type Item = NonNullable<Step['media']>[number];
const formats = { image: 'image/png,image/jpeg,image/webp,image/gif', video: 'video/mp4,video/webm' };
/** `fixed` is for a step that is its video: it can be replaced and never removed. */
export function MediaFields({ items = [], fixed, set }: { items?: Item[]; fixed?: boolean; set: (items: Item[]) => void }) {
  const [problem, setProblem] = useState(''), [open] = useState(items.length > 0);
  const change = (i: number, part: object) => set(items.with(i, { ...items[i], ...part } as Item));
  return <details class="rows" open={open}><summary>{fixed ? 'Video' : 'Images and videos'}</summary>
    {items.map((item, i) => {
      const embedded = item.src.startsWith('data:'), described = item.type === 'image' ? 'alt' : 'transcript';
      return <fieldset key={items.length + '/' + i}>{!fixed && <legend>{item.type === 'image' ? 'Image' : 'Video'}</legend>}
        {embedded ? <p class="note">Embedded file, {Math.ceil(item.src.length * .75 / 1024)} KB</p>
          : <label>Link<input type="text" class="src" required placeholder="https://" spellcheck={false} value={item.src} onInput={e => change(i, { src: e.currentTarget.value.trim() })} /></label>}
        <label>{embedded ? 'Replace the file' : 'Or a file'}<input type="file" accept={formats[item.type]} onChange={e => {
          const file = e.currentTarget.files?.[0];
          if (!file) return;
          if (file.size > 1_500_000 || !formats[item.type].split(',').includes(file.type)) return setProblem('Choose a file of up to 1.5 MB in a common web format.');
          const reader = new FileReader();
          reader.onload = () => { setProblem(''); change(i, { src: reader.result }); };
          reader.readAsDataURL(file);
        }} /></label>
        <label>{item.type === 'image' ? 'Describe it for someone who can’t see it' : 'Transcript'}
          <textarea class="described" rows={2} required value={item.type === 'image' ? item.alt : item.transcript} onInput={e => change(i, { [described]: e.currentTarget.value })} /></label>
        <label>Caption<input type="text" class="caption" value={item.caption ?? ''} onInput={e => change(i, { caption: e.currentTarget.value || undefined })} /></label>
        {!fixed && <button type="button" class="quiet" onClick={() => set(items.toSpliced(i, 1))}>Remove {item.type}</button>}
      </fieldset>;
    })}
    {problem && <p class="problem" role="alert">{problem}</p>}
    {!fixed && items.length < 8 && <div class="actions">
      <button type="button" class="quiet" onClick={() => set([...items, { type: 'image', src: '', alt: '' }])}><Icon name="plus" />Image</button>
      <button type="button" class="quiet" onClick={() => set([...items, { type: 'video', src: '', transcript: '' }])}><Icon name="plus" />Video</button></div>}
  </details>;
}
