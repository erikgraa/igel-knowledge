(() => {
  const {featured, releases} = window.IGEL;
  const byId = new Map([...releases,...window.IGEL.cloudReleases].map(r => [r.id, r]));
  const pocket = 'https://kb.igel.com/en/igel-os/current/igel-ud-pocket-manual';
  const history = 'https://en.wikipedia.org/wiki/IGEL_Technology#History';
  const general = [
    ['Company history', 'IGEL started out making Linux-based thin clients in 2001.', history,
      'What did IGEL originally manufacture?', ['Thin clients', 'Network switches', 'Smartcards'], 0],
    ['IGEL OS', 'UD Pocket runs IGEL OS from a USB stick without changing the installed operating system.', pocket,
      'Where does IGEL OS run when you boot UD Pocket?', ['A recovery partition', 'The USB stick', 'A network share'], 1],
    ['UMS', 'Even a USB-booted UD Pocket can be managed centrally through UMS.', pocket,
      'Which tool can centrally manage a UD Pocket?', ['OS Creator', 'Pocket Starter', 'Universal Management Suite'], 2],
    ['Company history', 'In 2011, Universal Desktop Converter let organizations repurpose existing computers as thin clients.', history,
      'What was Universal Desktop Converter designed to do?', ['Convert monitor connectors', 'Repurpose existing computers as thin clients', 'Translate keyboard layouts'], 1],
    ['IGEL OS', 'UD Pocket carries its own manual on a partition readable from Windows.', pocket,
      'What can you read directly from a UD Pocket partition in Windows?', ['The UD Pocket manual', 'A UMS job queue', 'The company directory'], 0],
    ['UMS history', 'IGEL introduced Universal Management Suite in 2007, years before the first IGEL OS 12 release.', history,
      'In which year did IGEL introduce UMS?', ['2001', '2019', '2007'], 2]
  ];
  const releaseFacts = featured.flatMap(f => f.tidbits.map(([icon, text]) =>
    [byId.get(f.id).name, `${icon} ${text}`, byId.get(f.id).url, f.id]));
  const questions = [
    ...general.map(([topic, explanation, url, prompt, choices, answer]) => ({topic, explanation, url, prompt, choices, answer})),
    ...[
      ['os-12.10.0', 'On the Lenovo L13 2-in-1 Gen 6, where does Ctrl+F12 take you?', ['The screen lock', 'The browser URL bar', 'The audio mixer'], 1],
      ['ums-12.13.100', 'Before a profile editor fix, which key could unexpectedly enable settings?', ['Print Screen', 'Num Lock', 'Escape'], 0],
      ['os-12.9.0', 'Which action could you newly choose when a smartcard was removed?', ['Restart the endpoint', 'Open the tray', 'Do nothing'], 2],
      ['ums-12.15.100', 'What replaced the “Never” option for jobs?', ['Deleting the schedule', 'Marking the job Inactive', 'Setting a zero-minute interval'], 1]
    ].map(([id, prompt, choices, answer]) => ({topic: byId.get(id).name, url: byId.get(id).url, prompt, choices, answer}))
  ];
  const pick = list => list[Math.floor(Math.random() * list.length)];
  function topicBadge(topic) {
    const badge = document.createElement('span'), icon = document.createElement('span');
    badge.className = 'trivia-topic';
    icon.setAttribute('aria-hidden', 'true');
    badge.append(topic);
    return badge;
  }
  let fact, question;
  function showFact(initial = false) {
    const scoped = initial && releaseFacts.filter(f => f[3] === location.hash.slice(1));
    const pool = scoped?.length ? scoped : Math.random() < 0.5 ? general : releaseFacts;
    fact = pick(pool.filter(item => item !== fact));
    const [topic, text, url] = fact;
    const facts = document.getElementById('facts');
    facts.innerHTML = `<p>${text}</p><p><a href="${url}" target="_blank" rel="noopener">Source</a></p>`;
    facts.prepend(topicBadge(topic));
  }
  const quiz = document.getElementById('quiz');
  function showQuestion() {
    question = pick(questions.filter(q => q !== question));
    quiz.innerHTML = `<h3 id="prompt">${question.prompt}</h3>
      <div class="quiz-choices" role="group" aria-labelledby="prompt">${question.choices.map((c,i) =>
        `<button class="chip" data-choice="${i}" aria-pressed="false">${c}</button>`).join('')}</div><p role="status"></p>`;
    quiz.prepend(topicBadge(question.topic));
  }
  quiz.addEventListener('click', event => {
    const b = event.target.closest('[data-choice]');
    if (!b) return;
    for (const option of b.parentElement.children) option.setAttribute('aria-pressed', option === b);
    const {answer, choices, explanation, url} = question;
    quiz.querySelector('[role=status]').innerHTML = `${+b.dataset.choice === answer ? 'Correct' : 'Not quite'}: <b>${choices[answer]}</b>. ${explanation || ''} <a href="${url}" target="_blank" rel="noopener">Source</a>`;
  });
  document.getElementById('anotherFact').onclick = () => showFact();
  document.getElementById('anotherQuestion').onclick = showQuestion;
  showFact(true);
  showQuestion();
})();
