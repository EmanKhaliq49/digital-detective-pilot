const app = document.getElementById('app');

const state = {
  screen: 'home',
  participantCode: null,
  preForm: null,
  postForm: null,
  phase: null,
  formName: null,
  testItems: [],
  testIndex: 0,
  selectedAnswer: null,
  confidence: null,
  itemStartedAt: 0,
  cases: [],
  caseIndex: 0,
  caseStartedAt: 0,
  openedClues: new Set(),
  caseFeedback: null,
  recoverySelections: new Set(),
  susAnswers: Array(10).fill(null),
  error: '',
  confusingDraft: '',
  helpfulDraft: '',
  boardEvidenceViewed: new Set(),
  selectedBoardEvidence: null
};

const SUS_QUESTIONS = [
  'I think that I would like to use this system frequently.',
  'I found the system unnecessarily complex.',
  'I thought the system was easy to use.',
  'I think that I would need the support of a technical person to be able to use this system.',
  'I found the various functions in this system were well integrated.',
  'I thought there was too much inconsistency in this system.',
  'I would imagine that most people would learn to use this system very quickly.',
  'I found the system very cumbersome to use.',
  'I felt very confident using the system.',
  'I needed to learn a lot of things before I could get going with this system.'
];

const RECOVERY_STEPS = [
  { id: 'change_password', label: 'Change the affected account password using the official app or website.' },
  { id: 'enable_2fa', label: 'Turn on two-factor authentication (2FA).' },
  { id: 'report_account', label: 'Report the suspicious activity to the service provider.' },
  { id: 'tell_trusted_adult', label: 'Tell a trusted adult or an appropriate support person.' }
];

const AVATAR_PATH = '/static/images/detective-avatar.png';

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, character => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[character]);
}

async function api(url, options = {}) {
  const response = await fetch(url, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) }
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.detail || 'Something went wrong. Please try again.');
  return data;
}

function showError(message) {
  state.error = message;
  render();
}

function errorHtml() {
  return state.error ? `<div class="error-box" role="alert">${escapeHtml(state.error)}</div>` : '';
}

function detectiveGuide(message) {
  return `
    <aside class="detective-guide" aria-label="Detective's note">
      <img src="${AVATAR_PATH}" alt="Your Victorian-style detective avatar">
      <div>
        <p class="guide-label">A NOTE FROM YOUR DETECTIVE</p>
        <p class="guide-message">${escapeHtml(message)}</p>
      </div>
    </aside>`;
}

function progress(current, total, label) {
  const percent = total ? Math.round((current / total) * 100) : 0;
  return `
    <div class="progress-row"><span>${escapeHtml(label)}</span><span>${percent}%</span></div>
    <div class="progress-track"><div class="progress-fill" style="width:${percent}%"></div></div>`;
}

function renderConsent() {
  app.innerHTML = `
    <section class="panel consent-panel">
      ${errorHtml()}
      <div class="welcome-hero">
        <div class="hero-copy">
          <p class="eyebrow">THE CASEBOOK IS OPEN</p>
          <h2>Every mystery begins with a piece of evidence.</h2>
          <p class="lead">You are the consulting detective. Your first assignment is to examine the evidence, make careful deductions and uncover the truth hidden in the digital world.</p>
          <div class="dashboard-meta">
            <span class="meta-seal">✦ Casebook No. 001</span>
            <span class="meta-seal">Eight preliminary evidence files</span>
          </div>
        </div>
        <div class="hero-avatar"><img src="${AVATAR_PATH}" alt="Illustrated Victorian detective holding a magnifying glass"></div>
      </div>
      <div class="case-briefing">
        <p class="eyebrow">A MESSAGE FROM THE DETECTIVE'S OFFICE</p>
        <p>Before the main investigations are assigned, you will examine eight short evidence dossiers. After that, the casebook will open four larger mysteries. Once those are solved, you will examine eight final dossiers and complete a short debrief.</p>
      </div>
      <p class="eyebrow">BEFORE YOU ACCEPT THE ASSIGNMENT</p>
      <h2>Research participation information</h2>
      <p class="lead">This activity studies two digital-safety skills: evaluating whether images may be AI-generated and recognising suspicious messages that may be used to compromise an online account.</p>
      <div class="note"><strong>Your investigation will include:</strong><br>
        1. Eight preliminary evidence dossiers (Form A or Form B).<br>
        2. Four main detective investigations in two casebook volumes.<br>
        3. Eight final evidence dossiers using the other matched form.<br>
        4. A 10-question usability questionnaire and two optional written questions.<br>
        <br><strong>Expected time:</strong> about 25 minutes.<br>
        <strong>Research data:</strong> the app creates a random participant code. It does not ask for your name or email address.</div>
      <div class="consent-box">
        <h3>Consent information</h3>
        <p>This is a research activity about a short digital-safety detective game. Taking part is voluntary. You may stop at any time without giving a reason. The game does not ask for your name or email address; your answers are stored using a random participant code.</p>
        <p>During the preliminary and final evidence dossiers, you will not receive hints or answer feedback. This is intentional: the researcher wants to record your own judgement before and after the detective investigations.</p>
        <p><strong>Research contact:</strong> [REPLACE WITH THE RESEARCHER'S UNIVERSITY CONTACT EMAIL BEFORE ANY STUDY SESSION].</p>
        <p class="small">Only adults aged 18 or older should take part in this current research version. Do not continue unless your department has confirmed the ethics requirements and the study has the required approval.</p>
        <label class="consent-check"><input id="consentCheck" type="checkbox"><span>I am 18 or older, I have read the information above, and I voluntarily agree to take part.</span></label>
      </div>
      <div class="button-row"><button id="startButton">I agree — open the first evidence file</button></div>
    </section>`;

  document.getElementById('startButton').addEventListener('click', startSession);
}

async function startSession() {
  state.error = '';
  const checkbox = document.getElementById('consentCheck');
  if (!checkbox.checked) {
    showError('Please tick the consent box before starting.');
    return;
  }
  try {
    const result = await api('/api/start', {
      method: 'POST',
      body: JSON.stringify({ consent_accepted: true })
    });
    state.participantCode = result.participant_code;
    state.preForm = result.pre_form;
    state.postForm = result.post_form;
    state.boardEvidenceViewed = new Set();
    state.selectedBoardEvidence = null;
    state.screen = 'preliminaryBoard';
    render();
  } catch (error) {
    showError(error.message);
  }
}

async function beginTest(phase, formName) {
  state.error = '';
  try {
    const result = await api(`/api/test/${formName}`);
    state.phase = phase;
    state.formName = formName;
    state.testItems = result.items;
    state.testIndex = 0;
    state.selectedAnswer = null;
    state.confidence = null;
    state.itemStartedAt = Date.now();
    state.screen = 'test';
    render();
  } catch (error) {
    showError(error.message);
  }
}

