(() => {
  'use strict';
  const $ = (selector) => document.querySelector(selector);
  const fmt = (n) => new Intl.NumberFormat('fi-FI').format(n);
  const rand = (max) => { const a = new Uint32Array(1); crypto.getRandomValues(a); return a[0] % max; };
  const storeKey = 'nova-casino-v1';
  let data;
  try { data = JSON.parse(localStorage.getItem(storeKey)) || { users: {} }; } catch { data = { users: {} }; }
  if (!data.users || typeof data.users !== 'object') data = { users: {} };
  let current = sessionStorage.getItem('nova-session') || '';
  let activeGame = null, authMode = 'login', blackjack = null, memory = null, memoryTimer = null, toastTimer = null;
  const names = { slots: 'Neon Slots', roulette: 'Roulette', blackjack: 'Blackjack', dice: 'Dice Duel', memory: 'Muistitähti' };
  const save = () => localStorage.setItem(storeKey, JSON.stringify(data));
  const account = () => current === 'admin' ? (data.admin ||= { balance: 1000 }) : data.users[current];
  const validSession = () => current === 'admin' || !!data.users[current];
  if (!validSession()) { current = ''; sessionStorage.removeItem('nova-session'); }
  const balance = () => account()?.balance ?? 0;
  function updateHeader() {
    $('#balancePill').classList.toggle('hidden', !current);
    $('#accountButton').textContent = current ? current + ' · Tili' : 'Kirjaudu';
    $('#balanceText').textContent = fmt(balance());
    $('#gameBalance').textContent = fmt(balance());
  }
  function toast(message) { const el = $('#toast'); el.textContent = message; el.classList.remove('hidden'); clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.add('hidden'), 3500); }
  function openAuth(mode = 'login') { authMode = mode; setAuthTab(); $('#authOverlay').classList.remove('hidden'); $('#username').focus(); }
  function closeAuth() { $('#authOverlay').classList.add('hidden'); $('#authError').classList.add('hidden'); $('#authForm').reset(); }
  function setAuthTab() {
    $('#loginTab').classList.toggle('active', authMode === 'login'); $('#registerTab').classList.toggle('active', authMode === 'register');
    $('#loginTab').setAttribute('aria-selected', String(authMode === 'login')); $('#registerTab').setAttribute('aria-selected', String(authMode === 'register'));
    document.querySelectorAll('.register-only').forEach(el => el.classList.toggle('hidden', authMode !== 'register'));
    $('#passwordConfirm').required = authMode === 'register'; $('#password').autocomplete = authMode === 'register' ? 'new-password' : 'current-password';
    $('#authTitle').textContent = authMode === 'login' ? 'Tervetuloa NOVAan' : 'Luo demotili';
    $('#authSubmit').textContent = authMode === 'login' ? 'Kirjaudu sisään' : 'Rekisteröidy';
    $('#authError').classList.add('hidden');
  }
  function authError(message) { $('#authError').textContent = message; $('#authError').classList.remove('hidden'); }
  async function passwordHash(password, salt) {
    const bytes = new TextEncoder().encode(salt + ':' + password);
    const hash = await crypto.subtle.digest('SHA-256', bytes);
    return [...new Uint8Array(hash)].map(b => b.toString(16).padStart(2, '0')).join('');
  }
  $('#authForm').addEventListener('submit', async event => {
    event.preventDefault();
    const username = $('#username').value.trim().toLowerCase(), password = $('#password').value;
    if (!/^[a-z0-9_äöå-]{3,24}$/i.test(username)) return authError('Tunnus: 3–24 merkkiä, kirjaimia, numeroita, _ tai -.');
    if (authMode === 'register') {
      if (username === 'admin' || data.users[username]) return authError('Tunnus on jo käytössä.');
      if (password.length < 4) return authError('Salasanassa on oltava vähintään 4 merkkiä.');
      if (password !== $('#passwordConfirm').value) return authError('Salasanat eivät täsmää.');
      const salt = Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('');
      data.users[username] = { salt, hash: await passwordHash(password, salt), balance: 1000 }; save();
    } else if (!(username === 'admin' && password === 'admin')) {
      const user = data.users[username];
      if (!user || user.hash !== await passwordHash(password, user.salt)) return authError('Virheellinen tunnus tai salasana.');
    }
    current = username; sessionStorage.setItem('nova-session', current); updateHeader(); closeAuth(); toast('Tervetuloa, ' + current + '! Saat 1 000 leikkikrediittiä aluksi.');
    if (pendingGame) { const game = pendingGame; pendingGame = null; openGame(game); }
  });
  let pendingGame = null;
  $('#loginTab').addEventListener('click', () => { authMode = 'login'; setAuthTab(); });
  $('#registerTab').addEventListener('click', () => { authMode = 'register'; setAuthTab(); });
  function accountMenu() {
    if (!current) return openAuth();
    const old = $('#accountMenu'); if (old) { old.remove(); return; }
    const menu = document.createElement('div'); menu.id = 'accountMenu'; menu.className = 'account-menu';
    menu.innerHTML = '<strong>Oma tili</strong><button id="resetBalance">Palauta 1 000 krediittiä</button><button id="logout">Kirjaudu ulos</button>';
    $('#accountButton').parentElement.append(menu);
    $('#resetBalance').onclick = () => { account().balance = 1000; save(); updateHeader(); menu.remove(); if (activeGame) renderGame(); toast('Leikkikrediitit palautettu.'); };
    $('#logout').onclick = () => { closeGame(); current = ''; sessionStorage.removeItem('nova-session'); menu.remove(); updateHeader(); toast('Kirjauduit ulos.'); };
  }
  $('#accountButton').addEventListener('click', accountMenu);
  $('#heroLogin').addEventListener('click', () => current ? document.querySelector('#pelit').scrollIntoView({ behavior:'smooth' }) : openAuth());
  document.querySelectorAll('[data-close]').forEach(button => button.addEventListener('click', () => button.dataset.close === 'auth' ? closeAuth() : closeGame()));
  document.querySelectorAll('.overlay').forEach(overlay => overlay.addEventListener('click', e => { if (e.target === overlay) overlay.id === 'authOverlay' ? closeAuth() : closeGame(); }));
  document.addEventListener('keydown', e => { if (e.key === 'Escape') { closeAuth(); closeGame(); $('#accountMenu')?.remove(); } });
  document.querySelectorAll('.filter').forEach(button => button.addEventListener('click', () => {
    document.querySelectorAll('.filter').forEach(b => b.classList.toggle('active', b === button));
    document.querySelectorAll('.game-card').forEach(card => card.classList.toggle('hidden', button.dataset.filter !== 'all' && card.dataset.category !== button.dataset.filter));
  }));
  document.querySelectorAll('[data-game]').forEach(card => card.addEventListener('click', () => openGame(card.dataset.game)));
  document.querySelectorAll('[data-open-game]').forEach(button => button.addEventListener('click', () => openGame(button.dataset.openGame)));
  function openGame(game) {
    if (!current) { pendingGame = game; return openAuth(); }
    activeGame = game; blackjack = null; memory = null; $('#gameTitle').textContent = names[game]; $('#gameOverlay').classList.remove('hidden'); renderGame();
  }
  function closeGame() { clearTimeout(memoryTimer); $('#gameOverlay').classList.add('hidden'); activeGame = null; blackjack = null; memory = null; }
  function stake() { const n = Number($('#stake')?.value); if (!Number.isInteger(n) || n < 1) { gameMessage('Syötä kokonainen panos, vähintään 1 krediitti.'); return null; } if (n > balance()) { gameMessage('Saldo ei riitä. Palauta krediitit tilivalikosta.'); return null; } return n; }
  function debit(n) { account().balance -= n; save(); updateHeader(); }
  function credit(n) { account().balance += n; save(); updateHeader(); }
  function gameMessage(message) { $('#gameMessage').textContent = message; }
  function controls(extra = '', action = 'Pelaa') { return `<div class="game-controls"><div class="field"><label for="stake">Panos · krediittiä</label><input class="stake-input" id="stake" type="number" min="1" step="1" value="20"></div>${extra}<button class="button button-primary" id="playButton">${action}</button></div><p class="game-message" id="gameMessage" role="status"></p>`; }
  function renderGame() {
    if (!activeGame) return; updateHeader();
    const el = $('#gameContent');
    if (activeGame === 'slots') {
      el.innerHTML = `<div class="game-stage"><div class="reels" id="reels"><span class="reel">✦</span><span class="reel">7</span><span class="reel">◆</span></div></div>${controls('', 'Pyöräytä')}<p class="game-description">3 samaa: 5× panos · 2 samaa: 1,5× panos. Tulokset arvotaan jokaisella pyöräytyksellä.</p>`;
      $('#playButton').onclick = () => { const n = stake(); if (n === null) return; debit(n); const symbols = ['7','✦','◆','♥','♣','●']; const r = Array.from({length:3}, () => symbols[rand(symbols.length)]); const matches = r[0] === r[1] && r[1] === r[2] ? 3 : new Set(r).size === 2 ? 2 : 0; const won = matches === 3 ? n*5 : matches === 2 ? Math.floor(n*1.5) : 0; if(won) credit(won); $('#reels').innerHTML = r.map(x => `<span class="reel">${x}</span>`).join(''); gameMessage(won ? `Voitit ${fmt(won)} krediittiä!` : 'Ei voittoa tällä kertaa. Kokeile uudelleen.'); };
    } else if (activeGame === 'roulette') {
      el.innerHTML = `<div class="game-stage"><div class="result-number" id="rouletteResult">?</div></div>${controls('<div class="field"><label for="rouletteBet">Veikkaus</label><select id="rouletteBet"><option value="red">Punainen · 2×</option><option value="black">Musta · 2×</option><option value="even">Parillinen · 2×</option><option value="odd">Pariton · 2×</option><option value="number">Numero 7 · 36×</option></select></div>', 'Pyöräytä')}<p class="game-description">Eurooppalainen ruletin numerointi 0–36. Nolla ei voita väri- eikä pariteettivedoissa.</p>`;
      $('#playButton').onclick = () => { const n = stake(); if(n === null)return; const bet = $('#rouletteBet').value; debit(n); const value = rand(37); const reds = new Set([1,3,5,7,9,12,14,16,18,19,21,23,25,27,30,32,34,36]); const color = value === 0 ? 'green' : reds.has(value) ? 'red' : 'black'; const win = value !== 0 && (bet === color || bet === 'even' && value%2 === 0 || bet === 'odd' && value%2 === 1 || bet === 'number' && value === 7); const payout = win ? n*(bet === 'number' ? 36 : 2) : 0; if(payout)credit(payout); const result = $('#rouletteResult'); result.textContent = value; result.className = 'result-number '+color; gameMessage(win ? `Osui! Voitit ${fmt(payout)} krediittiä.` : `Numero ${value}. Ei voittoa tällä kertaa.`); };
    } else if (activeGame === 'dice') {
      el.innerHTML = `<div class="game-stage"><div class="dice-pair" id="diceResult">⚀ ⚀</div></div>${controls('<div class="field"><label for="diceBet">Arvaa summa</label><select id="diceBet"><option value="low">Alle 7 · 2×</option><option value="high">Yli 7 · 2×</option><option value="seven">Tasan 7 · 5×</option></select></div>', 'Heitä noppia')}<p class="game-description">Kahden nopan summa. Alle/yli 7 -veikkaus häviää tasan seitsemällä.</p>`;
      $('#playButton').onclick = () => { const n = stake(); if(n === null)return; const bet = $('#diceBet').value; debit(n); const a=rand(6)+1,b=rand(6)+1,sum=a+b; const win=bet==='seven'?sum===7:bet==='low'?sum<7:sum>7; const payout=win?n*(bet==='seven'?5:2):0; if(payout)credit(payout); $('#diceResult').textContent='⚀⚁⚂⚃⚄⚅'[a-1]+' '+'⚀⚁⚂⚃⚄⚅'[b-1]; gameMessage(`Summa ${sum}. `+(win?`Voitit ${fmt(payout)} krediittiä!`:'Ei voittoa.')); };
    } else if (activeGame === 'blackjack') renderBlackjack();
    else if (activeGame === 'memory') renderMemory();
  }
  function drawCard(){ const rank=rand(13)+1, suit=['♠','♥','♦','♣'][rand(4)]; return {rank,suit}; }
  function score(cards){ let sum=cards.reduce((s,c)=>s+(c.rank===1?11:Math.min(c.rank,10)),0), aces=cards.filter(c=>c.rank===1).length; while(sum>21&&aces-- >0)sum-=10; return sum; }
  function cardMarkup(c){ return `<span class="playing-card ${['♥','♦'].includes(c.suit)?'red':''}">${[null,'A','2','3','4','5','6','7','8','9','10','J','Q','K'][c.rank]}${c.suit}</span>`; }
  function finishBlackjack(){ const b=blackjack; while(score(b.dealer)<17)b.dealer.push(drawCard()); const ps=score(b.player),ds=score(b.dealer); const payout=ps>21?0:ds>21||ps>ds?b.bet*2:ps===ds?b.bet:0; if(payout)credit(payout); b.done=true; b.message=payout===b.bet?'Tasapeli: panos palautui.':payout?`Voitit ${fmt(payout)} krediittiä!`:'Jakaja voitti tämän käden.'; renderBlackjack(); }
  function renderBlackjack(){
    const b=blackjack;
    $('#gameContent').innerHTML=`<div class="game-stage"><div class="hand-title">JAKAJA ${b&&b.done?'· '+score(b.dealer):''}</div><div class="hand-row">${b?b.dealer.map((c,i)=>i===1&&!b.done?'<span class="playing-card back">✦</span>':cardMarkup(c)).join(''):'<span class="playing-card back">✦</span>'}</div><div class="hand-title">SINÄ ${b?'· '+score(b.player):''}</div><div class="hand-row">${b?b.player.map(cardMarkup).join(''):'<span class="playing-card back">✦</span>'}</div></div>${b&&!b.done?'<div class="game-controls"><button class="button button-primary" id="hitButton">Ota kortti</button><button class="button button-outline" id="standButton">Jää</button></div>':controls('','Jaa kortit')}<p class="game-message" id="gameMessage" role="status">${b?.message||''}</p><p class="game-description">Jakaja ottaa kortin alle 17:ssä. Blackjack aloituskädellä maksaa 2,5× panoksen; muut voitot 2×. Tasapelissä panos palautuu.</p>`;
    if(b&&!b.done){ $('#hitButton').onclick=()=>{b.player.push(drawCard());if(score(b.player)>21){b.done=true;b.message='Yli 21. Tämä käsi hävisi.';renderBlackjack();}else renderBlackjack();};$('#standButton').onclick=finishBlackjack; }
    else $('#playButton').onclick=()=>{const n=stake();if(n===null)return;debit(n);blackjack={bet:n,player:[drawCard(),drawCard()],dealer:[drawCard(),drawCard()],done:false,message:''};if(score(blackjack.player)===21){const payout=Math.floor(n*2.5);credit(payout);blackjack.done=true;blackjack.message=`Blackjack! Voitit ${fmt(payout)} krediittiä.`;}renderBlackjack();};
  }
  const symbols=['✦','◆','●','✚'];
  function renderMemory(){
    const m=memory;
    const view=!m?'<h3>Muistatko tähtien järjestyksen?</h3><p>Katso sarjaa 3 sekuntia ja toista se. Kolme kierrosta, pituudet 3, 4 ja 5.</p>':m.phase==='show'?`<div class="memory-sequence">${m.sequence.map(i=>`<span class="memory-symbol">${symbols[i]}</span>`).join('')}</div><p>Katso tarkkaan · kierros ${m.level}/3</p>`:m.phase==='input'?`<h3>Kierros ${m.level}/3</h3><p>Valitse symbolit samassa järjestyksessä · ${m.index}/${m.sequence.length}</p>`:`<h3>${m.won?'Loistavaa muistia!':'Sarja katkesi'}</h3><p>${m.message}</p>`;
    $('#gameContent').innerHTML=`<div class="game-stage">${view}</div>${m&&m.phase==='input'?`<div class="game-controls memory-pad">${symbols.map((s,i)=>`<button class="memory-choice" data-symbol="${i}" aria-label="Valitse ${['tähti','timantti','ympyrä','risti'][i]}">${s}</button>`).join('')}</div>`:m&&(m.phase==='show')?'':controls('','Aloita haaste')}<p class="game-message" id="gameMessage" role="status">${m?.phase==='show'?'Sarja piilotetaan pian.':''}</p><p class="game-description">Koko haasteen läpäisy palauttaa 3× panoksen. Väärä valinta päättää haasteen. Panos veloitetaan alussa.</p>`;
    if(!m||m.phase==='done')$('#playButton').onclick=()=>{const n=stake();if(n===null)return;debit(n);memory={bet:n,level:1,index:0,phase:'show',sequence:[],won:false,message:''};nextMemoryRound();};
    if(m?.phase==='input')document.querySelectorAll('[data-symbol]').forEach(button=>button.onclick=()=>{const choice=Number(button.dataset.symbol);if(choice!==memory.sequence[memory.index]){memory.phase='done';memory.won=false;memory.message=`Oikea sarja oli ${memory.sequence.map(i=>symbols[i]).join(' ')}. Kokeile uudelleen!`;renderMemory();return;}memory.index++;if(memory.index===memory.sequence.length){if(memory.level===3){const payout=memory.bet*3;credit(payout);memory.phase='done';memory.won=true;memory.message=`Läpäisit kolme kierrosta ja voitit ${fmt(payout)} krediittiä!`;renderMemory();}else{memory.level++;nextMemoryRound();}}else renderMemory();});
  }
  function nextMemoryRound(){clearTimeout(memoryTimer);memory.sequence=Array.from({length:memory.level+2},()=>rand(4));memory.index=0;memory.phase='show';renderMemory();memoryTimer=setTimeout(()=>{if(memory&&memory.phase==='show'&&activeGame==='memory'){memory.phase='input';renderMemory();}},3000);}
  updateHeader();
})();
