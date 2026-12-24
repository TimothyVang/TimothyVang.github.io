// Build one page per episode from work/episodes.json, with the look and form of work/index.html,
// and refresh the episode list on that page. Usage: node scripts/build-work.mjs
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const work = join(dirname(fileURLToPath(import.meta.url)), '../work');
const FIELDS = ['slug', 'industry', 'title', 'summary', 'youtube', 'date', 'inputs', 'score', 'sources', 'sheet'];
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const between = (text, from, to) => {
  const start = text.indexOf(from);
  const end = text.indexOf(to, start);
  if (start < 0 || end < 0) throw new Error(`work/index.html no longer contains ${from}`);
  return text.slice(start, end + to.length);
};
const videoId = url => url.match(/(?:youtu\.be\/|v=|shorts\/|embed\/)([\w-]{11})/)?.[1];
const day = date => new Date(`${date}T12:00`).toLocaleDateString('en-US', { month: 'long', day: 'numeric' });

export function problems(episode, index) {
  const at = episode.slug || `episode ${index + 1}`;
  const out = FIELDS.filter(f => episode[f] === undefined || (episode[f] === '' && f !== 'youtube')).map(f => `${at}: "${f}" is missing.`);
  if (out.length) return out;
  // The form keeps 30 characters of where a request came from.
  if (!/^[a-z0-9-]{1,30}$/.test(episode.slug)) out.push(`${at}: the slug must be 30 characters or fewer: a-z, 0-9 and dashes.`);
  if (episode.youtube && !videoId(episode.youtube)) out.push(`${at}: "${episode.youtube}" is not a YouTube link.`);
  if (!/^\d{4}-\d\d-\d\d$/.test(episode.date)) out.push(`${at}: the date must look like 2027-01-12.`);
  if (episode.inputs.length < 2 || episode.inputs.some(i => !i.label || !(i.value >= 0))) out.push(`${at}: give two or more inputs, each with a label and a value.`);
  if (!episode.score.length || episode.score.some(s => !s.label || !s.value)) out.push(`${at}: every score row needs a label and a value.`);
  if (!episode.sheet?.title || !episode.sheet.lines?.length) out.push(`${at}: the free sheet needs a title and lines.`);
  if (!episode.sources.length || episode.sources.some(s => !s.name || !s.url?.startsWith('https://'))) out.push(`${at}: every source needs a name and an https link.`);
  return out;
}

/** Yearly cost of the job, the answer for the viewer, and the size at which it reaches $1 million. Runs in the page too. */
export function price(values) {
  if (values.some(v => v === '' || !Number.isFinite(Number(v)) || Number(v) < 0)) return null;
  const numbers = values.map(Number);
  const cost = numbers.reduce((a, b) => a * b, 1);
  const rest = numbers.slice(1).reduce((a, b) => a * b, 1);
  const answer = cost >= 1e6 ? 'This is a million-dollar job. Book the call.'
    : cost >= 5e4 ? 'Worth a ten-thousand-dollar sprint. Book the call.'
      : "Don't hire me for this one. The free sheet is enough.";
  return { cost, answer, million: rest > 0 ? 1e6 / rest : null };
}