const PRELIMINARY_BOARD_EVIDENCE = [
  {
    id: 'market',
    number: '01',
    title: 'A photograph of the Whitechapel Market.',
    image: '/static/images/evidence-01-market.jpg',
    detail: 'A market-street photograph was submitted by a witness and entered into the case ledger. Its connection to the incident has not yet been established.'
  },
  {
    id: 'letter',
    number: '02',
    title: 'A mysterious letter found at the scene.',
    image: '/static/images/evidence-02-letter.jpg',
    detail: 'A handwritten letter, closed with a red seal, was recovered near the reported location. Its writer and intended recipient are not yet confirmed.'
  },
  {
    id: 'brooch',
    number: '03',
    title: 'A distinctive brooch linked to the case.',
    image: '/static/images/evidence-03-brooch.jpg',
    detail: 'A decorative brooch with a dark central stone was logged among the recovered objects. The case file does not yet establish whether it is the missing item.'
  },
  {
    id: 'handkerchief',
    number: '04',
    title: 'A handkerchief with initials.',
    image: '/static/images/evidence-04-handkerchief.jpg',
    detail: 'A folded handkerchief marked with the initials E.M. was found nearby. The initials alone do not identify its owner.'
  },
  {
    id: 'carriage',
    number: '05',
    title: 'A carriage seen near the market.',
    image: '/static/images/evidence-05-carriage.jpg',
    detail: 'A carriage was reportedly seen in the market area. The time, route and identity of its passengers still need to be established.'
  },
  {
    id: 'watch',
    number: '06',
    title: 'A pocket watch recovered at the scene.',
    image: '/static/images/evidence-06-pocket-watch.jpg',
    detail: 'A pocket watch was recovered close to the market entrance. Its owner and the time shown on its face have not been verified.'
  },
  {
    id: 'crown',
    number: '07',
    title: 'A torn piece of paper with a crown symbol.',
    image: '/static/images/evidence-07-crown-note.jpg',
    detail: 'A torn paper fragment bearing a crown symbol was added to the evidence ledger. Its meaning and origin remain unknown.'
  },
  {
    id: 'map',
    number: '08',
    title: 'A map with a marked location.',
    image: '/static/images/evidence-08-map.jpg',
    detail: 'A street map with one location circled in red was recovered. The mark may be relevant, but its purpose has not been confirmed.'
  }
];

function renderPreliminaryEvidenceBoard() {
  const cards = PRELIMINARY_BOARD_EVIDENCE.map((item, index) => `
    <article class="board-evidence-card ${state.boardEvidenceViewed.has(item.id) ? 'is-viewed' : ''}">
      <h3>Evidence ${item.number}</h3>
      <button class="board-evidence-image-button" type="button" data-board-evidence="${index}" aria-label="View ${escapeHtml(item.title)}">
        <img src="${item.image}" alt="${escapeHtml(item.title)}" loading="lazy" decoding="async">
      </button>
      <p>${escapeHtml(item.title)}</p>
      <button class="board-view-button" type="button" data-board-evidence="${index}">
        ${state.boardEvidenceViewed.has(item.id) ? 'Review Evidence ✓' : 'View Evidence'} <span aria-hidden="true">→</span>
      </button>
    </article>
  `).join('');

  const evidence = state.selectedBoardEvidence;
  const modal = evidence ? `
    <div class="board-evidence-modal" id="boardEvidenceModal" role="presentation">
      <section class="board-evidence-dialog" role="dialog" aria-modal="true" aria-labelledby="boardEvidenceTitle">
        <div class="board-modal-topline"><span>CONFIDENTIAL · EXHIBIT ${evidence.number}</span><button type="button" id="closeBoardEvidence" aria-label="Close evidence">×</button></div>
        <h2 id="boardEvidenceTitle">${escapeHtml(evidence.title)}</h2>
        <img src="${evidence.image}" alt="${escapeHtml(evidence.title)}" decoding="async">
        <p>${escapeHtml(evidence.detail)}</p>
        <div class="board-modal-actions"><button type="button" id="closeBoardEvidenceBottom" class="secondary">Return to evidence board</button></div>
      </section>
    </div>` : '';

  app.innerHTML = `
    <section class="preliminary-board-screen" aria-labelledby="preliminaryBoardTitle">
      <div class="preliminary-board-layout">
        <main class="preliminary-board-main">
          <header class="preliminary-board-heading">
            <div class="board-magnifier" aria-hidden="true">⌕</div>
            <div class="board-heading-copy">
              <h2 id="preliminaryBoardTitle">PRELIMINARY CASE FILES</h2>
              <p>Examine the evidence and familiarise yourself with the ongoing investigation.</p>
            </div>
            <div class="board-heading-ornament" aria-hidden="true">❧ ❖ ❧</div>
          </header>
          <div class="preliminary-evidence-grid">${cards}</div>
          <div class="preliminary-board-footnote"><span>THE VICTORIAN CASEBOOK</span><span>8 PIECES OF EVIDENCE · EXAMINE EACH EXHIBIT</span></div>
        </main>
        <aside class="preliminary-board-sidebar">
          <section class="board-side-section">
            <h3>CASE OBJECTIVE</h3>
            <p>Review all preliminary evidence to gain a clearer understanding of the case.</p>
          </section>
          <div class="board-side-divider" aria-hidden="true">❧ ❖ ❧</div>
          <section class="board-side-section board-reminder">
            <div class="board-bulb" aria-hidden="true">✦</div>
            <h3>KEY REMINDER</h3>
            <p>Look closely at every detail. The truth is often hidden in the small things.</p>
          </section>
          <div class="board-detective-portrait"><img src="${AVATAR_PATH}" alt="Your Victorian detective"></div>
        </aside>
      </div>
      <div class="preliminary-board-continue">
        <p>When you are ready, open the first set of assessment dossiers.</p>
        <button id="beginPreliminaryCasesButton" type="button">Begin Preliminary Case Files <span aria-hidden="true">→</span></button>
      </div>
      ${modal}
    </section>`;

  document.querySelectorAll('[data-board-evidence]').forEach(button => {
    button.addEventListener('click', () => {
      const index = Number(button.dataset.boardEvidence);
      state.selectedBoardEvidence = PRELIMINARY_BOARD_EVIDENCE[index];
      state.boardEvidenceViewed.add(state.selectedBoardEvidence.id);
      renderPreliminaryEvidenceBoard();
      const closeButton = document.getElementById('closeBoardEvidence');
      if (closeButton) closeButton.focus();
    });
  });

  const closeModal = () => {
    state.selectedBoardEvidence = null;
    renderPreliminaryEvidenceBoard();
  };
  const closeTop = document.getElementById('closeBoardEvidence');
  const closeBottom = document.getElementById('closeBoardEvidenceBottom');
  if (closeTop) closeTop.addEventListener('click', closeModal);
  if (closeBottom) closeBottom.addEventListener('click', closeModal);
  const modalEl = document.getElementById('boardEvidenceModal');
  if (modalEl) modalEl.addEventListener('click', event => {
    if (event.target === modalEl) closeModal();
  });

  document.getElementById('beginPreliminaryCasesButton').addEventListener('click', () => {
    state.selectedBoardEvidence = null;
    beginTest('pre', state.preForm);
  });
}

