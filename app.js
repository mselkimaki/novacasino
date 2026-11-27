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
  let activeGame = null, authMode = 'login', blackjack = null, memory = null, memoryTimer = null, toastTimer = null, roundTimer = null, roundInterval = null, busy = false, hilo = null, treasure = null;
  const names = { slots: 'Neon Slots', roulette: 'Roulette', blackjack: 'Blackjack', dice: 'Dice Duel', memory: 'Muistitähti', hilo: 'Korkeampi vai matalampi', treasure: 'Aarrejahti' };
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
    clearTimeout(roundTimer); clearInterval(roundInterval); busy = false;
    activeGame = game; blackjack = null; memory = null; hilo = null; treasure = null; $('#gameTitle').textContent = names[game]; $('#gameOverlay').classList.remove('hidden'); renderGame();
  }
  function closeGame() { clearTimeout(memoryTimer); clearTimeout(roundTimer); clearInterval(roundInterval); busy = false; $('#gameOverlay').classList.add('hidden'); activeGame = null; blackjack = null; memory = null; hilo = null; treasure = null; }
  function stake() { const n = Number($('#stake')?.value); if (!Number.isInteger(n) || n < 1) { gameMessage('Syötä kokonainen panos, vähintään 1 krediitti.'); return null; } if (n > balance()) { gameMessage('Saldo ei riitä. Palauta krediitit tilivalikosta.'); return null; } return n; }
  function debit(n) { account().balance -= n; save(); updateHeader(); }
  function credit(n) { account().balance += n; save(); updateHeader(); }
  function gameMessage(message) { $('#gameMessage').textContent = message; }
  function controls(extra = '', action = 'Pelaa') { return `<div class="game-controls"><div class="field"><label for="stake">Panos · krediittiä</label><input class="stake-input" id="stake" type="number" min="1" step="1" value="20"></div>${extra}<button class="button button-primary" id="playButton">${action}</button></div><p class="game-message" id="gameMessage" role="status"></p>`; }
  const wheelNumbers = [0,32,15,19,4,21,2,25,17,34,6,27,13,36,11,30,8,23,10,5,24,16,33,1,20,14,31,9,22,18,29,7,28,12,35,3,26];
  const redNumbers = new Set([1,3,5,7,9,12,14,16,18,19,21,23,25,27,30,32,34,36]);
  function colorOf(n) { return n===0?'green':redNumbers.has(n)?'red':'black'; }
  function animateRound(duration, step, finish) {
    busy=true; $('#playButton').disabled=true; step();
    roundInterval=setInterval(step,80);
    roundTimer=setTimeout(()=>{clearInterval(roundInterval);roundInterval=null;busy=false;$('#playButton').disabled=false;finish();},duration);
  }
  function renderGame() {
    if (!activeGame) return; updateHeader();
    const el = $('#gameContent');
    if (activeGame === 'slots') {
      el.innerHTML = '<div class="game-stage slot-stage"><div class="machine-top">✦ NOVA · NEON SLOTS ✦</div><div class="payline"></div><div class="reels" id="reels"><span class="reel">✦</span><span class="reel">7</span><span class="reel">◆</span></div><div class="machine-lights">● ● ● ● ● ● ●</div></div>'+controls('','Pyöräytä')+'<p class="game-description">Kolme samaa: 5× panos · kaksi samaa: 1,5×. Katso kiekkojen pysähtymistä!</p>';
      $('#playButton').onclick=()=>{ if(busy)return; const n=stake();if(n===null)return;debit(n);
  const symbols=['7','✦','◆','♥','♣','●'], result=Array.from({length:3},()=>symbols[rand(symbols.length)]);
        gameMessage('Kiekot pyörivät…');$('#reels').classList.add('spinning');
        animateRound(1200,()=>{$('#reels').innerHTML=Array.from({length:3},()=>'<span class="reel">'+symbols[rand(6)]+'</span>').join('');},()=>{
          $('#reels').classList.remove('spinning');$('#reels').innerHTML=result.map(x=>'<span class="reel land">'+x+'</span>').join('');
          const matches=new Set(result).size, won=matches===1?n*5:matches===2?Math.floor(n*1.5):0;
          if(won)credit(won);gameMessage(won?'✦ VOITTO! '+fmt(won)+' krediittiä':'Tällä kertaa ei osunut. Uusi pyöräytys?');
        });
      };
    } else if(activeGame==='roulette'){
      el.innerHTML='<div class="game-stage roulette-stage"><div class="wheel-pointer">▼</div><div class="roulette-disc" id="rouletteDisc"><div class="wheel-center" id="rouletteResult">✦</div></div><div class="roulette-caption">EUROOPPALAINEN RULETTI · 0–36</div></div>'+controls('<div class="field"><label for="rouletteBet">Veikkaus</label><select id="rouletteBet"><option value="red">Punainen · 2×</option><option value="black">Musta · 2×</option><option value="even">Parillinen · 2×</option><option value="odd">Pariton · 2×</option><option value="number">Valitse numero · 36×</option></select></div><div class="field hidden" id="numberField"><label for="chosenNumber">Numero 0–36</label><input class="stake-input" id="chosenNumber" type="number" min="0" max="36" step="1" value="7"></div>','Pyöräytä')+'<p class="game-description">Valitse väri, parillisuus tai oma numero. Nolla häviää muissa kuin numerovedoissa.</p>';
      $('#rouletteBet').onchange=()=>$('#numberField').classList.toggle('hidden',$('#rouletteBet').value!=='number');
      $('#playButton').onclick=()=>{if(busy)return;const n=stake();if(n===null)return;const bet=$('#rouletteBet').value, chosen=Number($('#chosenNumber').value);
        if(bet==='number'&&(!Number.isInteger(chosen)||chosen<0||chosen>36)){gameMessage('Valitse numero väliltä 0–36.');return;}
        debit(n);const value=wheelNumbers[rand(37)], disc=$('#rouletteDisc');disc.classList.remove('wheel-spin');void disc.offsetWidth;disc.classList.add('wheel-spin');
        gameMessage('Kuula pyörii…');busy=true;$('#playButton').disabled=true;
        roundTimer=setTimeout(()=>{busy=false;disc.classList.remove('wheel-spin');$('#playButton').disabled=false;const color=colorOf(value),r=$('#rouletteResult');
          r.textContent=value;r.className='wheel-center '+color;
          const win=bet==='number'?chosen===value:value!==0&&(bet===color||bet==='even'&&value%2===0||bet==='odd'&&value%2===1);
          const payout=win?n*(bet==='number'?36:2):0;if(payout)credit(payout);
          gameMessage(win?'✦ Numero '+value+'! Voitit '+fmt(payout)+' krediittiä.':'Numero '+value+' · '+({red:'punainen',black:'musta',green:'vihreä'}[color])+'. Ei voittoa.');
        },1800);
      };
    } else if(activeGame==='dice'){
      el.innerHTML='<div class="game-stage dice-stage"><div class="table-label">DICE DUEL</div><div class="dice-pair" id="diceResult"><span>⚀</span><span>⚀</span></div><div class="dice-total" id="diceTotal">Arvaa summa ennen heittoa</div></div>'+controls('<div class="field"><label for="diceBet">Veikkaus</label><select id="diceBet"><option value="low">Alle 7 · 2×</option><option value="high">Yli 7 · 2×</option><option value="seven">Tasan 7 · 5×</option><option value="exact">Tarkka summa · vaihtuva kerroin</option></select></div><div class="field hidden" id="exactField"><label for="exactTotal">Tarkka summa</label><select id="exactTotal">'+Array.from({length:11},(_,i)=>'<option value="'+(i+2)+'">'+(i+2)+'</option>').join('')+'</select></div>','Heitä noppia')+'<p class="game-description">Tarkka summa maksaa 36 / osumayhdistelmien määrä × panoksen.</p>';
      $('#diceBet').onchange=()=>$('#exactField').classList.toggle('hidden',$('#diceBet').value!=='exact');
      $('#playButton').onclick=()=>{if(busy)return;const n=stake();if(n===null)return;const bet=$('#diceBet').value, exact=Number($('#exactTotal').value);debit(n);
        const a=rand(6)+1,b=rand(6)+1,sum=a+b,faces='⚀⚁⚂⚃⚄⚅';
        gameMessage('Nopat lentävät…');$('#diceResult').classList.add('tumbling');
        animateRound(720,()=>{$('#diceResult').innerHTML='<span>'+faces[rand(6)]+'</span><span>'+faces[rand(6)]+'</span>';},()=>{
          $('#diceResult').classList.remove('tumbling');$('#diceResult').innerHTML='<span>'+faces[a-1]+'</span><span>'+faces[b-1]+'</span>';
          $('#diceTotal').textContent='SUMMA '+sum;
          const win=bet==='exact'?sum===exact:bet==='seven'?sum===7:bet==='low'?sum<7:sum>7;
          const combinations=6-Math.abs(7-exact), multiplier=bet==='exact'?36/combinations:bet==='seven'?5:2;
          const payout=win?Math.floor(n*multiplier):0;if(payout)credit(payout);
          gameMessage('Summa '+sum+'. '+(win?'Voitit '+fmt(payout)+' krediittiä!':'Ei voittoa.'));
        });
      };
    } else if(activeGame==='blackjack')renderBlackjack();
    else if(activeGame==='memory')renderMemory();
    else if(activeGame==='hilo')renderHilo();
    else if(activeGame==='treasure')renderTreasure();
  }
  let shoe=[];
  function drawCard(){
    if(!shoe.length){shoe=['♠','♥','♦','♣'].flatMap(suit=>Array.from({length:13},(_,i)=>({rank:i+1,suit})));
      for(let i=shoe.length-1;i>0;i--){const j=rand(i+1);[shoe[i],shoe[j]]=[shoe[j],shoe[i]];}}
    return shoe.pop();
  }
  function score(cards){ let sum=cards.reduce((s,c)=>s+(c.rank===1?11:Math.min(c.rank,10)),0), aces=cards.filter(c=>c.rank===1).length; while(sum>21&&aces-- >0)sum-=10; return sum; }
  function cardMarkup(c){
    const rank=[null,'A','2','3','4','5','6','7','8','9','10','J','Q','K'][c.rank];
    return '<span class="playing-card '+(['♥','♦'].includes(c.suit)?'red':'')+'" aria-label="'+rank+' '+c.suit+'"><span class="corner">'+rank+'<small>'+c.suit+'</small></span><span class="card-pip">'+c.suit+'</span><span class="corner bottom">'+rank+'<small>'+c.suit+'</small></span></span>';
  }
  function finishBlackjack(){ const b=blackjack; while(score(b.dealer)<17)b.dealer.push(drawCard()); const ps=score(b.player),ds=score(b.dealer); const payout=ps>21?0:ds>21||ps>ds?b.bet*2:ps===ds?b.bet:0; if(payout)credit(payout); b.done=true; b.message=payout===b.bet?'Tasapeli: panos palautui.':payout?`Voitit ${fmt(payout)} krediittiä!`:'Jakaja voitti tämän käden.'; renderBlackjack(); }
  function renderBlackjack(){
    const b=blackjack;
    $('#gameContent').innerHTML=`<div class="game-stage card-table"><div class="hand-title">JAKAJA ${b&&b.done?'· '+score(b.dealer):''}</div><div class="hand-row">${b?b.dealer.map((c,i)=>i===1&&!b.done?'<span class="playing-card back">✦</span>':cardMarkup(c)).join(''):'<span class="playing-card back">✦</span>'}</div><div class="hand-title">SINÄ ${b?'· '+score(b.player):''}</div><div class="hand-row">${b?b.player.map(cardMarkup).join(''):'<span class="playing-card back">✦</span>'}</div></div>${b&&!b.done?'<div class="game-controls"><button class="button button-primary" id="hitButton">Ota kortti</button><button class="button button-outline" id="standButton">Jää</button></div>':controls('','Jaa kortit')}<p class="game-message" id="gameMessage" role="status">${b?.message||''}</p><p class="game-description">Jakaja ottaa kortin alle 17:ssä. Blackjack aloituskädellä maksaa 2,5× panoksen; muut voitot 2×. Tasapelissä panos palautuu.</p>`;
    if(b&&!b.done){ $('#hitButton').onclick=()=>{b.player.push(drawCard());if(score(b.player)>21){b.done=true;b.message='Yli 21. Tämä käsi hävisi.';renderBlackjack();}else renderBlackjack();};$('#standButton').onclick=finishBlackjack; }
    else $('#playButton').onclick=()=>{
      const n=stake();if(n===null)return;debit(n);shoe=[];
      blackjack={bet:n,player:[drawCard(),drawCard()],dealer:[drawCard(),drawCard()],done:false,message:''};
      const playerNatural=score(blackjack.player)===21,dealerNatural=score(blackjack.dealer)===21;
      if(playerNatural||dealerNatural){
        const payout=playerNatural&&dealerNatural?n:playerNatural?Math.floor(n*2.5):0;
        if(payout)credit(payout);
        blackjack.done=true;
        blackjack.message=playerNatural&&dealerNatural?'Molemmilla blackjack · tasapeli.':playerNatural?'Blackjack! Voitit '+fmt(payout)+' krediittiä.':'Jakajalla blackjack.';
      }
      renderBlackjack();
    };
  }
  function renderHilo(){
    const h=hilo;
    const cards=h?'<div class="hilo-cards">'+cardMarkup(h.previous||h.card)+'<span class="hilo-arrow">→</span>'+(h.reveal?cardMarkup(h.reveal):'<span class="playing-card back">✦</span>')+'</div>':'<div class="hilo-cards"><span class="playing-card back">✦</span><span class="hilo-arrow">→</span><span class="playing-card back">✦</span></div>';
    $('#gameContent').innerHTML='<div class="game-stage card-table"><div class="table-label">KORKEAMPI VAI MATALAMPI</div>'+cards+'<div class="table-status">'+(h?'Putki '+h.streak+'/4 · lunastus '+fmt(h.bet*Math.pow(2,h.streak))+' krediittiä':'Arvaa seuraavan kortin arvo ja kasvata voittokerrointa')+'</div></div>'+
      (h&&!h.done?'<div class="game-controls hilo-controls"><button class="button button-primary" id="higher">Korkeampi ↑</button><button class="button button-primary" id="lower">Matalampi ↓</button><button class="button button-outline" id="collect" '+(h.streak?'':'disabled')+'>Lunasta</button></div>':controls('','Aloita uusi haaste'))+
      '<p class="game-message" id="gameMessage" role="status">'+(h?.message||'')+'</p><p class="game-description">Ässä on korkein. Tasasuuri kortti palauttaa arvauksen ja antaa uuden kortin. Neljä oikein maksaa 16× panoksen.</p>';
    if(!h||h.done){$('#playButton').onclick=()=>{const n=stake();if(n===null)return;debit(n);shoe=[];hilo={bet:n,card:drawCard(),reveal:null,streak:0,done:false,message:'Valitse: korkeampi vai matalampi?'};renderHilo();};return;}
    function guess(higher){
      if(busy)return;
      const next=drawCard(),previous=h.card.rank===1?14:h.card.rank,current=next.rank===1?14:next.rank;
      h.previous=h.card;h.reveal=next;
      if(current===previous){h.message='Sama arvo! Arvaus ei katkaise putkea. Valitse uudelleen.';h.card=next;}
      else if((current>previous)===higher){h.streak++;h.card=next;
        if(h.streak===4){const payout=h.bet*16;credit(payout);h.done=true;h.message='✦ Neljä oikein! Voitit '+fmt(payout)+' krediittiä.';}
        else h.message='Oikein! Jatka tai lunasta '+fmt(h.bet*Math.pow(2,h.streak))+' krediittiä.';
      }else{h.done=true;h.message='Väärin tällä kertaa. Putki katkesi.';}
      renderHilo();
    }
    $('#higher').onclick=()=>guess(true);$('#lower').onclick=()=>guess(false);
    $('#collect').onclick=()=>{if(!h.streak)return;const payout=h.bet*Math.pow(2,h.streak);credit(payout);h.done=true;h.message='Lunastit '+fmt(payout)+' krediittiä!';renderHilo();};
  }
  function renderTreasure(){
    const t=treasure;
    const boxes=Array.from({length:3},(_,i)=>'<button class="treasure-box '+(t?.picked===i?'picked':'')+'" data-box="'+i+'" '+(!t||t.done?'disabled':'')+'><span class="box-lid">'+(t?.done?(t.winner===i?'◆':'✧'):'?')+'</span><small>ARKKU '+(i+1)+'</small></button>').join('');
    $('#gameContent').innerHTML='<div class="game-stage treasure-stage"><div class="table-label">YHDESSÄ ARKUSSA ON JALOKIVI</div><div class="treasure-boxes">'+boxes+'</div><div class="table-status">'+(t?.done?'Jalokivi löytyi arkusta '+(t.winner+1):'Valitse yksi kolmesta arkusta')+'</div></div>'+
      (!t||t.done?controls('','Uusi kierros'):'')+'<p class="game-message" id="gameMessage" role="status">'+(t?.message||'')+'</p><p class="game-description">Löydä jalokivi ja voita 3× panos. Jokaisen kierroksen sijainti arvotaan uudelleen.</p>';
    if(!t||t.done){$('#playButton').onclick=()=>{const n=stake();if(n===null)return;debit(n);treasure={bet:n,winner:rand(3),picked:null,done:false,message:'Valitse arkku!'};renderTreasure();};return;}
    document.querySelectorAll('[data-box]').forEach(button=>button.onclick=()=>{const i=Number(button.dataset.box);t.picked=i;t.done=true;
      if(i===t.winner){credit(t.bet*3);t.message='✦ Löysit jalokiven! Voitit '+fmt(t.bet*3)+' krediittiä.';}
      else t.message='Tällä kertaa jalokivi oli toisessa arkussa.';
      renderTreasure();
    });
  }
  const symbols=['✦','◆','●','✚'];
  function renderMemory(){
    const m=memory;
    const view=!m?'<h3>Muistatko tähtien järjestyksen?</h3><p>Symbolit välähtävät yksi kerrallaan. Toista sarja kolmella kierroksella: 3, 4 ja 5 symbolia.</p>':m.phase==='show'?`<div class="memory-sequence"><span class="memory-symbol memory-flash" key="${m.showIndex}">${symbols[m.sequence[m.showIndex]]}</span></div><p>Katso tarkkaan · ${m.showIndex+1}/${m.sequence.length} · kierros ${m.level}/3</p>`:m.phase==='input'?`<h3>Kierros ${m.level}/3</h3><p>Valitse symbolit samassa järjestyksessä · ${m.index}/${m.sequence.length}</p>`:`<h3>${m.won?'Loistavaa muistia!':'Sarja katkesi'}</h3><p>${m.message}</p>`;
    $('#gameContent').innerHTML=`<div class="game-stage">${view}</div>${m&&m.phase==='input'?`<div class="game-controls memory-pad">${symbols.map((s,i)=>`<button class="memory-choice" data-symbol="${i}" aria-label="Valitse ${['tähti','timantti','ympyrä','risti'][i]}">${s}</button>`).join('')}</div>`:m&&(m.phase==='show')?'':controls('','Aloita haaste')}<p class="game-message" id="gameMessage" role="status">${m?.phase==='show'?'Muista symbolit niiden ilmestymisjärjestyksessä.':''}</p><p class="game-description">Koko haasteen läpäisy palauttaa 3× panoksen. Väärä valinta päättää haasteen. Panos veloitetaan alussa.</p>`;
    if(!m||m.phase==='done')$('#playButton').onclick=()=>{const n=stake();if(n===null)return;debit(n);memory={bet:n,level:1,index:0,showIndex:0,phase:'show',sequence:[],won:false,message:''};nextMemoryRound();};
    if(m?.phase==='input')document.querySelectorAll('[data-symbol]').forEach(button=>button.onclick=()=>{const choice=Number(button.dataset.symbol);if(choice!==memory.sequence[memory.index]){memory.phase='done';memory.won=false;memory.message=`Oikea sarja oli ${memory.sequence.map(i=>symbols[i]).join(' ')}. Kokeile uudelleen!`;renderMemory();return;}memory.index++;if(memory.index===memory.sequence.length){if(memory.level===3){const payout=memory.bet*3;credit(payout);memory.phase='done';memory.won=true;memory.message=`Läpäisit kolme kierrosta ja voitit ${fmt(payout)} krediittiä!`;renderMemory();}else{memory.level++;nextMemoryRound();}}else renderMemory();});
  }
  function nextMemoryRound(){
    clearTimeout(memoryTimer);memory.sequence=Array.from({length:memory.level+2},()=>rand(4));memory.index=0;memory.showIndex=0;memory.phase='show';renderMemory();
    function advance(){
      if(!memory||memory.phase!=='show'||activeGame!=='memory')return;
      memory.showIndex++;
      if(memory.showIndex===memory.sequence.length){memory.phase='input';renderMemory();return;}
      renderMemory();memoryTimer=setTimeout(advance,850);
    }
    memoryTimer=setTimeout(advance,850);
  }
  updateHeader();
})();