const STYLE = `
  .calc { border: 1px solid var(--line-strong); background: var(--panel); padding: 22px; }
  .calc-row { display: grid; grid-template-columns: minmax(0, 1fr) 190px; gap: 14px; align-items: center; margin-bottom: 12px; }
  .calc-row label { font-size: 15px; line-height: 1.4; }
  .unit { display: flex; align-items: center; border: 1px solid var(--line-strong); background: var(--bg); }
  .unit span { padding: 0 10px; color: var(--muted); font: 500 15px/1 var(--font-mono); }
  .unit .field { border: 0; min-width: 0; }
  .cost { font: 800 clamp(34px, 5vw, 52px)/1 var(--font-display); letter-spacing: -0.03em; color: var(--accent); margin: 20px 0 8px; overflow-wrap: anywhere; }
  .answer { font-weight: 600; margin: 0 0 6px; }
  .million { color: var(--muted); font-size: 14.5px; margin: 0; }
  .film { position: relative; aspect-ratio: 16 / 9; border: 1px solid var(--line-strong); background: var(--panel); display: grid; place-items: center; text-align: center; }
  .film iframe { position: absolute; inset: 0; width: 100%; height: 100%; border: 0; }
  .film p { margin: 0; padding: 20px; font: 600 20px/1.3 var(--font-display); }
  .score { width: 100%; border-collapse: collapse; }
  .score th, .score td { padding: 12px 0; border-bottom: 1px solid var(--line); text-align: left; font-weight: 400; vertical-align: top; }
  .score td { text-align: right; font-weight: 600; padding-left: 16px; white-space: nowrap; }
  .sources { margin: 14px 0 0; padding: 0; list-style: none; font-size: 13px; color: var(--muted); }
  .sources a { color: var(--muted); }
  .sheet { margin-top: 20px; border: 1px solid var(--line-strong); }
  .sheet summary { padding: 14px 16px; font-weight: 600; cursor: pointer; }
  .sheet ol { margin: 0; padding: 0 20px 16px 40px; color: var(--muted); font-size: 14.5px; }
  .sheet li { padding: 4px 0; }
  .pane-left section { min-width: 0; }
  main.episode { grid-template-columns: minmax(0, 1.38fr) minmax(300px, 0.92fr); }
  .pane-right { justify-content: flex-start; }
  h1.episode { font-size: clamp(32px, 4.4vw, 50px); line-height: 1; }
  @media (max-width: 820px) { main.episode { grid-template-columns: minmax(0, 1fr); } .calc { padding: 16px; } }
  @media (max-width: 460px) { .calc-row { grid-template-columns: minmax(0, 1fr); gap: 6px; } }
`;

const CALCULATOR = `
  const price = ${price};
  const inputs = [...document.querySelectorAll('.calc input')];
  const dollars = n => '$' + Math.round(n).toLocaleString('en-US');
  const size = n => n >= 1e6 ? (n / 1e6).toLocaleString('en-US', { maximumFractionDigits: 1 }) + ' million' : Math.ceil(n).toLocaleString('en-US');
  const show = () => {
    const found = price(inputs.map(i => i.value.trim() === '' ? '' : Number(i.value) / (i.dataset.percent ? 100 : 1)));
    document.getElementById('cost').textContent = found ? dollars(found.cost) + ' a year' : 'Enter your numbers';
    document.getElementById('answer').textContent = found ? found.answer : '';
    document.getElementById('million').textContent = found?.million ? 'It reaches $1 million a year at ' + (inputs[0].dataset.money ? '$' : '') + size(found.million) + ': ' + inputs[0].dataset.label + '.' : '';
  };
  inputs.forEach(i => i.addEventListener('input', show));
  show();
`;