const PRELIMINARY_DOSSIER_TITLES = [
  'The Photograph from Ashcombe Hall',
  'The Garden Beyond the Iron Gate',
  'The Witness at the Market Square',
  'The Portrait in the Conservatory',
  'The Midnight Account Notice',
  'The School Bulletin',
  'The Unclaimed Prize Letter',
  'The Study Group Invitation'
];

function dossierTitle(item, index) {
  return item.dossier_title || PRELIMINARY_DOSSIER_TITLES[index] || `Evidence Dossier ${String(index + 1).padStart(2, '0')}`;
}

function renderTest() {
  const item = state.testItems[state.testIndex];
  const total = state.testItems.length;
  const isImage = item.item_type === 'image';
  const title = dossierTitle(item, state.testIndex);
  const phaseName = state.phase === 'pre' ? 'PRELIMINARY CASE FILES' : 'FINAL CASE FILES';
  const assessmentTitle = state.phase === 'pre'
  ? 'INITIAL ASSESSMENT — PRE-TEST'
  : 'FINAL ASSESSMENT — POST-TEST';

  const assessmentNotice = state.phase === 'pre'
  ? 'You are about to begin your initial assessment. Answer each question based on your current knowledge, before investigating the cases.'
  : 'You have completed all four investigations. You are now taking the final assessment. Answer each question independently, just as you did before the investigations.';
  const phaseSentence = state.phase === 'pre'
    ? 'These opening dossiers establish your starting deductions before the main investigations.'
    : 'These closing dossiers complete the investigation record using the other matched set of evidence.';
  const exhibitType = isImage ? 'PHOTOGRAPHIC EXHIBIT' : 'RECOVERED CORRESPONDENCE';
  const taskText = isImage
    ? 'Examine the photograph recovered for this file. Decide whether it is a real photograph or an AI-generated image.'
    : 'Examine the recovered message. Decide whether it is a phishing attempt or a legitimate message.';
  const options = item.options.map(option => `
    <button class="choice deduction-choice ${state.selectedAnswer === option ? 'selected' : ''}" data-answer="${escapeHtml(option)}">
      <span class="deduction-mark" aria-hidden="true">${state.selectedAnswer === option ? '✓' : '○'}</span>
      <span>${escapeHtml(option)}</span>
    </button>
  `).join('');

  const percent = total ? Math.round(((state.testIndex + 1) / total) * 100) : 0;
  let exhibitHtml = '';
  if (isImage) {
    exhibitHtml = `
      <div class="evidence-exhibit dossier-exhibit">
        <div class="exhibit-topline"><span>EXHIBIT ${String(state.testIndex + 1).padStart(2, '0')}</span><span>${exhibitType}</span></div>
        <div id="imageFallback" class="image-placeholder">
          <div><strong>Photographic exhibit not attached yet</strong>
          Add the documented test image to <code>static/images</code>. Use the exact filename listed in your research asset register.</div>
        </div>
        <img id="testStimulusImage" class="stimulus-image dossier-image" src="${escapeHtml(item.asset)}" alt="Photographic evidence for ${escapeHtml(title)}" hidden>
        <p class="exhibit-caption">${escapeHtml(item.evidence_caption || item.stimulus || 'Photographic evidence recovered during the investigation.')}</p>
      </div>`;
  } else {
    exhibitHtml = `
      <div class="evidence-exhibit message-exhibit dossier-exhibit">
        <div class="exhibit-topline"><span>EXHIBIT ${String(state.testIndex + 1).padStart(2, '0')}</span><span>${exhibitType}</span></div>
        <div class="recovered-message">
          <div class="message-folder-label">RECOVERED DIGITAL MESSAGE · FICTIONAL SERVICE</div>
          <pre class="message-stimulus">${escapeHtml(item.stimulus)}</pre>
          <div class="message-evidence-footer">Preserved as evidence for this investigation. Do not reply to the message or open any link.</div>
        </div>
      </div>`;
  }

  app.innerHTML = `
    <section class="panel dossier-panel parchment-dossier">
      ${errorHtml()}
      <div class="dossier-file-tab">
  ${state.phase === 'pre' ? 'PRE-TEST' : 'POST-TEST'}
  · QUESTION ${state.testIndex + 1} / ${total}
</div>
      <div class="dossier-paper-content">
        <div class="assessment-stage-banner ${state.phase}">
  <div class="assessment-stage-label">${escapeHtml(assessmentTitle)}</div>
  <p>${escapeHtml(assessmentNotice)}</p>
</div>
          <div class="dossier-progress-heading">
            <span>${escapeHtml(phaseName)} · FILE ${state.testIndex + 1} OF ${total}</span>
          </div>
          <div class="dossier-progress-track" role="progressbar" aria-valuenow="${percent}" aria-valuemin="0" aria-valuemax="100" aria-label="Investigation progress">
            <div class="dossier-progress-fill" style="width:${percent}%"></div>
            <span class="dossier-progress-marker" style="left:calc(${percent}% - 4px)" aria-hidden="true"></span>
            <span class="dossier-progress-value">${percent}%</span>
          </div>
        </div>
        <span class="dossier-wax-seal" aria-hidden="true">✦</span>
        <div class="dossier-section-meta">
          <span>${escapeHtml(phaseName)} · CONFIDENTIAL</span>
          <span>${state.phase === 'pre' ? 'BEFORE THE MAIN INVESTIGATIONS' : 'AFTER THE MAIN INVESTIGATIONS'}</span>
        </div>
        <div class="dossier-title-row">
          <div class="dossier-title-copy">
            <h2>${escapeHtml(title)}</h2>
            <p class="small">${isImage ? 'A photograph has been recovered and entered into the evidence ledger.' : 'A written communication has been recovered and entered into the evidence ledger.'}</p>
            <span class="dossier-confidential-stamp">CONFIDENTIAL</span>
          </div>
          <div class="hero-avatar dossier-avatar dossier-avatar-photo"><img src="${AVATAR_PATH}" alt="Your detective avatar"></div>
        </div>
        <div class="dossier-note-wrap">
          ${detectiveGuide(phaseSentence)}
        </div>
        <div class="case-briefing dossier-briefing">
          <span class="dossier-tape dossier-tape-left" aria-hidden="true"></span>
          <span class="dossier-tape dossier-tape-right" aria-hidden="true"></span>
          <p class="eyebrow">YOUR ASSIGNMENT</p>
          <p>${escapeHtml(item.briefing || taskText)}</p>
        </div>
        <h3 class="evidence-heading dossier-evidence-heading">Examine the recovered evidence</h3>
        ${exhibitHtml}
        <div class="verdict-area dossier-verdict">
          <p class="eyebrow">RECORD YOUR DEDUCTION</p>
          <h3>${escapeHtml(item.prompt)}</h3>
          <p class="small">Choose the conclusion that best fits the evidence currently before you.</p>
          <div class="choice-list">${options}</div>
          <div class="confidence-block">
            <strong>How confident are you in this deduction?</strong>
            <p class="small">1 = Not at all confident · 5 = Very confident</p>
            <div class="rating-row">${[1,2,3,4,5].map(number => `<button class="${state.confidence === number ? 'selected' : ''}" data-confidence="${number}">${number}</button>`).join('')}</div>
          </div>
        </div>
        <div class="assessment-seal-note"><span class="seal-note-icon" aria-hidden="true">✦</span>No extra clues or solution are provided in these assessment files. Make your own deduction and seal your finding.</div>
        <div class="button-row dossier-submit-row"><button id="submitAnswerButton" ${state.selectedAnswer && state.confidence ? '' : 'disabled'}>Seal finding and open next file →</button></div>
        <div class="dossier-footer-line"><span>THE DIGITAL DETECTIVE</span><span>OBSERVE · QUESTION · DEDUCE</span></div>
      </div>
    </section>`;

  document.querySelectorAll('[data-answer]').forEach(button => {
    button.addEventListener('click', () => {
      state.selectedAnswer = button.dataset.answer;
      renderTest();
    });
  });
  document.querySelectorAll('[data-confidence]').forEach(button => {
    button.addEventListener('click', () => {
      state.confidence = Number(button.dataset.confidence);
      renderTest();
    });
  });
  const image = document.getElementById('testStimulusImage');
  if (image) {
    image.addEventListener('load', () => {
      image.hidden = false;
      const fallback = document.getElementById('imageFallback');
      if (fallback) fallback.hidden = true;
    });
    image.addEventListener('error', () => {
      image.hidden = true;
      const fallback = document.getElementById('imageFallback');
      if (fallback) fallback.hidden = false;
    });
    if (image.complete && image.naturalWidth > 0) {
      image.hidden = false;
      const fallback = document.getElementById('imageFallback');
      if (fallback) fallback.hidden = true;
    }
  }
  document.getElementById('submitAnswerButton').addEventListener('click', submitTestAnswer);
}

async function submitTestAnswer() {
  const item = state.testItems[state.testIndex];
  if (!state.selectedAnswer || !state.confidence) return;
  state.error = '';
  try {
    await api('/api/answer', {
      method: 'POST',
      body: JSON.stringify({
        participant_code: state.participantCode,
        phase: state.phase,
        form_name: state.formName,
        item_id: item.item_id,
        answer_given: state.selectedAnswer,
        confidence: state.confidence,
        response_time_ms: Math.max(0, Date.now() - state.itemStartedAt)
      })
    });
    if (state.testIndex < state.testItems.length - 1) {
      state.testIndex += 1;
      state.selectedAnswer = null;
      state.confidence = null;
      state.itemStartedAt = Date.now();
      renderTest();
    } else if (state.phase === 'pre') {
      await loadGame();
    } else {
      state.screen = 'sus';
      render();
    }
  } catch (error) {
    showError(error.message);
  }
}

async function loadGame() {
  state.error = '';
  try {
    const result = await api('/api/cases');
    state.cases = result.cases;
    state.caseIndex = 0;
    state.caseFeedback = null;
    state.openedClues = new Set();
    state.screen = 'dashboard';
    render();
  } catch (error) {
    showError(error.message);
  }
}

function casePresentation(caseItem) {
  return {
    ...caseItem,
    evidenceCaption: caseItem.evidence_caption || 'Recovered evidence from this investigation.'
  };
}

function renderRecoveredMessageEvidence(caseItem) {
  if (caseItem.case_id === 'SAFE-01') {
    return `
      <div class="evidence-exhibit recovered-case-exhibit">
        <div class="exhibit-topline"><span>EXHIBIT C</span><span>RECOVERED EMAIL · NORTHSTAR NOTES</span></div>
        <div class="recovered-message">
          <div class="message-folder-label">ASHCOMBE SOCIETY · ARCHIVE ACCESS NOTICE</div>
          <div class="message-meta"><b>From:</b> Northstar Notes Support · unverified sender</div>
          <div class="message-meta"><b>Subject:</b> Immediate action required</div>
          <pre class="message-stimulus">Your archive access will be suspended in ten minutes. Use the sign-in button in this message to confirm your password and keep access.\n\nNorthstar Notes Support</pre>
          <div class="message-evidence-footer">Fictional evidence. The message contains no live link. The archivist recalls using the sign-in button and submitting account details; the destination has not yet been independently verified.</div>
        </div>
      </div>`;
  }
  if (caseItem.case_id === 'SAFE-02') {
    return `
      <div class="evidence-exhibit recovered-case-exhibit">
        <div class="exhibit-topline"><span>EXHIBIT D</span><span>ACCOUNT ACTIVITY & PRESERVED POSTS</span></div>
        <div class="account-evidence-card">
          <div class="account-evidence-heading">CAMPUSCLOUD · SECURITY ACTIVITY</div>
          <div class="account-alert"><b>Unfamiliar sign-in</b><span>A device the student does not recognise accessed the society account. The alert was recorded after another service reported a password exposure.</span></div>
          <div class="message-folder-label">PRESERVED POST · FICTIONAL ACCOUNT</div>
          <div class="chat-bubble received">Everyone should see this. I am posting from this account now.</div>
          <div class="message-evidence-footer">Fictional case evidence. The student denies making the post. Preserve the record; do not repost or engage with the abusive account.</div>
        </div>
      </div>`;
  }
  return `<div class="evidence-exhibit"><div class="exhibit-topline"><span>RECOVERED EXHIBIT</span><span>CASE RECORD</span></div><div class="message-stimulus">${escapeHtml(caseItem.story)}</div></div>`;
}

function renderDashboard() {
  const total = state.cases.length;
  const current = state.cases[state.caseIndex] ? casePresentation(state.cases[state.caseIndex]) : null;
  const completed = state.caseIndex;
  const moduleNames = [...new Set(state.cases.map(item => casePresentation(item).module))];

  const moduleSections = moduleNames.map((moduleName, moduleIndex) => {
    const moduleCases = state.cases
      .map((item, originalIndex) => ({ ...item, originalIndex }))
      .filter(item => casePresentation(item).module === moduleName);
    const cards = moduleCases.map(item => {
      let statusClass = 'locked';
      let statusText = 'SEALED';
      if (item.originalIndex < state.caseIndex) {
        statusClass = 'solved';
        statusText = 'SOLVED';
      } else if (item.originalIndex === state.caseIndex) {
        statusClass = 'current';
        statusText = 'READY';
      }
      return `
        <article class="case-file-card ${statusClass}">
          <div class="case-file-top">
            <span class="case-file-id">FILE ${String(item.originalIndex + 1).padStart(2, '0')}</span>
            <span class="status-seal">${statusText}</span>
          </div>
          <div>
            <h4>${escapeHtml(casePresentation(item).title)}</h4>
            <p>${item.originalIndex < state.caseIndex ? 'This investigation has been completed.' : item.originalIndex === state.caseIndex ? 'Your next assignment awaits.' : 'This file will be opened later in the investigation.'}</p>
          </div>
        </article>`;
    }).join('');
    return `
      <div class="casebook-heading"><h3>${escapeHtml(moduleName)}</h3><span>VOLUME ${String(moduleIndex + 1).padStart(2, '0')}</span></div>
      <div class="casebook-grid">${cards}</div>`;
  }).join('');

  app.innerHTML = `
    <section class="panel">
      ${errorHtml()}
      <div class="dashboard-hero">
        <div class="hero-copy">
          <p class="eyebrow">THE DETECTIVE'S HEADQUARTERS</p>
          <h2>Welcome back, Detective.</h2>
          <p class="lead">Your casebook is open. Study each piece of evidence, reveal the clues and make your deductions carefully.</p>
          <div class="dashboard-meta">
            <span class="meta-seal">✦ ${completed} of ${total} files solved</span>
            <span class="meta-seal">Casebook in progress</span>
          </div>
        </div>
        <div class="hero-avatar"><img src="${AVATAR_PATH}" alt="Your detective avatar in the headquarters"></div>
      </div>
      ${progress(completed, total, 'Overall investigation progress')}
      <p class="eyebrow">YOUR ASSIGNMENTS</p>
      <h2>The casebook</h2>
      <p class="small">The files are arranged as a chain of mysteries. Examine each exhibit, uncover the clues and solve the current case to open the next file.</p>
      ${moduleSections}
      <div class="dashboard-action">
        <div>
          <p class="eyebrow">NEXT ASSIGNMENT · FILE ${String(state.caseIndex + 1).padStart(2, '0')}</p>
          <p><strong>${escapeHtml(current ? current.title : 'All cases completed')}</strong></p>
        </div>
        <button id="openCaseButton">Open the case file →</button>
      </div>
    </section>`;

  document.getElementById('openCaseButton').addEventListener('click', () => {
    state.screen = 'game';
    state.caseStartedAt = Date.now();
    state.openedClues = new Set();
    render();
  });
}