function page(episode, base) {
  const { slug, industry, title, summary, youtube, date, inputs, score, sources, sheet } = episode;
  const url = `https://timothyvang.github.io/work/${slug}/`;
  const head = between(base, '<head>', '</head>')
    .replace(/<title>.*?<\/title>/, `<title>${esc(title)}</title>`)
    .replace(/(<meta name="description" content=")[^"]*/, (_, tag) => tag + esc(summary))
    .replace('href="https://timothyvang.github.io/work/"', `href="${url}"`)
    .replace('</style>', () => `${STYLE}</style>`);
  const form = between(base, '<form id="f">', '</form>');
  const script = between(base, '<script>', '</script>').replace("get('src') || ''", `get('src') || '${slug}'`).replace('</script>', () => `${CALCULATOR}</script>`);
  if (!script.includes(`|| '${slug}'`)) throw new Error('work/index.html changed how it reads "src".');
  const row = (i, n) => `          <div class="calc-row">
            <label for="n${n}">${esc(i.label)}</label>
            <div class="unit">${i.money ? '<span>$</span>' : ''}<input id="n${n}" class="field" type="number" min="0" step="any" inputmode="decimal" value="${esc(i.value)}" data-label="${esc(i.label.toLowerCase())}"${i.percent ? ' data-percent="1"' : ''}${i.money ? ' data-money="1"' : ''}>${i.percent ? '<span>%</span>' : ''}</div>
          </div>`;
  return `<!doctype html>
<html lang="en">
${head}
<body>
<div class="shell">
  ${between(base, '<header>', '</header>').replace('<span>@imtimothyvang</span>', '<a href="/work/">All episodes</a>')}

  <main class="episode">
    <div class="pane-left">
      <section aria-labelledby="title">
        <p class="eyebrow">The Million-Dollar Job · ${esc(industry)}</p>
        <h1 id="title" class="episode">${esc(title)}</h1>
        <p class="lede">${esc(summary)}</p>
      </section>
      <section aria-labelledby="calc-title">
        <h2 id="calc-title">What does this job cost you?</h2>
        <div class="calc">
${inputs.map(row).join('\n')}
          <div aria-live="polite">
            <p id="cost" class="cost"></p>
            <p id="answer" class="answer"></p>
            <p id="million" class="million"></p>
          </div>
        </div>
      </section>
      <section aria-label="Video">
        <div class="film">${youtube
    ? `<iframe src="https://www.youtube-nocookie.com/embed/${videoId(youtube)}" title="${esc(title)}" loading="lazy" allow="encrypted-media; picture-in-picture" allowfullscreen></iframe>`
    : `<p>Video coming ${esc(day(date))}</p>`}</div>
      </section>
      <section aria-labelledby="score-title">
        <h2 id="score-title">How AI did</h2>
        <table class="score">
${score.map(s => `          <tr><th scope="row">${esc(s.label)}</th><td>${esc(s.value)}</td></tr>`).join('\n')}
        </table>
        <ul class="sources">
${sources.map(s => `          <li>Source: <a href="${esc(s.url)}" target="_blank" rel="noopener noreferrer">${esc(s.name)}</a></li>`).join('\n')}
        </ul>
        <details class="sheet">
          <summary>Free sheet: ${esc(sheet.title)}</summary>
          <ol>
${sheet.lines.map(l => `            <li>${esc(l)}</li>`).join('\n')}
          </ol>
        </details>
      </section>
    </div>

    <aside class="pane-right">
      <div>
        <h2>I'll build it with you</h2>
        <p class="rail-sub">$10,000. 30 days. Built with your team, on your data. One client at a time.</p>
        ${form}
        <p id="result" class="err" role="status"></p>
      </div>
    </aside>
  </main>

  ${between(base, '<footer>', '</footer>')}
</div>
${script}
</body>
</html>
`;
}

export function build() {
  const episodes = JSON.parse(readFileSync(join(work, 'episodes.json'), 'utf8'));
  const wrong = episodes.flatMap(problems);
  if (new Set(episodes.map(e => e.slug)).size !== episodes.length) wrong.push('Two episodes share a slug.');
  if (wrong.length) throw new Error(wrong.join('\n'));
  const home = join(work, 'index.html');
  const base = readFileSync(home, 'utf8');
  for (const episode of episodes) {
    mkdirSync(join(work, episode.slug), { recursive: true });
    writeFileSync(join(work, episode.slug, 'index.html'), page(episode, base));
  }
  const old = between(base, '<!-- episodes -->', '<!-- /episodes -->');
  const list = [...episodes].sort((a, b) => a.date.localeCompare(b.date))
    .map(e => `          <li><a href="/work/${e.slug}/">${esc(e.title)}</a></li>`).join('\n');
  writeFileSync(home, base.replace(old, () => `<!-- episodes -->\n${list}\n          <!-- /episodes -->`));
  return episodes.length;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    console.log(`Built ${build()} episode pages.`);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