function renderSourceCredit(credit) {
  if (!credit) return '';
  if (typeof credit === 'string') {
    return `<p class="small exhibit-attribution"><b>Exhibit provenance:</b> ${escapeHtml(credit)}</p>`;
  }
  const sourceLink = credit.source_url
    ? `<a href="${escapeHtml(credit.source_url)}" target="_blank" rel="noopener noreferrer">Original source</a>`
    : '';
  const licenseLink = credit.license_url
    ? `<a href="${escapeHtml(credit.license_url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(credit.license || 'Licence')}</a>`
    : escapeHtml(credit.license || '');
  const extras = [credit.additional, sourceLink, licenseLink].filter(Boolean).join(' · ');
  return `<p class="small exhibit-attribution"><b>Exhibit credit:</b> ${escapeHtml(credit.credit || '')}${extras ? ` · ${extras}` : ''}</p>`;
}

function renderGameCase() {
  const rawCase = state.cases[state.caseIndex];
  const current = casePresentation(rawCase);
  const total = state.cases.length;
  const caseNumber = state.caseIndex + 1;
  const percent = total ? Math.round((caseNumber / total) * 100) : 0;
  const moduleLabel = current.module || 'THE VICTORIAN CASEBOOK';

  const clueCards = current.clues.map((clue, index) => {
    const opened = state.openedClues.has(clue.clue_id);
    return `
      <article class="clue-card dossier-clue-card ${opened ? 'clue-opened' : ''}">
        <div class="dossier-clue-card-top">
          <span class="clue-number">EVIDENCE NOTE ${String(index + 1).padStart(2, '0')}</span>
          <span class="clue-status">${opened ? 'EXAMINED' : 'SEALED'}</span>
        </div>
        <button type="button" data-clue="${escapeHtml(clue.clue_id)}" aria-expanded="${opened ? 'true' : 'false'}">
          <span class="dossier-clue-symbol" aria-hidden="true">${opened ? '✓' : '+'}</span>
          <span>${escapeHtml(clue.label)}</span>
        </button>
        ${opened ? `<p class="clue-detail">${escapeHtml(clue.detail)}</p>` : '<p class="dossier-clue-prompt">Open this note to inspect the detective’s observation.</p>'}
      </article>`;
  }).join('');

  let evidenceHtml = '';
  if (current.image) {
    evidenceHtml = `
      <div class="evidence-exhibit dossier-exhibit main-evidence-exhibit">
        <div class="exhibit-topline"><span>RECOVERED EXHIBIT</span><span>PHOTOGRAPHIC EVIDENCE</span></div>
        <div id="gameImageFallback" class="image-placeholder"><div><strong>Evidence image not available</strong>
        Add the documented training image to <code>static/images</code>. Expected file: ${escapeHtml(current.image.split('/').pop())}</div></div>
        <img id="gameImage" class="stimulus-image dossier-image" src="${escapeHtml(current.image)}" alt="${escapeHtml(current.image_alt)}" hidden>
        <p class="exhibit-caption">${escapeHtml(current.evidenceCaption)}</p>
      </div>`;
  } else {
    evidenceHtml = renderRecoveredMessageEvidence(current);
  }

  let actionHtml = '';
  if (state.caseFeedback) {
    actionHtml = `
      <section class="solution-dossier main-case-solution" aria-live="polite">
        <div class="solution-dossier-heading">
          <span class="verdict-stamp ${state.caseFeedback.correct ? '' : 'rethink'}">${state.caseFeedback.correct ? 'DEDUCTION CONFIRMED' : 'CASE EXPLANATION'}</span>
          <span class="solution-file-label">SOLUTION DOSSIER · FILE ${String(caseNumber).padStart(2, '0')}</span>
        </div>
        <h3>${state.caseFeedback.correct ? 'Well observed, Detective.' : 'Every case teaches us something.'}</h3>
        <p class="solution-answer"><b>What the evidence supports:</b> ${escapeHtml(state.caseFeedback.correct_answer)}</p>
        <p>${escapeHtml(state.caseFeedback.feedback)}</p>
        ${renderSourceCredit(state.caseFeedback.source_credit)}
      </section>
      <div class="button-row dossier-submit-row">
        <button id="caseContinueButton">${state.caseFeedback.recovery_required ? "Open the Victim's File →" : 'Return to the casebook →'}</button>
      </div>`;
  } else {
    actionHtml = `
      <section class="verdict-area dossier-verdict main-case-verdict">
        <p class="eyebrow">YOUR FINAL DEDUCTION</p>
        <h3>${escapeHtml(current.question)}</h3>
        <p class="small">Study the exhibits and your opened evidence notes before choosing the explanation that best fits.</p>
        <div class="choice-list">
          ${current.options.map((option, index) => `
            <button class="choice deduction-choice" type="button" data-verdict="${escapeHtml(option)}">
              <span class="deduction-option-number">${String.fromCharCode(65 + index)}</span>
              <span>${escapeHtml(option)}</span>
            </button>`).join('')}
        </div>
      </section>`;
  }

  app.innerHTML = `
    <section class="panel dossier-panel parchment-dossier main-case-dossier">
      ${errorHtml()}
      <div class="dossier-file-tab">CASE ${String(caseNumber).padStart(2, '0')} / ${String(total).padStart(2, '0')}</div>
      <div class="dossier-paper-content">
        <div class="dossier-progress-wrap">
          <div class="dossier-progress-heading">
            <span>MAIN INVESTIGATIONS · FILE ${caseNumber} OF ${total}</span>
          </div>
          <div class="dossier-progress-track" role="progressbar" aria-valuenow="${percent}" aria-valuemin="0" aria-valuemax="100" aria-label="Main investigation progress">
            <div class="dossier-progress-fill" style="width:${percent}%"></div>
            <span class="dossier-progress-marker" style="left:calc(${percent}% - 4px)" aria-hidden="true"></span>
            <span class="dossier-progress-value">${percent}%</span>
          </div>
        </div>
        <span class="dossier-wax-seal" aria-hidden="true">✦</span>
        <div class="dossier-section-meta">
          <span>${escapeHtml(moduleLabel)} · CONFIDENTIAL</span>
          <span>THE DETECTIVE'S ACTIVE CASE</span>
        </div>
        <div class="dossier-title-row">
          <div class="dossier-title-copy">
            <h2>${escapeHtml(current.title)}</h2>
            <p class="small">A new mystery has been entered into the casebook. Examine every exhibit before reaching a conclusion.</p>
            <span class="dossier-confidential-stamp">CONFIDENTIAL</span>
          </div>
          <div class="hero-avatar dossier-avatar dossier-avatar-photo"><img src="${AVATAR_PATH}" alt="Your detective avatar"></div>
        </div>
        <div class="dossier-note-wrap">
          ${detectiveGuide('A new mystery is before us. Examine the recovered exhibit, open the evidence notes and make your deduction only when you are ready.')}
        </div>
        <div class="case-briefing dossier-briefing">
          <span class="dossier-tape dossier-tape-left" aria-hidden="true"></span>
          <span class="dossier-tape dossier-tape-right" aria-hidden="true"></span>
          <p class="eyebrow">THE CASE BRIEFING</p>
          <p>${escapeHtml(current.story)}</p>
        </div>
        <div class="dossier-subheading-row">
          <h3 class="evidence-heading dossier-evidence-heading">Evidence recovered by the detective</h3>
          <span class="dossier-index-mark">EXHIBIT ${String.fromCharCode(65 + state.caseIndex)}</span>
        </div>
        ${evidenceHtml}
        <div class="dossier-subheading-row dossier-clue-heading-row">
          <h3 class="evidence-heading dossier-evidence-heading">Evidence notes and clues</h3>
          <span class="dossier-index-mark">${current.clues.length} NOTES</span>
        </div>
        <p class="small dossier-instruction">Open the notes you consider useful. Each one reveals an observation from the detective's investigation.</p>
        <div class="clue-list dossier-clue-list">${clueCards}</div>
        ${actionHtml}
        <div class="dossier-footer-line"><span>THE DIGITAL DETECTIVE</span><span>OBSERVE · QUESTION · DEDUCE</span></div>
      </div>
    </section>`;

  const image = document.getElementById('gameImage');
  if (image) {
    image.addEventListener('load', () => {
      image.hidden = false;
      const fallback = document.getElementById('gameImageFallback');
      if (fallback) fallback.hidden = true;
    });
    image.addEventListener('error', () => {
      image.hidden = true;
      const fallback = document.getElementById('gameImageFallback');
      if (fallback) fallback.hidden = false;
    });
    if (image.complete && image.naturalWidth > 0) {
      image.hidden = false;
      const fallback = document.getElementById('gameImageFallback');
      if (fallback) fallback.hidden = true;
    }
  }
  document.querySelectorAll('[data-clue]').forEach(button => {
    button.addEventListener('click', () => openClue(button.dataset.clue));
  });
  document.querySelectorAll('[data-verdict]').forEach(button => {
    button.addEventListener('click', () => submitCaseAnswer(button.dataset.verdict));
  });
  const continueButton = document.getElementById('caseContinueButton');
  if (continueButton) continueButton.addEventListener('click', continueAfterCase);
}

async function openClue(clueId) {
  if (state.openedClues.has(clueId)) return;
  const current = state.cases[state.caseIndex];
  state.openedClues.add(clueId);
  try {
    await api('/api/game-event', {
      method: 'POST',
      body: JSON.stringify({
        participant_code: state.participantCode,
        case_id: current.case_id,
        event_type: 'clue_opened',
        event_value: clueId,
        response_time_ms: Math.max(0, Date.now() - state.caseStartedAt)
      })
    });
    renderGameCase();
  } catch (error) {
    showError(error.message);
  }
}

async function submitCaseAnswer(answer) {
  const current = state.cases[state.caseIndex];
  state.error = '';
  try {
    state.caseFeedback = await api('/api/case-answer', {
      method: 'POST',
      body: JSON.stringify({
        participant_code: state.participantCode,
        case_id: current.case_id,
        answer_given: answer,
        response_time_ms: Math.max(0, Date.now() - state.caseStartedAt)
      })
    });
    renderGameCase();
  } catch (error) {
    showError(error.message);
  }
}

function continueAfterCase() {
  const current = state.cases[state.caseIndex];
  if (state.caseFeedback && state.caseFeedback.recovery_required) {
    state.recoverySelections = new Set();
    state.screen = 'recovery';
    render();
    return;
  }
  moveToNextCase();
}

function renderRecovery() {
  const current = casePresentation(state.cases[state.caseIndex]);
  const steps = current.recovery_steps || [];
  const supportTitle = current.support_title || "The Victim's File · A safe response plan";
  const supportMessage = current.support_message || 'Choose the actions that would help the person affected.';
  app.innerHTML = `
    <section class="panel parchment-dossier">
      ${errorHtml()}
      <div class="dossier-file-tab">FOLLOW-UP FILE</div>
      <div class="dossier-paper-content">
        <p class="eyebrow">LINKED MINI-CASE · THE VICTIM'S FILE</p>
        <h2>${escapeHtml(supportTitle)}</h2>
        ${detectiveGuide('A good detective does more than discover what happened. We must also know how to help the person affected respond safely.')}
        <div class="case-briefing dossier-briefing">
          <p class="eyebrow">FOLLOW-UP SCENARIO</p>
          <p><strong>${escapeHtml(current.title)}</strong></p>
          <p>${escapeHtml(supportMessage)}</p>
        </div>
        <h3 class="evidence-heading">Choose the steps in your support plan</h3>
        <div class="clue-list">
          ${steps.map((step, index) => `
            <label class="recovery-step">
              <input type="checkbox" data-recovery="${escapeHtml(step.id)}" ${state.recoverySelections.has(step.id) ? 'checked' : ''}>
              <span><b>Action ${String(index + 1).padStart(2, '0')}.</b> ${escapeHtml(step.label)}</span>
            </label>`).join('')}
        </div>
        <div class="warning">Choose every action you believe would help. A young person should not have to handle threats, harassment or account compromise alone.</div>
        <div class="button-row"><button id="saveRecoveryButton">Seal the support plan and continue →</button></div>
      </div>
    </section>`;
  document.querySelectorAll('[data-recovery]').forEach(input => {
    input.addEventListener('change', () => {
      if (input.checked) state.recoverySelections.add(input.dataset.recovery);
      else state.recoverySelections.delete(input.dataset.recovery);
    });
  });
  document.getElementById('saveRecoveryButton').addEventListener('click', saveRecovery);
}

async function saveRecovery() {
  const current = state.cases[state.caseIndex];
  state.error = '';
  try {
    await api('/api/recovery', {
      method: 'POST',
      body: JSON.stringify({
        participant_code: state.participantCode,
        case_id: current.case_id,
        selected_steps: Array.from(state.recoverySelections)
      })
    });
    moveToNextCase();
  } catch (error) {
    showError(error.message);
  }
}

function moveToNextCase() {
  state.caseIndex += 1;
  state.caseFeedback = null;
  state.openedClues = new Set();
  state.caseStartedAt = 0;
  if (state.caseIndex >= state.cases.length) {
    // Show a clear main-game completion moment before the post-test begins.
    // The post-test remains part of the study and starts only when the player continues.
    state.screen = 'casesComplete';
    render();
  } else {
    state.screen = 'dashboard';
    render();
  }
}

function renderCasesComplete() {
  app.innerHTML = `
    <section class="panel casebook-complete-panel">
      ${errorHtml()}
      <div class="casebook-complete-heading">
        <p class="eyebrow">THE FOUR MAIN INVESTIGATIONS ARE CLOSED</p>
        <span class="casebook-complete-stamp">CASEBOOK COMPLETE</span>
      </div>
      <div class="welcome-hero casebook-complete-hero">
        <div class="hero-copy">
          <p class="eyebrow">A FINAL NOTE FROM YOUR DETECTIVE</p>
          <h2>Splendid work, Detective!</h2>
          <p class="lead">You've solved all four mysteries. Your patience, careful observations and willingness to examine every clue helped bring each investigation to a close.</p>
        </div>
        <div class="hero-avatar">
          <img src="${AVATAR_PATH}" alt="Your Victorian detective congratulating you">
        </div>
      </div>
      <div class="casebook-complete-note">
        <span class="casebook-note-seal" aria-hidden="true">✦</span>
        <div>
          <p class="casebook-note-label">THE DETECTIVE'S MESSAGE</p>
          <p>“A fine piece of work. Remember, a good detective never rushes to judgement: examine the evidence, question what seems certain, and choose the safest course when someone needs help.”</p>
        </div>
      </div>
      <div class="casebook-complete-status">
        <span class="casebook-complete-count">✦ 4 OF 4 MAIN CASES SOLVED ✦</span>
        <span class="casebook-complete-subtitle">One final set of evidence remains in the casebook.</span>
      </div>
      <p class="casebook-complete-next">Before the investigation record can be sealed, please examine the final eight evidence dossiers. They contain new examples, so give each one the same careful attention.</p>
      <div class="button-row casebook-complete-actions">
        <button id="finalDossiersButton">Open the final evidence dossiers →</button>
      </div>
      <div class="dossier-footer-line"><span>THE VICTORIAN CASEBOOK</span><span>MAIN INVESTIGATIONS: 04 / 04</span></div>
    </section>`;

  document.getElementById('finalDossiersButton').addEventListener('click', () => {
    beginTest('post', state.postForm);
  });
}

function renderSus() {
  app.innerHTML = `
    <section class="panel">
      ${errorHtml()}
      ${progress(1, 1, 'Final questionnaire')}
      <p class="eyebrow">THE DETECTIVE'S DEBRIEF · USABILITY RECORD</p>
      <div class="debrief-hero">${detectiveGuide('The investigation is complete. Before the casebook is closed, please record how the experience felt to use.')}<h2>How was the casebook to use?</h2></div>
      <p class="small">For each statement, choose one response. 1 = Strongly disagree; 5 = Strongly agree.</p>
      ${SUS_QUESTIONS.map((question, index) => `
        <div class="sus-item">
          <p>${index + 1}. ${escapeHtml(question)}</p>
          <div class="rating-row">${[1,2,3,4,5].map(value => `<button data-sus-index="${index}" data-sus-value="${value}" class="${state.susAnswers[index] === value ? 'selected' : ''}">${value}</button>`).join('')}</div>
          <div class="likert-labels"><span>Strongly disagree</span><span>Strongly agree</span></div>
        </div>`).join('')}
      <div class="sus-item">
        <label for="confusing"><strong>What was confusing?</strong></label>
        <textarea id="confusing" placeholder="Your answer is optional.">${escapeHtml(state.confusingDraft)}</textarea>
      </div>
      <div class="sus-item">
        <label for="helpful"><strong>What helped?</strong></label>
        <textarea id="helpful" placeholder="Your answer is optional.">${escapeHtml(state.helpfulDraft)}</textarea>
      </div>
      <div class="button-row"><button id="submitSusButton">Seal the debrief and close the casebook</button></div>
    </section>`;

  document.querySelectorAll('[data-sus-index]').forEach(button => {
    button.addEventListener('click', () => {
      const index = Number(button.dataset.susIndex);
      const value = Number(button.dataset.susValue);
      state.susAnswers[index] = value;
      state.confusingDraft = document.getElementById('confusing').value;
      state.helpfulDraft = document.getElementById('helpful').value;
      renderSus();
    });
  });
  document.getElementById('confusing').addEventListener('input', event => state.confusingDraft = event.target.value);
  document.getElementById('helpful').addEventListener('input', event => state.helpfulDraft = event.target.value);
  document.getElementById('submitSusButton').addEventListener('click', submitSus);
}

async function submitSus() {
  state.error = '';
  if (state.susAnswers.some(answer => answer === null)) {
    showError('Please answer all 10 usability questions before submitting.');
    return;
  }
  try {
    const result = await api('/api/questionnaire', {
      method: 'POST',
      body: JSON.stringify({
        participant_code: state.participantCode,
        sus_answers: state.susAnswers,
        confusing: state.confusingDraft,
        helpful: state.helpfulDraft
      })
    });
    state.susScore = result.sus_score;
    state.screen = 'done';
    render();
  } catch (error) {
    showError(error.message);
  }
}

function renderDone() {
  app.innerHTML = `
    <section class="panel">
      <div class="welcome-hero">
        <div class="hero-copy">
          <p class="eyebrow">INVESTIGATION COMPLETE</p>
          <h2>Well done, Detective.</h2>
          <p class="lead">You have completed the casebook and the final research form. Thank you for helping us learn how interactive mysteries can support safer digital choices.</p>
        </div>
        <div class="hero-avatar"><img src="${AVATAR_PATH}" alt="Your detective avatar"></div>
      </div>
      <p>Your anonymous participant code is:</p>
      <p class="completion-code">${escapeHtml(state.participantCode)}</p>
      <p class="small">Please do not share quiz answers with people who have not yet taken part. The researcher will export the anonymised records separately.</p>
      <div class="button-row"><button id="finishButton">Close this casebook</button></div>
    </section>`;
  document.getElementById('finishButton').addEventListener('click', () => {
    app.innerHTML = '<section class="panel"><h2>This investigation is closed.</h2><p>Thank you. You may now close this page.</p></section>';
  });
}


function renderHome() {
  app.innerHTML = `
    <section class="home-screen" id="homeScene" aria-label="The detective's office">
      <div class="home-topline">
        <span class="home-seal">✦ THE VICTORIAN CASEBOOK</span>
        <span class="home-edition">AN INTERACTIVE MYSTERY ADVENTURE</span>
      </div>
      <div class="home-content">
        <div class="home-copy">
          <p class="home-kicker">THE OFFICE OF SPECIAL INVESTIGATIONS</p>
          <h1>THE DIGITAL<br><em>DETECTIVE</em></h1>
          <p class="home-tagline">Every mystery leaves a trace.<br>Every clue brings you closer to the truth.</p>
          <p class="home-intro">A curious case has arrived on your desk. Examine the evidence, uncover hidden clues and solve the mysteries of the digital world.</p>
          <div class="home-menu" aria-label="Main menu">
            <button id="startGameButton" class="home-button home-button-primary"><span class="button-icon">▶</span> Start Game</button>
            <button id="aboutButton" class="home-button"><span class="button-icon">✦</span> About</button>
            <button id="instructionsButton" class="home-button"><span class="button-icon">☷</span> Instructions</button>
          </div>
          <div class="home-footnote"><span class="home-rule"></span><span>EST. IN THE SERVICE OF CURIOSITY</span><span class="home-rule"></span></div>
        </div>
        <div class="home-character" aria-label="Your detective companion">
          <div class="character-frame"><img src="${AVATAR_PATH}" alt="Illustrated Victorian detective holding a magnifying glass"></div>
          <div class="character-caption"><strong>Your case. Your deductions.</strong><span>The next great detective is you.</span></div>
        </div>
      </div>
      <div class="home-bottomline"><span>OBSERVE · QUESTION · DEDUCE</span><span class="weather-note">A foggy evening in the city. A new case awaits.</span></div>
      <div id="transitionMessage" class="transition-message" aria-live="polite">Approaching the detective's desk…</div>
      <div class="home-grain" aria-hidden="true"></div>
    </section>`;

  document.getElementById('startGameButton').addEventListener('click', startDeskTransition);
  document.getElementById('aboutButton').addEventListener('click', renderAbout);
  document.getElementById('instructionsButton').addEventListener('click', renderInstructions);
}

function renderMenuPage(title, eyebrow, content, actionLabel = 'Return to the office') {
  app.innerHTML = `
    <section class="menu-page">
      <div class="menu-page-top"><span>✦ THE DIGITAL DETECTIVE</span><span>THE VICTORIAN CASEBOOK</span></div>
      <article class="menu-sheet">
        <p class="eyebrow">${eyebrow}</p>
        <h2>${title}</h2>
        ${content}
        <div class="button-row"><button id="menuReturnButton" class="home-button home-button-primary">← ${actionLabel}</button></div>
      </article>
      <div class="menu-page-caption">OBSERVE CAREFULLY · THINK CRITICALLY · STAY SAFE</div>
    </section>`;
  document.getElementById('menuReturnButton').addEventListener('click', () => {
    state.screen = 'home';
    render();
  });
}

function renderAbout() {
  renderMenuPage('A different kind of detective story', 'ABOUT THIS ADVENTURE', `
    <p class="lead">The Digital Detective is a Victorian-inspired mystery adventure about learning to investigate the online world.</p>
    <div class="about-columns">
      <div class="about-card"><span class="about-icon">⌕</span><h3>Investigate</h3><p>Examine photographs, messages, account records and other pieces of recovered evidence.</p></div>
      <div class="about-card"><span class="about-icon">✦</span><h3>Make deductions</h3><p>Open clues, compare details and decide which explanation best fits the evidence.</p></div>
      <div class="about-card"><span class="about-icon">♡</span><h3>Help the people involved</h3><p>Some mysteries lead to a Victim's File, where you work out how someone can respond safely and get support.</p></div>
    </div>
    <div class="note"><strong>Your mission:</strong> Learn to question what you see, recognise suspicious messages and understand safer ways to respond to online harm. All people, services and incidents in the mystery stories are fictional.</div>
    <p class="small">This is a learning game, not a real crime investigation. It does not ask you to investigate real people or contact anyone involved in a suspicious incident.</p>
  `);
}

function renderInstructions() {
  renderMenuPage('How to play', 'THE DETECTIVE’S FIELD GUIDE', `
    <ol class="instruction-steps">
      <li><span class="instruction-number">01</span><div><strong>Read the case briefing</strong><p>Every file begins with a mystery. Find out what happened and what you have been asked to discover.</p></div></li>
      <li><span class="instruction-number">02</span><div><strong>Examine the evidence</strong><p>Look closely at the photograph, recovered message or account record. Take your time.</p></div></li>
      <li><span class="instruction-number">03</span><div><strong>Discover clues</strong><p>In the main training cases, open the available evidence notes to reveal useful hints.</p></div></li>
      <li><span class="instruction-number">04</span><div><strong>Make your deduction</strong><p>Choose the explanation that best fits the evidence. The solution dossier will explain what the clues mean.</p></div></li>
      <li><span class="instruction-number">05</span><div><strong>Open the Victim’s File</strong><p>Some cases include a linked mini-case about what someone can do if they experience account compromise or cyberbullying.</p></div></li>
    </ol>
    <div class="warning"><strong>A note about the evidence dossiers:</strong> The opening and closing assessment dossiers do not provide hints or reveal answers. This allows the research activity to measure your own deductions fairly. The main learning cases provide clues and explanations.</div>
    <p class="small">You can use the game’s Back and Continue buttons to move through the casebook. You do not need to open real links, contact real accounts or share personal information.</p>
  `);
}

function startDeskTransition() {
  const button = document.getElementById('startGameButton');
  if (button) button.disabled = true;
  state.screen = 'transition';
  document.body.classList.add('desk-zooming');
  const caption = document.getElementById('transitionMessage');
  if (caption) caption.classList.add('visible');
  const prefersReducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  window.setTimeout(() => {
    document.body.classList.remove('desk-zooming');
    document.body.classList.add('at-desk');
    state.screen = 'consent';
    render();
  }, prefersReducedMotion ? 80 : 1650);
}

function render() {
  state.error = state.error || '';
  const menuScreens = ['home', 'about', 'instructions'];
  const isMenu = menuScreens.includes(state.screen);
  document.body.classList.toggle('at-home', isMenu);
  document.body.classList.toggle('in-session', !isMenu && state.screen !== 'transition');
  document.body.classList.toggle('show-preliminary-board', state.screen === 'preliminaryBoard');
  if (isMenu) document.body.classList.remove('at-desk');
  const hud = document.getElementById('gameHud');
  if (hud) hud.hidden = isMenu || state.screen === 'transition';

  if (state.screen === 'home') renderHome();
  else if (state.screen === 'about') renderAbout();
  else if (state.screen === 'instructions') renderInstructions();
  else if (state.screen === 'consent') renderConsent();
  else if (state.screen === 'preliminaryBoard') renderPreliminaryEvidenceBoard();
  else if (state.screen === 'test') renderTest();
  else if (state.screen === 'dashboard') renderDashboard();
  else if (state.screen === 'game') renderGameCase();
  else if (state.screen === 'recovery') renderRecovery();
  else if (state.screen === 'casesComplete') renderCasesComplete();
  else if (state.screen === 'sus') renderSus();
  else if (state.screen === 'done') renderDone();

  requestAnimationFrame(() => {
    const animated = app.querySelector('.panel, .menu-page');
    if (animated) animated.classList.add('screen-arrive');
  });
}

render();
